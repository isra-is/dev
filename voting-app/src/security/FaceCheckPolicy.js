// Presentation and attempt lifetime only. Face matching remains a server decision.
export const FACE_PHASES = ['position', 'blink', 'turnOne', 'returnCenter', 'turnOpposite'];
export function completedChecks({ phase, completed, matched }) {
  if (matched) return 6;
  if (completed) return 5;
  return Math.max(0, FACE_PHASES.indexOf(phase));
}
export function captureCue(message = '') {
  if (/too dark/i.test(message)) return 'dark';
  if (/overexposed/i.test(message)) return 'bright';
  if (/blurr|lens/i.test(message)) return 'blur';
  if (/closer/i.test(message)) return 'closer';
  if (/only one|more than one|multiple/i.test(message)) return 'multiple';
  if (/no face/i.test(message)) return 'noFace';
  if (/centred|centered|full face|straight/i.test(message)) return 'straight';
  if (/Comparing/i.test(message)) return 'comparing';
  return 'capturing';
}
export function cameraFailure(error) {
  if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') return 'permission';
  if (error?.name === 'NotFoundError' || error?.name === 'OverconstrainedError') return 'missingCamera';
  if (error?.name === 'NotReadableError') return 'busyCamera';
  return 'denied';
}
// Used for early guidance. Final captures still pass the existing quality checks.
export function lightCueFromPixels(pixels) {
  if (!pixels?.length || pixels.length % 4) return null;
  let light = 0;
  for (let i = 0; i < pixels.length; i += 4) light += .299 * pixels[i] + .587 * pixels[i + 1] + .114 * pixels[i + 2];
  const mean = light / (pixels.length / 4);
  return mean < 25 ? 'dark' : mean > 235 ? 'bright' : null;
}
export function measureFaceLight(video, metrics, canvas) {
  if (!metrics || !video?.videoWidth || !video?.videoHeight || !canvas) return null;
  const { width, height, centerX, centerY } = metrics;
  if (![width,height,centerX,centerY].every(Number.isFinite) || width <= 0 || height <= 0) return null;
  const x = Math.max(0, centerX - width / 2), y = Math.max(0, centerY - height / 2);
  const w = Math.min(width, 1-x), h = Math.min(height, 1-y);
  if (w <= 0 || h <= 0) return null;
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, x*video.videoWidth, y*video.videoHeight, w*video.videoWidth, h*video.videoHeight, 0,0,32,32);
  return lightCueFromPixels(ctx.getImageData(0,0,32,32).data);
}
// A response only belongs to the uninterrupted attempt that requested it.
export function createFaceAttempt() {
  let generation = 0, active = false, lastFrame = 0;
  return {
    start(now) { generation++; active = true; lastFrame = now; return generation; },
    invalidate() { generation++; active = false; },
    get active() { return active; },
    stamp() { return generation; },
    current(stamp) { return active && stamp === generation; },
    observe(count, now) { if (count !== 1) { this.invalidate(); return false; } lastFrame = now; return true; },
    healthy(now, cameraHealthy) { return active && cameraHealthy && now-lastFrame <= 1800; },
  };
}
