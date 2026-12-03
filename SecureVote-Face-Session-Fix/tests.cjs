const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), { createRequire } = require('module');
const req = createRequire(path.resolve('face-upgrade/test-runtime/package.json'));
const React = req('react'), renderer = req('react-test-renderer'), babel = req('@babel/core');
const parser = req('@babel/parser'), traverse = req('@babel/traverse').default;
const { act } = renderer;
global.IS_REACT_ACT_ENVIRONMENT = true;
const root = path.resolve('face-session-fix-oct05/release');
function evaluate(file, dependencies) {
  let source = fs.readFileSync(path.join(root, file), 'utf8');
  source = source.replace("return import(/* @metro-ignore */ `${window.location.origin}/mediapipe/vision_bundle.mjs`);", "return Promise.resolve(require('test-vision'));");
  const code = babel.transformSync(source, { plugins: [req.resolve('@babel/plugin-transform-react-jsx'), req.resolve('@babel/plugin-transform-modules-commonjs')], babelrc: false, configFile: false }).code;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(name => {
    if (!(name in dependencies)) throw new Error('Unmocked import: ' + name);
    return dependencies[name];
  }, module, module.exports);
  return module.exports;
}
const policy = evaluate('src/security/VotingCameraGuard.js', {});
const { createVotingCameraGuard } = policy;
function readyGuard() {
  let time = 0;
  const guard = createVotingCameraGuard(() => time);
  guard.start(1); guard.observe(1); guard.acceptVerification(guard.beginVerification());
  return { guard, advance: ms => { time += ms; } };
}
test('two faces then the sister alone never inherits voter approval', () => {
  const { guard } = readyGuard(); assert.equal(guard.ready(), true);
  guard.observe(2); assert.equal(guard.locked, true); assert.equal(guard.verified, false);
  guard.observe(1); assert.equal(guard.ready(), false);
  assert.throws(() => guard.beginAuthorization(1), /fresh identity/);
  guard.start(1); guard.observe(1); assert.equal(guard.ready(), false);
  guard.acceptVerification(guard.beginVerification()); assert.equal(guard.ready(), true);
});
test('no face, stale camera, background invalidation and stale identity all block authorization', () => {
  let f = readyGuard(); f.guard.observe(0); f.guard.observe(1); assert.equal(f.guard.ready(), false);
  f = readyGuard(); f.advance(1801); assert.throws(() => f.guard.beginAuthorization(1));
  f = readyGuard(); f.guard.invalidate(); assert.throws(() => f.guard.beginAuthorization(1));
  f = readyGuard(); f.advance(7001); f.guard.observe(1); assert.throws(() => f.guard.beginAuthorization(1));
});
test('delayed verification and permits cannot cross an interruption or restart', () => {
  const { guard } = readyGuard(); const old = guard.snapshot();
  guard.observe(2); guard.observe(1);
  assert.throws(() => guard.acceptVerification(old));
  assert.throws(() => guard.issuePermit(old, 'old-token', Date.now() + 30000));
  guard.start(1); guard.observe(1); assert.throws(() => guard.acceptVerification(old));
  guard.acceptVerification(guard.beginVerification());
  const stamp = guard.beginAuthorization(1); guard.issuePermit(stamp, 'new-token', Date.now() + 30000);
  guard.consumePermit('new-token', 1); assert.throws(() => guard.consumePermit('new-token', 1));
});
test('a permission is discarded on a second face between final check and vote POST', () => {
  const { guard } = readyGuard();
  guard.issuePermit(guard.beginAuthorization(1), 'one-time', Date.now() + 30000);
  guard.observe(2); assert.throws(() => guard.consumePermit('one-time', 1));
});

const vector = index => Array.from({ length: 1024 }, (_, i) => i === index ? 1 : 0);
function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; }
async function fixture() {
  let api, time = 100, frame = 0, count = 1, blink = 0, descriptor = vector(0), pendingReply = null, pendingCapture = null;
  const rafs = new Map(), intervals = new Map(), listeners = {}, calls = [];
  let sequence = 0, endedListener, muteListener;
  const saved = { performance: global.performance, document: global.document, navigator: Object.getOwnPropertyDescriptor(global, 'navigator'), window: global.window,
    fetch: global.fetch, requestAnimationFrame: global.requestAnimationFrame, cancelAnimationFrame: global.cancelAnimationFrame, setInterval: global.setInterval, clearInterval: global.clearInterval };
  Object.defineProperty(global, 'performance', { configurable: true, value: { now: () => time } });
  global.document = { hidden: false, addEventListener: (key, fn) => { listeners[key] = fn; }, removeEventListener: key => delete listeners[key] };
  global.window = { location: { origin: 'https://test.local' } };
  const track = { readyState: 'live', muted: false, enabled: true, stop() { this.readyState = 'ended'; }, addEventListener(key, fn) { if (key === 'ended') endedListener = fn; if (key === 'mute') muteListener = fn; } };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const video = { currentTime: 0, readyState: 4, paused: false, ended: false, srcObject: null, play: async () => {} };
  Object.defineProperty(global, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: async () => { track.readyState = 'live'; track.muted = false; return stream; } } } });
  global.requestAnimationFrame = fn => { const id = ++sequence; rafs.set(id, fn); return id; };
  global.cancelAnimationFrame = id => rafs.delete(id);
  global.setInterval = fn => { const id = ++sequence; intervals.set(id, fn); return id; };
  global.clearInterval = id => intervals.delete(id);
  global.fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    if (pendingReply) { const reply = pendingReply; pendingReply = null; return await reply; }
    return response(true, url.endsWith('verify-for-vote'));
  };
  const source = evaluate('src/security/SecureVotingSession.js', {
    react: React, 'react-native': { Platform: { OS: 'web' }, View: 'View', Text: 'Text', Pressable: 'Pressable', ActivityIndicator: 'Spinner', StyleSheet: { create: x => x } },
    '@expo/vector-icons': { Ionicons: 'Icon' }, '@react-native-async-storage/async-storage': { getItem: async () => 'test-session' },
    '../config/api': { API: 'https://test.local' }, './VotingCameraGuard': policy,
    '../accessibility/CameraGuidance': { faceBounds: () => ({}), cameraDirection: () => 'hold' },
    './FaceCaptureV2': { createFaceEngine: async () => ({}), extractFaceImage: async () => descriptor.slice(), clearFaceSamples: samples => samples?.forEach(s => s.fill(0)),
      captureFaceSamples: async () => { if (pendingCapture) { const p = pendingCapture; pendingCapture = null; return await p; } return [descriptor.slice(), descriptor.slice(), descriptor.slice()]; } },
    'test-vision': { FilesetResolver: { forVisionTasks: async () => ({}) }, FaceLandmarker: { createFromOptions: async () => ({ close() {}, detectForVideo() {
      return { faceLandmarks: Array.from({ length: count }, () => []), faceBlendshapes: [{ categories: [{ categoryName: 'eyeBlinkLeft', score: blink }, { categoryName: 'eyeBlinkRight', score: blink }] }] };
    } }) } },
  });
  function Probe() { api = source.useSecureVotingSession(); return null; }
  let view;
  await act(async () => { view = renderer.create(React.createElement(source.SecureVotingSessionProvider, null, React.createElement(Probe)), { createNodeMock: node => node.type === 'video' ? video : {} }); });
  async function tick({ faces = count, eyes = blink, advance = 250, fresh = true } = {}) {
    count = faces; blink = eyes; time += advance; if (fresh) video.currentTime = ++frame;
    await act(async () => { const current = [...rafs.values()]; rafs.clear(); current.forEach(fn => fn(time)); for (const fn of [...intervals.values()]) fn(); });
  }
  async function start() {
    let pending;
    await act(async () => { track.readyState = 'live'; track.muted = false; pending = api.startSession({ id: 1 }); });
    await tick(); await act(async () => { await pending; });
  }
  async function verify() { await tick({ faces: 1, eyes: 0.8 }); await tick({ eyes: 0 }); }
  return { get api() { return api; }, calls, tick, start, verify,
    descriptor: n => { descriptor = vector(n); }, reply: p => { pendingReply = p; }, capture: p => { pendingCapture = p; },
    hidden: async () => act(async () => { document.hidden = true; listeners.visibilitychange(); }),
    mute: async () => act(async () => { track.muted = true; muteListener(); }),
    async close() { await act(async () => view.unmount()); for (const [key, value] of Object.entries(saved)) {
      if (key === 'navigator') { if (value) Object.defineProperty(global, key, value); else delete global[key]; }
      else Object.defineProperty(global, key, { configurable: true, writable: true, value });
    } },
  };
}
function response(match, vote = false) { return { ok: true, json: async () => ({ face_signal_match: match, ...(vote ? { voting_authorization: 'vote-token', expires_at: Date.now() + 30000 } : {}) }) }; }

test('provider reproduces the reported two-face swap and requires a fresh server match after restart', async () => {
  const f = await fixture();
  try {
    await f.start(); await f.verify(); assert.equal(f.api.canProceed, true);
    await f.tick({ faces: 2 }); assert.equal(f.api.status, 'locked'); assert.equal(f.api.identityVerified, false);
    f.descriptor(1); await f.tick({ faces: 1, advance: 10000 }); assert.equal(f.api.canProceed, false);
    await assert.rejects(() => f.api.authorizeVote(1));
    await f.start(); f.reply(Promise.resolve(response(false))); await f.verify();
    assert.equal(f.api.status, 'locked'); assert.equal(f.api.canProceed, false);
    assert.equal(f.calls.filter(c => c.url.endsWith('/verify')).length, 2);
  } finally { await f.close(); }
});
test('provider ignores a successful server reply arriving after two faces', async () => {
  const f = await fixture();
  try {
    await f.start(); const pending = deferred(); f.reply(pending.promise); await f.verify();
    assert.equal(f.api.status, 'verifying'); await f.tick({ faces: 2 });
    await act(async () => pending.resolve(response(true)));
    assert.equal(f.api.status, 'locked'); assert.equal(f.api.identityVerified, false);
  } finally { await f.close(); }
});
test('same face restores only after restart; periodic mismatches do not replace the original reference', async () => {
  const f = await fixture();
  try {
    await f.start(); await f.verify(); await f.tick({ faces: 0 }); assert.equal(f.api.canProceed, false);
    await f.tick({ faces: 1 }); assert.equal(f.api.canProceed, false);
    await f.start(); await f.verify(); assert.equal(f.api.canProceed, true);
    f.descriptor(1); await f.tick({ advance: 3200 }); assert.equal(f.api.status, 'locked');
  } finally { await f.close(); }
});
test('provider locks on frozen video and on backgrounding', async () => {
  let f = await fixture();
  try { await f.start(); await f.verify(); await f.tick({ advance: 1900, fresh: false }); assert.equal(f.api.status, 'locked'); }
  finally { await f.close(); }
  f = await fixture();
  try { await f.start(); await f.verify(); await f.hidden(); assert.equal(f.api.status, 'locked'); }
  finally { await f.close(); }
});
test('a final successful response cannot issue a usable permission after an interruption', async () => {
  const f = await fixture();
  try {
    await f.start(); await f.verify(); const reply = deferred(); f.reply(reply.promise);
    let pending; await act(async () => { pending = f.api.authorizeVote(1); pending.catch(() => {}); });
    await f.tick({ faces: 2 });
    await act(async () => { reply.resolve(response(true, true)); await assert.rejects(pending); });
    assert.equal(f.api.canProceed, false);
    assert.throws(() => f.api.assertVoteAuthorizationCurrent('vote-token', 1));
  } finally { await f.close(); }
});
test('successful final check is usable once and contains no candidate information', async () => {
  const f = await fixture();
  try {
    await f.start(); await f.verify(); let permission;
    await act(async () => { permission = await f.api.authorizeVote(1); });
    assert.equal(permission.votingAuthorization, 'vote-token');
    f.api.assertVoteAuthorizationCurrent(permission.votingAuthorization, 1);
    assert.throws(() => f.api.assertVoteAuthorizationCurrent(permission.votingAuthorization, 1));
    assert.deepEqual(Object.keys(f.calls.at(-1).body).sort(), ['election_id', 'embeddings', 'model_id']);
  } finally { await f.close(); }
});
test('an old successful request cannot overwrite a restarted session', async () => {
  const f = await fixture();
  try {
    await f.start(); const old = deferred(); f.reply(old.promise); await f.verify();
    assert.equal(f.api.status, 'verifying'); await f.tick({ faces: 2 });
    await f.start(); f.reply(Promise.resolve(response(false))); await f.verify();
    await act(async () => old.resolve(response(true)));
    assert.equal(f.api.status, 'locked'); assert.equal(f.api.identityVerified, false);
  } finally { await f.close(); }
});
test('a camera mute and interruption during sample capture revoke identity immediately', async () => {
  const f = await fixture();
  try {
    await f.start(); await f.verify(); const samples = deferred(); f.capture(samples.promise);
    let pending; await act(async () => { pending = f.api.authorizeVote(1); pending.catch(() => {}); });
    await f.mute(); assert.equal(f.api.status, 'locked'); assert.equal(f.api.identityVerified, false);
    await act(async () => { samples.resolve([vector(0), vector(0), vector(0)]); await assert.rejects(pending); });
    assert.equal(f.calls.filter(c => c.url.endsWith('/verify-for-vote')).length, 0);
  } finally { await f.close(); }
});
test('all modified JavaScript parses and the vote guard runs after credential lookup immediately before POST', () => {
  for (const file of fs.readdirSync(root, { recursive: true }).filter(f => f.endsWith('.js'))) parser.parse(fs.readFileSync(path.join(root, file), 'utf8'), { sourceType: 'module', plugins: ['jsx'] });
  const code = fs.readFileSync(path.join(root, 'src/screens/ReviewVoteScreen.js'), 'utf8');
  let cast;
  traverse(parser.parse(code, { sourceType: 'module', plugins: ['jsx'] }), { FunctionDeclaration(p) { if (p.node.id.name === 'castVote') cast = code.slice(p.node.start, p.node.end); } });
  assert.ok(cast.indexOf('await AsyncStorage.getItem') < cast.indexOf('assertVoteAuthorizationCurrent('));
  assert.match(cast, /assertVoteAuthorizationCurrent\(votingAuthorization, election.id\);\s+const response = await fetch/);
});
