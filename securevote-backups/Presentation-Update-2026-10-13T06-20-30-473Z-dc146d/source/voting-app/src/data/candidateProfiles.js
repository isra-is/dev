const sharedDemoFocusAreas = [
  {
    icon: 'person-circle-outline',
    title: 'Candidate profile',
    detail:
      'Review the verified candidate information supplied for this election.',
  },
  {
    icon: 'document-text-outline',
    title: 'Election priorities',
    detail:
      'Review official priorities and manifesto information when provided.',
  },
  {
    icon: 'shield-checkmark-outline',
    title: 'Verified information',
    detail:
      'Candidate information should come from authorised election records.',
  },
];

const candidateProfiles = {
  'aarav sharma': {
    photo: require('../../assets/candidates/aarav-sharma.png'),
    symbolIcon: 'trending-up-outline',
    symbolColor: '#1769E8',
    symbolBackground: '#EEF5FF',
    summary:
      'Former civil servant focused on transparency and public service.',
    background:
      'Aarav Sharma has worked in civic administration and community programmes focused on transparent public services and accountable local governance.',
    focusAreas: [
      {
        icon: 'people-outline',
        title: 'Public service',
        detail:
          'Improving access to reliable local services and citizen support.',
      },
      {
        icon: 'eye-outline',
        title: 'Transparency',
        detail:
          'Clearer public information and accountable decision-making.',
      },
    ],
  },

  'priya iyer': {
    photo: require('../../assets/candidates/priya-iyer.png'),
    symbolIcon: 'leaf-outline',
    symbolColor: '#16834B',
    symbolBackground: '#ECFDF3',
    summary:
      'Policy analyst working on education and healthcare reform.',
    background:
      'Priya Iyer has worked with community groups and local initiatives across Mumbai, with a focus on clean neighbourhoods, better schools, and accessible healthcare.',
    focusAreas: [
      {
        icon: 'people-outline',
        title: 'Public service',
        detail:
          'Strengthening local services and citizen participation.',
      },
      {
        icon: 'medkit-outline',
        title: 'Education & healthcare',
        detail:
          'Improving access and quality for every family.',
      },
    ],
  },

  'rohan deshmukh': {
    photo: require('../../assets/candidates/rohan-deshmukh.png'),
    symbolIcon: 'star-outline',
    symbolColor: '#62748A',
    symbolBackground: '#F3F5F7',
    summary:
      'Community organiser advocating for local development.',
    background:
      'Rohan Deshmukh has organised neighbourhood initiatives and resident forums focused on local infrastructure, public services, and community participation.',
    focusAreas: [
      {
        icon: 'people-outline',
        title: 'Community work',
        detail:
          'Helping residents participate in local planning and decisions.',
      },
      {
        icon: 'business-outline',
        title: 'Local development',
        detail:
          'Improving neighbourhood infrastructure and essential services.',
      },
    ],
  },

  // Current SecureVote academic-prototype candidates.
  // These descriptions intentionally avoid invented political claims.
  'ishaq': {
    photo: null,
    symbolIcon: 'person-outline',
    symbolColor: '#1769E8',
    symbolBackground: '#EEF5FF',
    summary:
      'Candidate registered for this election. Open the profile to review available information.',
    background:
      'This is a demonstration candidate profile for the SecureVote academic prototype. In a real election, this section should display verified information supplied by the authorised election body.',
    focusAreas: sharedDemoFocusAreas,
  },

  'isra': {
    photo: null,
    symbolIcon: 'person-outline',
    symbolColor: '#1769E8',
    symbolBackground: '#EEF5FF',
    summary:
      'Candidate registered for this election. Open the profile to review available information.',
    background:
      'This is a demonstration candidate profile for the SecureVote academic prototype. In a real election, this section should display verified information supplied by the authorised election body.',
    focusAreas: sharedDemoFocusAreas,
  },

  'madeeha': {
    photo: null,
    symbolIcon: 'person-outline',
    symbolColor: '#1769E8',
    symbolBackground: '#EEF5FF',
    summary:
      'Candidate registered for this election. Open the profile to review available information.',
    background:
      'This is a demonstration candidate profile for the SecureVote academic prototype. In a real election, this section should display verified information supplied by the authorised election body.',
    focusAreas: sharedDemoFocusAreas,
  },

  'shirin': {
    photo: null,
    symbolIcon: 'person-outline',
    symbolColor: '#1769E8',
    symbolBackground: '#EEF5FF',
    summary:
      'Candidate registered for this election. Open the profile to review available information.',
    background:
      'This is a demonstration candidate profile for the SecureVote academic prototype. In a real election, this section should display verified information supplied by the authorised election body.',
    focusAreas: sharedDemoFocusAreas,
  },
};

const fallbackProfile = {
  photo: null,
  symbolIcon: 'person-outline',
  symbolColor: '#62748A',
  symbolBackground: '#F3F5F7',
  summary:
    'Candidate registered for this election. Review the available information before making your selection.',
  background:
    'Verified candidate information has not yet been added to this prototype.',
  focusAreas: sharedDemoFocusAreas,
};

export function getCandidateProfile(candidate) {
  const key = candidate?.name?.trim().toLowerCase();

  return candidateProfiles[key] || fallbackProfile;
}