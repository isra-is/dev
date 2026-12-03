// A face count is not an identity approval. Interruptions invalidate all work
// started before them, including delayed successful network responses.
export const MAX_FRAME_AGE_MS = 1800;
export const MAX_IDENTITY_AGE_MS = 7000;

export function createVotingCameraGuard(now = () => performance.now()) {
  let generation = 0;
  let revision = 0;
  let electionId = null;
  let active = false;
  let locked = false;
  let verified = false;
  let checking = false;
  let faceCount = 0;
  let frameAt = null;
  let identityAt = null;
  let permit = null;

  const snapshot = () => ({ generation, revision, electionId });
  const same = stamp => Boolean(stamp && active && !locked &&
    stamp.generation === generation && stamp.revision === revision &&
    stamp.electionId === electionId);
  const live = () => active && !locked && faceCount === 1 &&
    frameAt !== null && now() - frameAt <= MAX_FRAME_AGE_MS;
  const ready = () => live() && verified && identityAt !== null &&
    now() - identityAt <= MAX_IDENTITY_AGE_MS;
  const invalidate = () => {
    if (!locked) revision += 1;
    locked = true;
    verified = false;
    checking = false;
    identityAt = null;
    permit = null;
  };
  const requireLive = stamp => {
    if (!same(stamp) || !live()) {
      throw new Error('The camera session changed or stopped. Restart the identity check.');
    }
  };
  return {
    start(id) {
      generation += 1; revision += 1;
      electionId = Number(id); active = true; locked = false;
      verified = checking = false; faceCount = 0;
      frameAt = identityAt = permit = null;
      return snapshot();
    },
    stop() {
      generation += 1; revision += 1; active = false;
      verified = checking = false; locked = false;
      faceCount = 0; electionId = frameAt = identityAt = permit = null;
    },
    observe(count) {
      if (!active || locked) return;
      frameAt = now();
      if (count !== 1) {
        if (count > 1 || verified || checking) invalidate();
        else if (faceCount === 1) revision += 1;
        permit = null;
      }
      faceCount = count;
    },
    beginVerification() {
      const stamp = snapshot(); requireLive(stamp); checking = true;
      return stamp;
    },
    acceptVerification(stamp) {
      requireLive(stamp); verified = true; checking = false; identityAt = now();
    },
    refreshIdentity(stamp) {
      requireLive(stamp);
      if (!verified) throw new Error('Identity approval is no longer valid.');
      identityAt = now();
    },
    beginAuthorization(id) {
      if (Number(id) !== electionId || !ready()) {
        throw new Error('A fresh identity check is required before voting.');
      }
      permit = null;
      return snapshot();
    },
    issuePermit(stamp, token, expiresAt) {
      requireLive(stamp);
      if (!verified || typeof token !== 'string' || !token ||
          !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
        throw new Error('Fresh voting permission was not confirmed.');
      }
      identityAt = now();
      permit = { token, expiresAt, stamp };
    },
    consumePermit(token, id) {
      const current = permit;
      permit = null;
      if (!current || current.token !== token || Number(id) !== electionId ||
          !same(current.stamp) || !ready() || current.expiresAt <= Date.now()) {
        throw new Error('Voting was paused. Restart the identity check before casting.');
      }
    },
    snapshot, same, live, ready, requireLive, invalidate,
    get locked() { return locked; },
    get verified() { return verified; },
    get checking() { return checking; },
    get frameAt() { return frameAt; },
  };
}
