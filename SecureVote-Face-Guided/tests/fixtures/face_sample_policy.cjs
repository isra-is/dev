'use strict';
// Scores are cosine similarities, not Human.match percentages or probabilities.
const DIMENSIONS = 1024;
function normalize(values) {
  if (!Array.isArray(values) || values.length !== DIMENSIONS || values.some(v => typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 10)) throw new Error('Invalid face descriptor.');
  const norm = Math.hypot(...values);
  if (norm < 1e-6) throw new Error('Empty face descriptor.');
  return values.map(v => v / norm);
}
function cosine(a, b) {
  const x = normalize(a), y = normalize(b);
  return Math.max(-1, Math.min(1, x.reduce((sum,v,i) => sum + v*y[i], 0)));
}
function packAdditionalSamples(samples) {
  const extra = samples.slice(1).map(normalize);
  if (extra.length > 2) throw new Error('Too many face samples.');
  const buffer = Buffer.alloc(extra.length * DIMENSIONS * 4);
  extra.flat().forEach((value, index) => buffer.writeFloatLE(value, index * 4));
  return buffer.toString('base64');
}
function samplesOf(template) {
  const values = [normalize(template.embedding)];
  if (template.additional_samples_f32 !== undefined) {
    const packed = template.additional_samples_f32;
    if (typeof packed !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(packed)) throw new Error('Invalid stored face samples.');
    const buffer = Buffer.from(packed, 'base64');
    if (buffer.toString('base64') !== packed || ![0,4096,8192].includes(buffer.length)) throw new Error('Invalid stored face samples.');
    for (let offset=0;offset<buffer.length;offset+=4096) {
      values.push(normalize(Array.from({length:DIMENSIONS}, (_,i) => buffer.readFloatLE(offset+i*4))));
    }
  }
  return values;
}
function validateBatch(samples) {
  if (!Array.isArray(samples) || samples.length !== 3) throw new Error('Three fresh face samples are required. Refresh the app and try again.');
  return samples.map(normalize);
}
function compareBatch(probes, references, threshold) {
  const samples = validateBatch(probes);
  if (!Number.isFinite(threshold) || threshold < .5 || threshold > .99) throw new Error('Invalid match threshold.');
  if (!Array.isArray(references) || references.length < 1 || references.length > 3) throw new Error('Invalid reference samples.');
  const scores = samples.map(probe => Math.max(...references.map(ref => cosine(probe,ref))));
  const consistency = Math.min(cosine(samples[0],samples[1]),cosine(samples[1],samples[2]),cosine(samples[0],samples[2]));
  const score = [...scores].sort((a,b)=>a-b)[1];
  return { similarity: Number(score.toFixed(6)), threshold, face_signal_match: consistency >= threshold && scores.filter(v=>v >= threshold).length >= 2, sample_count: 3, consistent_capture: consistency >= threshold };
}
module.exports = { packAdditionalSamples, normalize, cosine, samplesOf, validateBatch, compareBatch };
