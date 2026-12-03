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
};

const fallbackProfile = {
  photo: null,
  symbolIcon: 'person-outline',
  symbolColor: '#62748A',
  symbolBackground: '#F3F5F7',
  summary: 'Candidate information is available for voter review.',
  background:
    'Review the candidate information provided for this election before making your selection.',
  focusAreas: [],
};

export function getCandidateProfile(candidate) {
  const key = candidate?.name?.trim().toLowerCase();

  return candidateProfiles[key] || fallbackProfile;
}

