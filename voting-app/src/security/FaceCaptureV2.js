// One capture policy for administrator photographs, enrolment and voting.
// This is local academic verification, not server-attested liveness.
let bundlePromise = null;
const busy = new WeakSet();
export function clearFaceSamples(samples) {
  if (samples) for (const sample of samples) sample.fill(0);
}
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
export function loadFaceBundle() {
  if (typeof window === 'undefined') return Promise.reject(new Error('Use the web application for face verification.'));
  if (window.Human) return Promise.resolve(window.Human);
  if (bundlePromise) return bundlePromise;
  bundlePromise = new Promise((resolve, reject) => {
    document.getElementById('securevote-human-browser-bundle')?.remove();
    const script = document.createElement('script');
    script.id = 'securevote-human-browser-bundle';
    script.src = new URL('/human/human.js', window.location.origin).href;
    let settled = false;
    const finish = error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      script.onload = script.onerror = null;
      if (error) { script.remove(); reject(error); } else resolve(window.Human);
    };
    const timer = setTimeout(() => finish(new Error('Face software took too long to load. Check the connection and retry.')), 45000);
    script.onload = () => finish(window.Human ? null : new Error('Face software did not initialise.'));
    script.onerror = () => finish(new Error('Face software could not load. Check the connection and retry.'));
    document.head.appendChild(script);
  }).catch(error => { bundlePromise = null; throw error; });
  return bundlePromise;
}
export async function createFaceEngine() {
  const ns = await loadFaceBundle();
  const Constructor = typeof ns === 'function' ? ns : ns.Human || ns.default;
  if (typeof Constructor !== 'function') throw new Error('Face engine unavailable.');
  const human = new Constructor({
    backend: 'webgl', debug: false, warmup: 'none', cacheModels: true, cacheSensitivity: 0,
    modelBasePath: `${window.location.origin}/human-models/`,
    filter: { enabled: true, equalization: true, flip: false },
    face: { enabled: true,
      detector: { enabled: true, modelPath: 'blazeface.json', rotation: true, maxDetected: 2, skipFrames: 0, skipTime: 0, return: false },
      mesh: { enabled: true, modelPath: 'facemesh.json' }, iris: { enabled: false },
      description: { enabled: true, modelPath: 'faceres.json', skipFrames: 0, skipTime: 0 },
      emotion: { enabled: false }, antispoof: { enabled: false }, liveness: { enabled: false } },
    body: { enabled: false }, hand: { enabled: false }, object: { enabled: false },
    gesture: { enabled: false }, segmentation: { enabled: false },
  });
  await human.load();
  return human;
}
function copyEmbedding(values) {
  if (!Array.isArray(values) || values.length !== 1024 || values.some(v => !Number.isFinite(v) || Math.abs(v) > 10) || Math.hypot(...values) < 1e-6) throw new Error('A complete face descriptor was not produced.');
  // Bounded precision keeps three samples comfortably below the API body limit.
  return values.map(v => Number(v.toFixed(6)));
}
function imageCanvas(input) {
  const width = input.videoWidth || input.naturalWidth || input.width;
  const height = input.videoHeight || input.naturalHeight || input.height;
  if (!width || !height) throw new Error('Camera or photograph is not ready.');
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 960 / Math.max(width, height));
  canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Unable to read the camera frame.');
  context.drawImage(input, 0, 0, canvas.width, canvas.height);
  return canvas;
}
function checkQuality(frame, face) {
  const box = face.box;
  if (!Array.isArray(box) || box.length !== 4 || box.some(v => !Number.isFinite(v))) throw new Error('Face position could not be measured.');
  const [x,y,w,h] = box;
  if (w < 80 || h < 80) throw new Error('Move a little closer so your face is clear.');
  if (x < 0 || y < 0 || x+w > frame.width || y+h > frame.height) throw new Error('Keep your full face inside the camera view.');
  const patch = document.createElement('canvas'); patch.width = patch.height = 64;
  try {
    const ctx = patch.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(frame, x,y,w,h,0,0,64,64);
    const pixels = ctx.getImageData(0,0,64,64).data;
    const grey = new Float64Array(4096);
    let total=0, lap=0, lap2=0, n=0;
    for(let i=0;i<grey.length;i++) { grey[i]=.299*pixels[i*4]+.587*pixels[i*4+1]+.114*pixels[i*4+2]; total+=grey[i]; }
    if(total/4096 < 25) throw new Error('Your face is too dark. Move the light in front of you.');
    if(total/4096 > 235) throw new Error('Your face is overexposed. Reduce direct light.');
    for(let y=1;y<63;y++) for(let x=1;x<63;x++) { const i=y*64+x; const v=4*grey[i]-grey[i-1]-grey[i+1]-grey[i-64]-grey[i+64];lap+=v;lap2+=v*v;n++; }
    if(lap2/n-(lap/n)**2 < 4) throw new Error('The face image is very blurry. Hold still and check the camera lens.');
  } finally { patch.width=patch.height=0; }
}
export async function extractFaceImage(human, input) {
  if (busy.has(human)) throw new Error('A face check is already running. Please wait.');
  busy.add(human);
  let frame;
  try {
    frame = imageCanvas(input);
    const result = await human.detect(frame);
    const faces = result?.face || [];
    if(faces.length !== 1) throw new Error(faces.length ? 'Only one person may be in the camera view.' : 'No face detected. Look towards the camera.');
    checkQuality(frame, faces[0]);
    return copyEmbedding(faces[0].embedding);
  } finally {
    if(frame) frame.width=frame.height=0;
    busy.delete(human);
  }
}
export async function captureFaceSamples({ human, video, getFrame, onProgress = () => {}, isCancelled = () => false }) {
  const samples=[];
  const deadline = performance.now()+20000;
  let lastMessage='Keep your face centred and look towards the camera.';
  try {
    onProgress('Look towards the camera. Preparing three clear captures…');
    await pause(1200);
    let lastTime=-1;
    while(samples.length<3 && performance.now()<deadline) {
      if(isCancelled() || !video?.srcObject || video.srcObject.getVideoTracks().every(t=>t.readyState==='ended')) throw new Error('Camera check cancelled. Start the camera again.');
      if(video.currentTime===lastTime) { await pause(120);continue; }
      lastTime=video.currentTime;
      let frame;
      try {
        frame=getFrame ? getFrame() : video;
        const descriptor=await extractFaceImage(human,frame);
        if(isCancelled()) {descriptor.fill(0); throw new Error('Camera check cancelled.');}
        samples.push(descriptor);
        onProgress(`Clear capture ${samples.length} of 3. Keep looking at the camera.`);
      } catch(error) {
        clearFaceSamples(samples); samples.length=0;
        lastMessage=error.message; onProgress(lastMessage);
      } finally {if(frame && frame!==video) frame.width=frame.height=0;}
      await pause(350);
    }
    if(isCancelled()) throw new Error('Camera check cancelled.');
    if(samples.length!==3) throw new Error(`${lastMessage} Capture timed out; press Retry when ready.`);
    return samples;
  } catch(error) {clearFaceSamples(samples);throw error;}
}
