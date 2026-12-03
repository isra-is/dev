// A single speech owner prevents overlapping page announcements.
export function splitSpeech(text, limit = 180) {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  const sentences = value.match(/[^.!?।۔！？]+[.!?।۔！？]*/gu) || [];
  const chunks = [];
  for (let sentence of sentences) {
    sentence = sentence.trim();
    while (sentence.length > limit) {
      let end = sentence.lastIndexOf(' ', limit);
      if (end < limit / 3) end = limit;
      chunks.push(sentence.slice(0, end).trim());
      sentence = sentence.slice(end).trim();
    }
    if (sentence) chunks.push(sentence);
  }
  return chunks;
}
export function matchingVoices(voices, language) {
  const base = String(language || 'en').toLowerCase().split(/[-_]/)[0];
  return voices.filter(v => String(v.language || '').toLowerCase().split(/[-_]/)[0] === base);
}
export function createVoiceEngine(adapter, notify = () => {}) {
  let revision = 0, last = null, timer = null, recording = null;
  function releaseRecording() {
    if (!recording) return;
    const audio = recording; recording = null;
    audio.onended = null; audio.onerror = null;
    audio.pause(); audio.removeAttribute('src'); audio.load();
  }
  function clearTimer() { if (timer) clearTimeout(timer); timer = null; }
  async function stop() {
    revision++; clearTimer(); releaseRecording(); notify({status:'idle', error:''});
    try { await adapter.stop(); } catch { /* A failed stop must not start more speech. */ }
  }
  async function speak(text, options = {}) {
    text = String(text || '').replace(/\s+/g, ' ').trim();
    const chunks = splitSpeech(text); if (!chunks.length) return false;
    const attempt = ++revision; clearTimer(); releaseRecording(); notify({status:'loading',error:'',text,start:-1,end:-1,timing:'none'});
    try {
      await adapter.stop();
      if (attempt !== revision) return false;
      if (options.audioUrl && adapter.createAudio) {
        const audio = adapter.createAudio(options.audioUrl);
        recording = audio;
        audio.playbackRate = Math.min(1.1, Math.max(.7, Number(options.rate) || .9));
        last = {text, options:{...options}};
        audio.onended = () => { if(attempt===revision){clearTimer();releaseRecording();notify({status:'idle',error:''});} };
        audio.onerror = () => { if(attempt===revision){revision++;clearTimer();releaseRecording();notify({status:'error',error:'playbackFailed'});} };
        timer=setTimeout(()=>{if(attempt===revision){revision++;releaseRecording();notify({status:'error',error:'playbackFailed'});}},15000);
        await audio.play();
        if(attempt!==revision)return false;
        clearTimer();notify({status:'speaking',error:'',text,start:-1,end:-1,timing:'none'});return true;
      }
      let voices = await adapter.getAvailableVoicesAsync();
      if (attempt !== revision) return false;
      let available = matchingVoices(voices, options.language);
      if (!available.length) { notify({status:'error',error:'missingVoice'}); return false; }
      const voice = available.find(v=>v.identifier===options.voice) || available.find(v=>v.language?.toLowerCase()===String(options.language).toLowerCase()) || available[0];
      const rate = Math.min(1.1,Math.max(.7,Number(options.rate)||.9));
      last = {text,options:{...options,rate,voice:voice.identifier}};
      let index = 0, cursor = 0;
      function next() {
        if (attempt !== revision) return;
        if (index >= chunks.length) { clearTimer(); notify({status:'idle',error:''}); return; }
        const part=chunks[index++];
        const chunkNumber=index;
        const offset=text.indexOf(part,cursor);
        cursor=offset+part.length;
        clearTimer();
        // Detect blocked playback instead of leaving a permanent "speaking" indicator.
        timer=setTimeout(()=>{if(attempt===revision){revision++;void Promise.resolve(adapter.stop()).catch(()=>{});notify({status:'error',error:'playbackFailed'});}},8000);
        adapter.speak(part,{language:voice.language,voice:voice.identifier,rate,pitch:1,
          onStart:()=>{if(attempt===revision && index===chunkNumber){clearTimer();notify({status:'speaking',error:'',text,start:offset,end:offset+part.length,timing:'chunk'});}},
          onBoundary:event=>{
            if(attempt!==revision || index!==chunkNumber || event?.name==='sentence')return;
            const position=event?.charIndex;
            if(typeof position!=='number' || !Number.isInteger(position) || position<0 || position>=part.length)return;
            const rest=part.slice(position);
            const word=rest.match(/^[\p{L}\p{N}\p{M}_’'-]+/u);
            if(!word)return;
            // Derive only the span, never its timing. The speech engine supplies the event.
            clearTimer();
            notify({status:'speaking',error:'',text,start:offset+position,end:offset+position+word[0].length,timing:'word'});
          },
          onDone:()=>{if(attempt===revision){clearTimer();next();}},
          onStopped:()=>{if(attempt===revision){revision++;clearTimer();notify({status:'idle',error:''});}},
          onError:()=>{if(attempt===revision){revision++;clearTimer();notify({status:'error',error:'playbackFailed'});}}
        });
      }
      next(); return true;
    } catch { if(attempt===revision) {clearTimer();releaseRecording();notify({status:'error',error:'playbackFailed'});}return false; }
  }
  return {speak,stop,repeat:()=>last?speak(last.text,last.options):Promise.resolve(false),clear:()=>{last=null;return stop();}};
}
