'use strict';
// State/constituency eligibility and evidence-labelled candidate profiles.
const { z } = require('zod');
const { createHash } = require('node:crypto');
const normalize = value => String(value || '').trim().toLowerCase();
const validPlace = value => !!normalize(value) && normalize(value) !== 'not_set';
function sameJurisdiction(voter, election) {
  return validPlace(election.state) && validPlace(election.constituency) &&
    validPlace(voter.state) && validPlace(voter.constituency) &&
    normalize(voter.state) === normalize(election.state) &&
    normalize(voter.constituency) === normalize(election.constituency) &&
    voter.registry_status === 'ELIGIBLE' &&
    normalize(voter.registry_state) === normalize(voter.state) &&
    normalize(voter.registry_constituency) === normalize(voter.constituency);
}
function initElectionReadiness(db) {
  db.transaction(() => {
    if (!db.prepare('PRAGMA table_info(elections)').all().some(c => c.name === 'state')) {
      db.exec('ALTER TABLE elections ADD COLUMN state TEXT;');
    }
    db.exec(`CREATE TABLE IF NOT EXISTS candidate_profiles (
      candidate_id INTEGER PRIMARY KEY REFERENCES candidates(id),
      profile_json TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      review_status TEXT NOT NULL DEFAULT 'UNREVIEWED'
        CHECK(review_status IN ('UNREVIEWED','REVIEWED','REJECTED')),
      review_note TEXT NOT NULL DEFAULT '',
      reviewed_by INTEGER REFERENCES administrators(id),
      reviewed_at TEXT,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );`);
  }).immediate();
}
const stateSchema = z.string().trim().min(2).max(100)
  .refine(validPlace, 'Enter the approved state name.');
const text = (max = 1500) => z.string().trim().max(max).default('');
// Only bounded JPEG data is accepted; no remote URLs, SVG, HTML or filenames.
function validPhoto(value) {
  if (value === '') return true;
  if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return false;
  const data = Buffer.from(value.slice(23), 'base64');
  if (data.length > 24000 || data.length < 20 || data.toString('base64') !== value.slice(23) ||
      data.readUInt16BE(0) !== 0xffd8 || data.readUInt16BE(data.length - 2) !== 0xffd9) return false;
  let offset = 2;
  while (offset + 4 < data.length) {
    if (data[offset] !== 0xff) return false;
    const marker = data[offset + 1], len = data.readUInt16BE(offset + 2);
    if (len < 2 || offset + 2 + len > data.length) return false;
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (len < 8) return false;
      const h = data.readUInt16BE(offset + 5), w = data.readUInt16BE(offset + 7);
      return w > 0 && h > 0 && w <= 384 && h <= 384;
    }
    if (marker === 0xda) return false;
    offset += len + 2;
  }
  return false;
}
const profileSchema = z.object({
  profile_kind: z.enum(['DEMO', 'DECLARED']),
  summary: z.string().trim().min(5).max(400),
  education: text(), occupation: text(), previous_roles: text(),
  party_history: text(), community_work: text(), priorities: text(),
  evidence_references: text(2000),
  photo_data: z.string().max(32023).default('').refine(validPhoto, 'Choose a JPEG/PNG photo using the photo button.'),
}).strict();
function candidateProfile(db, id, admin = false) {
  const row = db.prepare('SELECT * FROM candidate_profiles WHERE candidate_id = ?').get(id);
  if (!row) return null;
  const result = { ...JSON.parse(row.profile_json), revision: row.revision,
    review_status: row.review_status, reviewed_at: row.reviewed_at,
    content_hash: row.content_hash };
  if (admin) Object.assign(result, { review_note: row.review_note, reviewed_by: row.reviewed_by });
  return result;
}
function profilesReady(db, electionId) {
  const rows = db.prepare(`SELECT c.id, p.profile_json, p.review_status FROM candidates c
    LEFT JOIN candidate_profiles p ON p.candidate_id=c.id WHERE c.election_id=?`).all(electionId);
  return rows.length >= 2 && rows.every(row => row.profile_json &&
    (JSON.parse(row.profile_json).profile_kind === 'DEMO' || row.review_status === 'REVIEWED'));
}
function installReadinessRoutes({ router, db, authenticateAdministrator, requireAdministratorRole, audit }) {
  function route(path, callback) {
    router.patch(path, authenticateAdministrator, requireAdministratorRole('ELECTION_ADMIN'), (req, res) => {
      try {
        const electionId = Number(req.params.electionId), candidateId = Number(req.params.candidateId);
        if (!Number.isSafeInteger(electionId) || electionId < 1 ||
            (req.params.candidateId && (!Number.isSafeInteger(candidateId) || candidateId < 1)))
          return res.status(400).json({ error: 'Invalid record ID.' });
        const result = db.transaction(() => callback(req, electionId, candidateId)).immediate();
        return res.status(result.status || 200).json(result.body || result);
      } catch (error) {
        console.error('Election readiness update failed:', error.message);
        return res.status(500).json({ error: 'The update failed. No partial change was saved.' });
      }
    });
  }
  const fail = (status, error) => ({ status, body: { error } });
  const log = (req, action, resourceType, resourceId, details) => audit({
    adminId: req.administrator.id, adminRole: req.administrator.role,
    action, resourceType, resourceId, outcome: 'SUCCESS', details,
  });
  route('/elections/:electionId/state', (req, electionId) => {
    const input = z.object({ state: stateSchema }).strict().safeParse(req.body);
    if (!input.success) return fail(400, 'Enter a state name (2–100 characters).');
    const election = db.prepare('SELECT * FROM elections WHERE id=?').get(electionId);
    if (!election) return fail(404, 'Election not found.');
    if (validPlace(election.state)) return fail(409, 'This election already has a locked state. Create a new election to use another state.');
    // Legacy elections can be configured once, only if ALL existing participants
    // match the chosen jurisdiction and their linked registry records.
    const voters = db.prepare(`SELECT v.state, v.constituency, r.state AS registry_state,
      r.constituency AS registry_constituency, 'ELIGIBLE' AS registry_status
      FROM voter_election_participation p JOIN voters v ON v.id=p.voter_id
      LEFT JOIN eligible_voters r ON r.claimed_by_voter_id=v.id WHERE p.election_id=?`).all(electionId);
    if (voters.some(v => !sameJurisdiction(v, { ...election, state: input.data.state })))
      return fail(409, 'Existing participants do not all match this state and constituency. Preserve this election and create a separate demo election.');
    db.prepare('UPDATE elections SET state=? WHERE id=?').run(input.data.state, electionId);
    log(req, 'ELECTION_STATE_CONFIGURED', 'ELECTION', electionId, { state: input.data.state, constituency: election.constituency });
    return { message: 'State saved and locked.', state: input.data.state };
  });
  function editable(electionId, candidateId) {
    const row = db.prepare(`SELECT e.status FROM candidates c JOIN elections e ON e.id=c.election_id
      WHERE c.id=? AND e.id=?`).get(candidateId, electionId);
    if (!row) return fail(404, 'Candidate not found in this election.');
    if (row.status !== 'UPCOMING') return fail(409, 'Candidate profiles are locked after activation. Create a new upcoming demo election.');
    return null;
  }
  route('/elections/:electionId/candidates/:candidateId/profile', (req, electionId, candidateId) => {
    const problem = editable(electionId, candidateId); if (problem) return problem;
    const input = profileSchema.safeParse(req.body);
    if (!input.success) return fail(400, input.error.issues[0].message);
    const json = JSON.stringify(input.data), hash = createHash('sha256').update(json).digest('hex');
    db.prepare(`INSERT INTO candidate_profiles(candidate_id,profile_json,content_hash) VALUES(?,?,?)
      ON CONFLICT(candidate_id) DO UPDATE SET profile_json=excluded.profile_json,
      content_hash=excluded.content_hash, revision=revision+1, review_status='UNREVIEWED',
      review_note='', reviewed_by=NULL, reviewed_at=NULL, updated_at=CURRENT_TIMESTAMP`).run(candidateId, json, hash);
    log(req, 'CANDIDATE_PROFILE_SAVED', 'CANDIDATE', candidateId, { election_id: electionId, content_hash: hash, profile_kind: input.data.profile_kind });
    return { message: 'Profile saved. Any previous review has been cleared.', profile: candidateProfile(db, candidateId, true) };
  });
  route('/elections/:electionId/candidates/:candidateId/review', (req, electionId, candidateId) => {
    const problem = editable(electionId, candidateId); if (problem) return problem;
    const input = z.object({ decision: z.enum(['REVIEWED','REJECTED']),
      revision: z.number().int().positive(), note: z.string().trim().min(10).max(1500) }).strict().safeParse(req.body);
    if (!input.success) return fail(400, 'Provide a review decision, current revision and a review note of at least 10 characters.');
    const profile = candidateProfile(db, candidateId, true);
    if (!profile) return fail(409, 'Save the profile before reviewing it.');
    if (profile.profile_kind === 'DEMO') return fail(409, 'Fictional demo information must not be marked as reviewed factual claims.');
    if (profile.revision !== input.data.revision) return fail(409, 'Profile changed. Reload and review the current version.');
    if (input.data.decision === 'REVIEWED' && profile.evidence_references.length < 10)
      return fail(400, 'Add public evidence references and check them before marking this profile reviewed.');
    db.prepare(`UPDATE candidate_profiles SET review_status=?, review_note=?, reviewed_by=?,
      reviewed_at=CURRENT_TIMESTAMP WHERE candidate_id=?`).run(input.data.decision, input.data.note, req.administrator.id, candidateId);
    log(req, 'CANDIDATE_PROFILE_REVIEWED', 'CANDIDATE', candidateId, { election_id: electionId,
      decision: input.data.decision, revision: profile.revision, content_hash: profile.content_hash });
    return { message: 'Review recorded. This is a manual evidence review, not automatic fact verification.', profile: candidateProfile(db, candidateId, true) };
  });
}
module.exports = { initElectionReadiness, sameJurisdiction, stateSchema, candidateProfile,
  profilesReady, installReadinessRoutes, validPhoto };
