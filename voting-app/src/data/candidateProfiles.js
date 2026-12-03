// Candidate details come from the backend by candidate ID, never by matching a name.
export function getCandidateProfile(candidate) {
  const p = candidate?.profile;
  const status = !p ? 'Profile details not provided.' : p.profile_kind === 'DEMO'
    ? 'Fictional demo profile.' : p.review_status === 'REVIEWED'
      ? 'Evidence reviewed by an administrator. This is a manual review, not a guarantee of authenticity.'
      : p.review_status === 'REJECTED' ? 'Information rejected during review.' : 'Declared information. Evidence review pending.';
  const fields = [ ['education', 'Education', 'school-outline'], ['occupation', 'Current occupation', 'briefcase-outline'],
    ['previous_roles', 'Previous work and roles', 'time-outline'], ['party_history', 'Previous party affiliations', 'people-outline'],
    ['community_work', 'Community work and achievements', 'heart-outline'], ['priorities', 'Election priorities', 'list-outline'],
    ['evidence_references', 'Public evidence references', 'document-text-outline'] ];
  return {
    photo: p?.photo_data ? { uri: p.photo_data } : null,
    symbolIcon: 'person-outline', symbolColor: '#1769E8', symbolBackground: '#EEF5FF',
    summary: [status, p?.summary].filter(Boolean).join(' '),
    background: [status, p?.summary].filter(Boolean).join('\n\n'),
    focusAreas: p ? fields.map(([key, title, icon]) => ({ title, icon, detail: p[key] || 'Not provided.' })) : [],
  };
}
