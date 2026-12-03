// CandidatesScreen.js - candidate list and candidate profile

import React, { useEffect, useMemo, useState } from 'react';

import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import AsyncStorage from
  '@react-native-async-storage/async-storage';

import { Ionicons } from '@expo/vector-icons';

import { SafeAreaView } from
  'react-native-safe-area-context';

import { getCandidateProfile } from
  '../data/candidateProfiles';

import { API } from '../config/api';

import { useSecureVotingSession } from
  '../security/SecureVotingSession';

import SecureVoteLanguageSelector from
  '../i18n/SecureVoteLanguageSelector';

import { useSecureVoteI18n } from
  '../i18n/SecureVoteI18n';

import {
  useAccessibility,
  useAccessibleHomeStyles,
} from '../accessibility/AccessibilitySettings';

const colors = {
  background: '#FFFDF8',
  surface: '#FFFFFF',
  primary: '#1769E8',
  primaryDark: '#0F56C6',
  text: '#102A43',
  muted: '#62748A',
  border: '#D8E2EF',
  paleBlue: '#EEF5FF',
  paleGreen: '#ECFDF3',
  green: '#16834B',
  paleRed: '#FFF1F0',
  red: '#B42318',
};

function useCandidateStyles() {
  const styles = useAccessibleHomeStyles(baseStyles);
  const { highContrast } = useAccessibility();

  if (!highContrast) return styles;

  return {
    ...styles,

    brandShield: {
      ...styles.brandShield,
      backgroundColor: '#111111',
    },

    sessionStartButton: {
      ...styles.sessionStartButton,
      backgroundColor: '#111111',
    },

    sessionStartButtonText: {
      ...styles.sessionStartButtonText,
      color: '#FFFFFF',
    },

    primaryButton: {
      ...styles.primaryButton,
      backgroundColor: '#111111',
    },

    primaryButtonText: {
      ...styles.primaryButtonText,
      color: '#FFFFFF',
    },

    profilePrimaryButton: {
      ...styles.profilePrimaryButton,
      backgroundColor: '#111111',
    },

    profilePrimaryText: {
      ...styles.profilePrimaryText,
      color: '#FFFFFF',
    },
  };
}

function Header({ navigation, onBack }) {
  const styles = useCandidateStyles();
  const { t } = useSecureVoteI18n();
  const { openAccessibility } = useAccessibility();
  return (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        <Pressable
          style={styles.backButton}
          onPress={onBack || (() => navigation.goBack())}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons
            name="arrow-back"
            size={23}
            color={colors.text}
          />
        </Pressable>

        <View style={styles.brandShield}>
          <Ionicons
            name="shield-checkmark"
            size={17}
            color="#FFFFFF"
          />
        </View>

        <Text style={styles.brandName}>
          SecureVote
        </Text>
      </View>

      <View style={styles.headerActions}>
        <SecureVoteLanguageSelector />

        <Pressable
          style={styles.accessibilityButton}
          onPress={openAccessibility}
          accessibilityRole="button"
          accessibilityLabel="Accessibility options"
        >
          <Ionicons
            name="accessibility-outline"
            size={20}
            color={colors.text}
          />
        </Pressable>
      </View>
    </View>
  );
}

function SecureSessionGate({
  election,
  activeForElection,
  status,
  message,
  starting,
  onStart,
  onCancel,
}) {
  const styles = useCandidateStyles();
  const { t } = useSecureVoteI18n();
  return (
    <View style={styles.sessionGateWrap}>
      <View style={styles.sessionGateIcon}>
        <Ionicons
          name="shield-checkmark-outline"
          size={34}
          color={colors.primary}
        />
      </View>

      <Text style={styles.sessionGateTitle}>
        {activeForElection
          ? t('candidates.secureIdentityCheck')
          : t('candidates.startSecureVoting')}
      </Text>

      <Text style={styles.sessionGateText}>
        {activeForElection
          ? message
          : t('candidates.cameraPrivacy')}
      </Text>

      <View style={styles.sessionAssurance}>
        <Ionicons
          name="eye-off-outline"
          size={18}
          color={colors.green}
        />
        <Text style={styles.sessionAssuranceText}>
          Candidate choices are never sent to the face-verification endpoint.
        </Text>
      </View>

      {!activeForElection ? (
        <Pressable
          style={({ pressed }) => [
            styles.sessionStartButton,
            pressed && styles.primaryButtonPressed,
          ]}
          onPress={onStart}
          disabled={starting}
          accessibilityRole="button"
          accessibilityLabel={`Start secure voting for ${election?.title || 'this election'}`}
        >
          {starting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Ionicons
                name="camera-outline"
                size={22}
                color="#FFFFFF"
              />
              <Text style={styles.sessionStartButtonText}>
                Start secure voting
              </Text>
            </>
          )}
        </Pressable>
      ) : (
        <View style={styles.sessionWaitingRow}>
          {status !== 'locked' && status !== 'error' ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <Ionicons
              name="warning-outline"
              size={22}
              color={colors.red}
            />
          )}

          <Text style={styles.sessionWaitingText}>
            {status === 'liveness'
              ? t('candidates.blinkInstruction')
              : status === 'paused'
                ? t('candidates.correctCamera')
                : status === 'locked' || status === 'error'
                  ? t('candidates.restartSession')
                  : t('candidates.preparingModels')}
          </Text>
        </View>
      )}

      {activeForElection ? (
        <Pressable
          style={styles.sessionCancelButton}
          onPress={onCancel}
          accessibilityRole="button"
        >
          <Text style={styles.sessionCancelButtonText}>
            {t('candidates.cancelSecureSession')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function ElectionContext({ election }) {
  const styles = useCandidateStyles();
  const { t } = useSecureVoteI18n();
  return (
    <View style={styles.electionContext}>
      <View style={styles.electionIcon}>
        <Ionicons
          name="document-text-outline"
          size={25}
          color={colors.primary}
        />
      </View>

      <View style={styles.electionCopy}>
        <Text style={styles.electionTitle}>
          {election?.title || t('candidates.activeElection')}
        </Text>

        <Text style={styles.electionMeta}>
          {election?.constituency || t('candidates.yourConstituency')}
        </Text>
      </View>
    </View>
  );
}

function CandidatePortrait({ candidate, size = 72 }) {
  const styles = useCandidateStyles();
  const { t } = useSecureVoteI18n();
  const profile = getCandidateProfile(candidate);

  if (!profile.photo) {
    const initials = String(candidate?.name || '?')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('');

    return (
      <View
        style={[
          styles.portraitFallback,
          { width: size, height: size, borderRadius: size / 2 },
        ]}
        accessibilityLabel={`${candidate?.name || 'Candidate'} portrait placeholder`}
      >
        <Text
          style={[
            styles.portraitInitials,
            { fontSize: Math.max(18, size * 0.30) },
          ]}
        >
          {initials}
        </Text>
      </View>
    );
  }

  return (
    <Image
      source={profile.photo}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: '#EDF3F8',
      }}
      resizeMode="cover"
      accessibilityLabel={`${candidate.name} candidate portrait`}
    />
  );
}

function CandidateRow({
  candidate,
  selected,
  onSelect,
  onViewProfile,
}) {
  const styles = useCandidateStyles();
  const { t } = useSecureVoteI18n();
  const profile = getCandidateProfile(candidate);

  return (
    <View style={styles.candidateRow}>
      <Pressable
        style={styles.radioButton}
        onPress={onSelect}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={`Select ${candidate.name}`}
      >
        <View
          style={[
            styles.radioOuter,
            selected && styles.radioOuterSelected,
          ]}
        >
          {selected ? (
            <View style={styles.radioInner} />
          ) : null}
        </View>
      </Pressable>

      <CandidatePortrait candidate={candidate} />

      <View style={styles.candidateCopy}>
        <Text style={styles.candidateName}>
          {candidate.name}
        </Text>

        <Text style={styles.candidateParty}>
          {candidate.party}
        </Text>

        <Text style={styles.candidateSummary}>
          {profile.summary}
        </Text>

        <Pressable
          style={styles.profileLink}
          onPress={onViewProfile}
          accessibilityRole="button"
          accessibilityLabel={`View ${candidate.name} profile`}
        >
          <Text style={styles.profileLinkText}>
            {t('candidates.viewProfile')}
          </Text>

          <Ionicons
            name="chevron-forward"
            size={15}
            color={colors.primary}
          />
        </Pressable>
      </View>

      <View
        style={[
          styles.symbolBadge,
          { backgroundColor: profile.symbolBackground },
        ]}
        accessibilityLabel={`${candidate.party} symbol`}
      >
        <Ionicons
          name={profile.symbolIcon}
          size={29}
          color={profile.symbolColor}
        />
      </View>
    </View>
  );
}

function StatusMessage({ message, tone = 'error' }) {
  const styles = useCandidateStyles();
  const { t } = useSecureVoteI18n();
  const isError = tone === 'error';

  return (
    <View
      style={[
        styles.statusMessage,
        isError
          ? styles.errorMessage
          : styles.infoMessage,
      ]}
      accessibilityRole={isError ? 'alert' : undefined}
    >
      <Ionicons
        name={
          isError
            ? 'alert-circle-outline'
            : 'information-circle-outline'
        }
        size={19}
        color={isError ? colors.red : colors.primary}
      />

      <Text
        style={[
          styles.statusMessageText,
          { color: isError ? colors.red : '#38536F' },
        ]}
      >
        {message}
      </Text>
    </View>
  );
}

function CandidateList({
  election,
  candidates,
  selectedCandidateId,
  onSelect,
  onViewProfile,
  onReview,
}) {
  const styles = useCandidateStyles();
  const { t } = useSecureVoteI18n();
  const selectedCandidate = candidates.find(
    (candidate) => candidate.id === selectedCandidateId
  );

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>
          {t('candidates.chooseTitle')}
        </Text>

        <ElectionContext election={election} />

        <View style={styles.instructionRow}>
          <Ionicons
            name="information-circle-outline"
            size={18}
            color={colors.muted}
          />

          <Text style={styles.instructionText}>
            {t('candidates.selectOne')}
          </Text>
        </View>

        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Candidates"
        >
          {candidates.map((candidate) => (
            <CandidateRow
              key={candidate.id}
              candidate={candidate}
              selected={candidate.id === selectedCandidateId}
              onSelect={() => onSelect(candidate.id)}
              onViewProfile={() => onViewProfile(candidate)}
            />
          ))}
        </View>

        <StatusMessage
          tone="info"
          message={t('candidates.choicePrivate')}
        />

        <View style={styles.footer}>
          <Pressable
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && selectedCandidate && styles.primaryButtonPressed,
              !selectedCandidate && styles.primaryButtonDisabled,
            ]}
            onPress={onReview}
            disabled={!selectedCandidate}
            accessibilityRole="button"
            accessibilityState={{
              disabled: !selectedCandidate,
            }}
            accessibilityLabel="Review selected candidate"
          >
            <Text style={styles.primaryButtonText}>
              {t('candidates.reviewSelection')}
            </Text>

            <Ionicons
              name="arrow-forward"
              size={20}
              color="#FFFFFF"
            />
          </Pressable>
        </View>
      </ScrollView>
    </>
  );
}

function FocusArea({ item }) {
  const styles = useCandidateStyles();
  const { t } = useSecureVoteI18n();
  return (
    <View style={styles.focusArea}>
      <View style={styles.focusIcon}>
        <Ionicons
          name={item.icon}
          size={23}
          color={colors.primary}
        />
      </View>

      <View style={styles.focusCopy}>
        <Text style={styles.focusTitle}>
          {item.title}
        </Text>

        <Text style={styles.focusDetail}>
          {item.detail}
        </Text>
      </View>

      <Ionicons
        name="chevron-forward"
        size={19}
        color={colors.muted}
      />
    </View>
  );
}

function CandidateProfile({
  election,
  candidates,
  candidate,
  onChangeCandidate,
  onSelect,
  onCompare,
}) {
  const styles = useCandidateStyles();
  const { t } = useSecureVoteI18n();
  const profile = getCandidateProfile(candidate);
  const candidateIndex = candidates.findIndex(
    (item) => item.id === candidate.id
  );

  return (
    <ScrollView
      contentContainerStyle={styles.profileContent}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.profileTitle}>
        {t('candidates.profileTitle')}
      </Text>

      <View style={styles.profileElectionRow}>
        <View style={styles.profileElectionCopy}>
          <View style={styles.profileMetaRow}>
            <Ionicons
              name="calendar-outline"
              size={16}
              color={colors.muted}
            />

            <Text style={styles.profileMetaText}>
              {election?.title || t('candidates.activeElection')}
            </Text>
          </View>

          <View style={styles.profileMetaRow}>
            <Ionicons
              name="location-outline"
              size={16}
              color={colors.muted}
            />

            <Text style={styles.profileMetaText}>
              {election?.constituency || t('candidates.yourConstituency')}
            </Text>
          </View>
        </View>

        <View style={styles.countChip}>
          <Text style={styles.countChipText}>
            {candidateIndex + 1} of {candidates.length} candidates
          </Text>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.candidateTabs}
      >
        {candidates.map((item) => {
          const active = item.id === candidate.id;

          return (
            <Pressable
              key={item.id}
              style={[
                styles.candidateTab,
                active && styles.candidateTabActive,
              ]}
              onPress={() => onChangeCandidate(item)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Ionicons
                name="person-outline"
                size={17}
                color={
                  active ? colors.primary : colors.muted
                }
              />

              <Text
                style={[
                  styles.candidateTabText,
                  active && styles.candidateTabTextActive,
                ]}
              >
                {item.name.split(' ')[0]}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.profileHero}>
        {profile.photo ? (
          <Image
            source={profile.photo}
            style={styles.profilePortrait}
            resizeMode="cover"
            accessibilityLabel={`${candidate.name} candidate portrait`}
          />
        ) : (
          <View
            style={[
              styles.profilePortrait,
              styles.profilePortraitFallback,
            ]}
            accessibilityLabel={`${candidate.name} portrait placeholder`}
          >
            <Text style={styles.profilePortraitInitials}>
              {String(candidate.name || '?')
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((part) => part.charAt(0).toUpperCase())
                .join('')}
            </Text>

            <Text style={styles.profilePortraitPending}>
              {t('candidates.candidatePhoto')}
            </Text>
          </View>
        )}

        <View style={styles.profileHeroCopy}>
          <Text style={styles.profileCandidateName}>
            {candidate.name}
          </Text>

          <Text style={styles.profileCandidateParty}>
            {candidate.party}
          </Text>

          <View
            style={[
              styles.profileSymbol,
              { backgroundColor: profile.symbolBackground },
            ]}
          >
            <Ionicons
              name={profile.symbolIcon}
              size={35}
              color={profile.symbolColor}
            />
          </View>

          <Text style={styles.profileBackground}>
            {profile.background}
          </Text>
        </View>
      </View>

      {profile.focusAreas.length > 0 ? (
        <View style={styles.focusCard}>
          {profile.focusAreas.map((item, index) => (
            <React.Fragment key={item.title}>
              <FocusArea item={item} />

              {index < profile.focusAreas.length - 1 ? (
                <View style={styles.focusDivider} />
              ) : null}
            </React.Fragment>
          ))}
        </View>
      ) : null}

      <Pressable
        style={({ pressed }) => [
          styles.profilePrimaryButton,
          pressed && styles.primaryButtonPressed,
        ]}
        onPress={() => onSelect(candidate)}
        accessibilityRole="button"
        accessibilityLabel={`Select ${candidate.name}`}
      >
        <Ionicons
          name="checkmark-circle-outline"
          size={25}
          color="#FFFFFF"
        />

        <Text style={styles.profilePrimaryText}>
          {t('candidates.select')} {candidate.name.split(' ')[0]}
        </Text>
      </Pressable>

      <Pressable
        style={styles.compareButton}
        onPress={onCompare}
        accessibilityRole="button"
      >
        <Ionicons
          name="git-compare-outline"
          size={21}
          color={colors.primary}
        />

        <Text style={styles.compareButtonText}>
          {t('candidates.compareCandidates')}
        </Text>
      </Pressable>

      <StatusMessage
        tone="info"
        message={t('candidates.reviewBeforeCast')}
      />
    </ScrollView>
  );
}

function CandidateComparison({
  election,
  candidates,
  onClose,
  onSelect,
  onViewProfile,
}) {
  const styles = useCandidateStyles();
  const { t } = useSecureVoteI18n();

  return (
    <ScrollView
      contentContainerStyle={styles.compareContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.compareTopRow}>
        <View style={styles.compareHeadingCopy}>
          <Text style={styles.profileTitle}>
            {t('candidates.compareCandidates')}
          </Text>

          <Text style={styles.compareIntro}>
            {t('candidates.compareIntro')}
          </Text>
        </View>

        <Pressable
          style={styles.compareCloseButton}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close candidate comparison"
        >
          <Ionicons
            name="close"
            size={20}
            color={colors.text}
          />
        </Pressable>
      </View>

      <ElectionContext election={election} />

      <View style={styles.comparePrivacyNote}>
        <Ionicons
          name="git-compare-outline"
          size={19}
          color={colors.primary}
        />

        <Text style={styles.comparePrivacyText}>
          {t('candidates.compareNeutral')}
        </Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator
        contentContainerStyle={styles.compareCardsRow}
      >
        {candidates.map((candidate) => {
          const profile = getCandidateProfile(candidate);

          return (
            <View
              key={candidate.id}
              style={styles.compareCard}
            >
              <View style={styles.compareCandidateTop}>
                <CandidatePortrait
                  candidate={candidate}
                  size={80}
                />

                <Text style={styles.compareCandidateName}>
                  {candidate.name}
                </Text>

                <Text style={styles.compareCandidateParty}>
                  {candidate.party}
                </Text>
              </View>

              <View style={styles.compareDivider} />

              <Text style={styles.compareSectionLabel}>
                {t('candidates.candidateInformation')}
              </Text>

              <Text style={styles.compareBodyText}>
                {profile.summary}
              </Text>

              <Text style={styles.compareSectionLabel}>
                {t('candidates.background')}
              </Text>

              <Text style={styles.compareBodyText}>
                {profile.background}
              </Text>

              <Text style={styles.compareSectionLabel}>
                {t('candidates.informationAreas')}
              </Text>

              {profile.focusAreas?.map((item) => (
                <View
                  key={`${candidate.id}-${item.title}`}
                  style={styles.compareFocusItem}
                >
                  <View style={styles.compareFocusIcon}>
                    <Ionicons
                      name={item.icon}
                      size={18}
                      color={colors.primary}
                    />
                  </View>

                  <View style={styles.compareFocusCopy}>
                    <Text style={styles.compareFocusTitle}>
                      {item.title}
                    </Text>

                    <Text style={styles.compareFocusDetail}>
                      {item.detail}
                    </Text>
                  </View>
                </View>
              ))}

              <View style={styles.compareCardActions}>
                <Pressable
                  style={styles.compareProfileButton}
                  onPress={() => onViewProfile(candidate)}
                >
                  <Text style={styles.compareProfileButtonText}>
                    {t('candidates.viewProfile')}
                  </Text>
                </Pressable>

                <Pressable
                  style={styles.compareSelectButton}
                  onPress={() => onSelect(candidate)}
                >
                  <Ionicons
                    name="checkmark-circle-outline"
                    size={19}
                    color="#FFFFFF"
                  />

                  <Text style={styles.compareSelectButtonText}>
                    {t('candidates.select')}
                  </Text>
                </Pressable>
              </View>
            </View>
          );
        })}
      </ScrollView>

      <StatusMessage
        tone="info"
        message={t('candidates.comparePrivacy')}
      />
    </ScrollView>
  );
}

export default function CandidatesScreen({
  navigation,
  route,
}) {
  const styles = useCandidateStyles();
  const { t } = useSecureVoteI18n();

  const {
    voiceGuidance,
    speakText,
    stopVoice,
    clearVoice,
  } = useAccessibility();
  useEffect(() => navigation.addListener('blur', clearVoice), [navigation, clearVoice]);


  const election = route.params?.election;
  const {
    active,
    electionId,
    status: secureSessionStatus,
    message: secureSessionMessage,
    canProceed,
    startSession,
    stopSession,
  } = useSecureVotingSession();
  const [candidates, setCandidates] = useState([]);
  const [selectedCandidateId, setSelectedCandidateId] =
    useState(null);
  const [profileCandidateId, setProfileCandidateId] =
    useState(null);

  const [comparisonOpen, setComparisonOpen] =
    useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [startingSecureSession, setStartingSecureSession] =
    useState(false);
  const [secureSessionError, setSecureSessionError] =
    useState('');

  const activeForElection = Boolean(
    active && Number(electionId) === Number(election?.id)
  );

  const profileCandidate = useMemo(
    () =>
      candidates.find(
        (candidate) => candidate.id === profileCandidateId
      ) || null,
    [candidates, profileCandidateId]
  );

  useEffect(() => {
    let screenActive = true;

    async function loadCandidates() {
      if (!election?.id) {
        setError('Election information is missing.');
        setLoading(false);
        return;
      }

      try {
        const token = await AsyncStorage.getItem('token');

        if (!token) {
          navigation.reset({
            index: 0,
            routes: [{ name: 'Login' }],
          });
          return;
        }

        const response = await fetch(
          `${API}/api/elections/${election.id}/candidates`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        const body = await response.json();

        if (response.status === 401) {
          await AsyncStorage.multiRemove(['token', 'voter']);

          navigation.reset({
            index: 0,
            routes: [{ name: 'Login' }],
          });
          return;
        }

        if (!response.ok) {
          throw new Error(
            body.error || 'Unable to load candidates.'
          );
        }

        if (screenActive) {
          setCandidates(
            Array.isArray(body.candidates)
              ? body.candidates
              : []
          );
        }
      } catch (requestError) {
        if (screenActive) {
          setError(
            requestError.message ||
              'Unable to load candidates.'
          );
        }
      } finally {
        if (screenActive) {
          setLoading(false);
        }
      }
    }

    loadCandidates();

    return () => {
      screenActive = false;
    };
  }, [election?.id, navigation]);

  function buildCandidateSpeech(
    candidate,
    includeDetails = true
  ) {
    if (!candidate) {
      return '';
    }

    const profile =
      getCandidateProfile(candidate);

    const parts = [];

    // Always use the same neutral field order.
    parts.push(
      candidate.name || ''
    );

    if (candidate.party) {
      parts.push(
        candidate.party
      );
    }

    if (includeDetails) {
      if (profile.summary) {
        parts.push(
          t(
            'candidates.candidateInformation'
          )
        );

        parts.push(
          profile.summary
        );
      }

      if (profile.background) {
        parts.push(
          t('candidates.background')
        );

        parts.push(
          profile.background
        );
      }

      if (
        Array.isArray(
          profile.focusAreas
        ) &&
        profile.focusAreas.length
      ) {
        parts.push(
          t(
            'candidates.informationAreas'
          )
        );

        profile.focusAreas.forEach(
          (item) => {
            if (item?.title) {
              parts.push(
                item.title
              );
            }

            if (item?.detail) {
              parts.push(
                item.detail
              );
            }
          }
        );
      }
    }

    return parts
      .filter(Boolean)
      .join('. ');
  }

  function buildCandidatesPageSpeech() {
    const parts = [];

    if (election?.title) {
      parts.push(
        election.title
      );
    }

    if (election?.constituency) {
      parts.push(
        election.constituency
      );
    }

    const profileCandidate =
      candidates.find(
        (candidate) =>
          candidate.id ===
          profileCandidateId
      );

    if (comparisonOpen) {
      parts.push(
        t(
          'candidates.compareCandidates'
        )
      );

      parts.push(
        t(
          'candidates.compareNeutral'
        )
      );

      candidates.forEach(
        (candidate) => {
          parts.push(
            buildCandidateSpeech(
              candidate,
              true
            )
          );
        }
      );
    } else if (profileCandidate) {
      parts.push(
        t(
          'candidates.profileTitle'
        )
      );

      parts.push(
        buildCandidateSpeech(
          profileCandidate,
          true
        )
      );

      parts.push(
        t(
          'candidates.reviewBeforeCast'
        )
      );
    } else {
      parts.push(
        t(
          'candidates.chooseTitle'
        )
      );

      candidates.forEach(
        (candidate) => {
          parts.push(
            buildCandidateSpeech(
              candidate,
              false
            )
          );
        }
      );
    }

    return parts
      .filter(Boolean)
      .join('. ');
  }

  function reviewSelection() {
    if (!canProceed || !activeForElection) {
      setSecureSessionError(
        'The secure camera session must be active before reviewing your selection.'
      );
      return;
    }

    const selectedCandidate = candidates.find(
      (candidate) => candidate.id === selectedCandidateId
    );

    if (!selectedCandidate) {
      return;
    }

    navigation.navigate('ReviewVote', {
      election,
      candidate: selectedCandidate,
    });
  }

  async function beginSecureVoting() {
    if (startingSecureSession) return;
    setStartingSecureSession(true);
    setSecureSessionError('');

    try {
      await startSession(election);
    } catch (sessionError) {
      setSecureSessionError(
        sessionError?.message ||
          'Unable to start the secure voting session.'
      );
    } finally {
      setStartingSecureSession(false);
    }
  }

  function leaveVotingJourney() {
    stopSession('cancelled');
    navigation.goBack();
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator
          size="large"
          color={colors.primary}
        />

        <Text style={styles.loadingText}>
          {t('candidates.loadingCandidates')}
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.page}>
        <Header
          navigation={navigation}
          onBack={
            comparisonOpen
              ? () => setComparisonOpen(false)
              : profileCandidate
                ? () => setProfileCandidateId(null)
                : leaveVotingJourney
          }
        />

        {voiceGuidance ? (
          <View
            style={
              styles.candidateVoiceBar
            }
          >
            <Pressable
              style={({ pressed }) => [
                styles.candidateVoiceButton,
                pressed &&
                  styles.voiceButtonPressed,
              ]}
              onPress={() =>
                speakText(
                  buildCandidatesPageSpeech()
                )
              }
              accessibilityRole="button"
              accessibilityLabel={t(
                'dashboard.readPage'
              )}
            >
              <Ionicons
                name="volume-high-outline"
                size={18}
                color={colors.primary}
              />

              <Text
                style={
                  styles.candidateVoiceText
                }
              >
                {t(
                  'dashboard.readPage'
                )}
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.candidateVoiceButton,
                styles.candidateVoiceStopButton,
                pressed &&
                  styles.voiceButtonPressed,
              ]}
              onPress={stopVoice}
              accessibilityRole="button"
              accessibilityLabel={t(
                'dashboard.stopVoice'
              )}
            >
              <Ionicons
                name="stop-circle-outline"
                size={18}
                color={colors.red}
              />

              <Text
                style={
                  styles.candidateVoiceStopText
                }
              >
                {t(
                  'dashboard.stopVoice'
                )}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {secureSessionError ? (
          <StatusMessage
            tone="error"
            message={secureSessionError}
          />
        ) : null}

        {error ? (
          <View style={styles.centeredState}>
            <StatusMessage message={error} />

            <Pressable
              style={styles.returnButton}
              onPress={() => navigation.goBack()}
              accessibilityRole="button"
            >
              <Text style={styles.returnButtonText}>
                {t('candidates.returnDashboard')}
              </Text>
            </Pressable>
          </View>
        ) : !activeForElection || !canProceed ? (
          <SecureSessionGate
            election={election}
            activeForElection={activeForElection}
            status={secureSessionStatus}
            message={secureSessionMessage}
            starting={startingSecureSession}
            onStart={beginSecureVoting}
            onCancel={() => stopSession('cancelled')}
          />
        ) : comparisonOpen ? (
          <CandidateComparison
            election={election}
            candidates={candidates}
            onClose={() => setComparisonOpen(false)}
            onSelect={(candidate) => {
              setSelectedCandidateId(candidate.id);
              setComparisonOpen(false);
              setProfileCandidateId(null);
            }}
            onViewProfile={(candidate) => {
              setComparisonOpen(false);
              setProfileCandidateId(candidate.id);
            }}
          />
        ) : profileCandidate ? (
          <CandidateProfile
            election={election}
            candidates={candidates}
            candidate={profileCandidate}
            onChangeCandidate={(candidate) =>
              setProfileCandidateId(candidate.id)
            }
            onSelect={(candidate) => {
              setSelectedCandidateId(candidate.id);
              setProfileCandidateId(null);
            }}
            onCompare={() => setComparisonOpen(true)}
          />
        ) : (
          <CandidateList
            election={election}
            candidates={candidates}
            selectedCandidateId={selectedCandidateId}
            onSelect={setSelectedCandidateId}
            onViewProfile={(candidate) =>
              setProfileCandidateId(candidate.id)
            }
            onReview={reviewSelection}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const baseStyles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },

  page: {
    flex: 1,
    width: '100%',
    maxWidth: 620,
    alignSelf: 'center',
    paddingHorizontal: 16,
  },

  sessionGateWrap: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 22,
    paddingVertical: 26,
    marginTop: 28,
  },

  sessionGateIcon: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paleBlue,
  },

  sessionGateTitle: {
    color: colors.text,
    fontSize: 21,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 14,
  },

  sessionGateText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 8,
  },

  sessionAssurance: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.paleGreen,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 16,
  },

  sessionAssuranceText: {
    flex: 1,
    color: colors.green,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600',
    marginLeft: 8,
  },

  sessionStartButton: {
    width: '100%',
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 11,
    marginTop: 18,
  },

  sessionStartButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    marginLeft: 8,
  },

  sessionWaitingRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paleBlue,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginTop: 16,
  },

  sessionWaitingText: {
    flex: 1,
    color: colors.text,
    fontSize: 12,
    lineHeight: 17,
    marginLeft: 9,
  },

  sessionCancelButton: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    marginTop: 10,
  },

  sessionCancelButtonText: {
    color: colors.red,
    fontSize: 12,
    fontWeight: '700',
  },

  header: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },

  backButton: {
    width: 34,
    height: 38,
    justifyContent: 'center',
    marginRight: 3,
  },

  brandShield: {
    width: 27,
    height: 31,
    borderRadius: 8,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 7,
  },

  brandName: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },

  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
  },

  languageButton: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 8,
    marginRight: 7,
  },

  languageText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '600',
    marginHorizontal: 5,
  },

  accessibilityButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },

  scrollContent: {
    paddingTop: 4,
    paddingBottom: 16,
  },

  title: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginTop: 2,
    marginBottom: 12,
  },

  electionContext: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },

  electionIcon: {
    width: 41,
    height: 41,
    borderRadius: 11,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },

  electionCopy: {
    flex: 1,
  },

  electionTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },

  electionMeta: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 3,
  },

  instructionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
  },

  instructionText: {
    color: colors.muted,
    fontSize: 12,
    marginLeft: 7,
  },

  candidateRow: {
    minHeight: 140,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: 14,
  },

  radioButton: {
    width: 34,
    minHeight: 48,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },

  radioOuter: {
    width: 21,
    height: 21,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#B8C6D8',
    alignItems: 'center',
    justifyContent: 'center',
  },

  radioOuterSelected: {
    borderColor: colors.primary,
    borderWidth: 2,
  },

  radioInner: {
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: colors.primary,
  },

  portraitFallback: {
    backgroundColor: '#E7F0FF',
    borderWidth: 1,
    borderColor: '#C9DCF8',
    alignItems: 'center',
    justifyContent: 'center',
  },

  portraitInitials: {
    color: colors.primary,
    fontWeight: '800',
    letterSpacing: 0.5,
  },

  candidateCopy: {
    flex: 1,
    minWidth: 0,
    marginLeft: 12,
    paddingRight: 8,
  },

  candidateName: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },

  candidateParty: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 3,
  },

  candidateSummary: {
    color: '#4F647A',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 7,
  },

  profileLink: {
    minHeight: 30,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginTop: 4,
  },

  profileLinkText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },

  symbolBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },

  statusMessage: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 10,
    marginTop: 16,
  },

  errorMessage: {
    backgroundColor: colors.paleRed,
    borderWidth: 1,
    borderColor: '#FFD1CC',
  },

  infoMessage: {
    backgroundColor: colors.paleBlue,
    borderWidth: 1,
    borderColor: '#D7E6FF',
  },

  statusMessageText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
    marginLeft: 7,
  },

  footer: {
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: colors.background,
  },

  primaryButton: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 18,
  },

  primaryButtonPressed: {
    backgroundColor: colors.primaryDark,
  },

  primaryButtonDisabled: {
    opacity: 0.48,
  },

  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    marginRight: 8,
  },

  compareContent: {
    paddingTop: 2,
    paddingBottom: 30,
  },

  compareTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 10,
  },

  compareHeadingCopy: {
    flex: 1,
    paddingRight: 12,
  },

  compareIntro: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },

  compareCloseButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },

  comparePrivacyNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.paleBlue,
    borderWidth: 1,
    borderColor: '#D7E6FF',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    marginTop: 14,
  },

  comparePrivacyText: {
    flex: 1,
    color: '#38536F',
    fontSize: 11,
    lineHeight: 16,
    marginLeft: 8,
  },

  compareCardsRow: {
    paddingTop: 16,
    paddingBottom: 10,
  },

  compareCard: {
    width: 285,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 16,
    marginRight: 12,
  },

  compareCandidateTop: {
    alignItems: 'center',
  },

  compareCandidateName: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 10,
  },

  compareCandidateParty: {
    color: colors.muted,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 3,
  },

  compareDivider: {
    height: 1,
    backgroundColor: '#E7EDF4',
    marginVertical: 14,
  },

  compareSectionLabel: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    marginTop: 12,
    marginBottom: 5,
  },

  compareBodyText: {
    color: '#4F647A',
    fontSize: 11,
    lineHeight: 17,
  },

  compareFocusItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 9,
  },

  compareFocusIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },

  compareFocusCopy: {
    flex: 1,
  },

  compareFocusTitle: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '800',
  },

  compareFocusDetail: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 2,
  },

  compareCardActions: {
    marginTop: 18,
  },

  compareProfileButton: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 9,
  },

  compareProfileButtonText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '800',
  },

  compareSelectButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 9,
    marginTop: 8,
  },

  compareSelectButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    marginLeft: 6,
  },
  candidateVoiceBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 8,
  },

  candidateVoiceButton: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor:
      colors.paleBlue,
  },

  candidateVoiceText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '800',
  },

  candidateVoiceStopButton: {
    borderColor: '#F4B9B5',
    backgroundColor:
      colors.paleRed,
  },

  candidateVoiceStopText: {
    color: colors.red,
    fontSize: 11,
    fontWeight: '800',
  },

  voiceButtonPressed: {
    opacity: 0.72,
  },

  loadingContainer: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },

  loadingText: {
    color: colors.muted,
    fontSize: 14,
    marginTop: 12,
  },

  centeredState: {
    flex: 1,
    justifyContent: 'center',
  },

  returnButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 10,
    marginTop: 14,
  },

  returnButtonText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '800',
  },

  profileContent: {
    paddingTop: 2,
    paddingBottom: 28,
  },

  profileTitle: {
    color: colors.text,
    fontSize: 24,
    fontWeight: '800',
    marginBottom: 9,
  },

  profileElectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 13,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },

  profileElectionCopy: {
    flex: 1,
    paddingRight: 8,
  },

  profileMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },

  profileMetaText: {
    color: colors.muted,
    fontSize: 11,
    marginLeft: 6,
  },

  countChip: {
    backgroundColor: colors.paleGreen,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },

  countChipText: {
    color: colors.green,
    fontSize: 10,
    fontWeight: '700',
  },

  candidateTabs: {
    paddingVertical: 13,
  },

  candidateTab: {
    minHeight: 40,
    minWidth: 104,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 9,
    paddingHorizontal: 12,
    marginRight: 8,
  },

  candidateTabActive: {
    borderColor: colors.primary,
    backgroundColor: colors.paleBlue,
  },

  candidateTabText: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '600',
    marginLeft: 6,
  },

  candidateTabTextActive: {
    color: colors.primary,
    fontWeight: '800',
  },

  profileHero: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: 330,
    marginBottom: 14,
  },

  profilePortrait: {
    width: '49%',
    minHeight: 330,
    borderRadius: 12,
    backgroundColor: '#EDF3F8',
  },

  profilePortraitFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E7F0FF',
    borderWidth: 1,
    borderColor: '#C9DCF8',
  },

  profilePortraitInitials: {
    color: colors.primary,
    fontSize: 54,
    fontWeight: '800',
    letterSpacing: 1,
  },

  profilePortraitPending: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 8,
  },
  profileHeroCopy: {
    flex: 1,
    paddingLeft: 14,
    paddingVertical: 4,
  },

  profileCandidateName: {
    color: colors.text,
    fontSize: 25,
    lineHeight: 29,
    fontWeight: '800',
  },

  profileCandidateParty: {
    color: colors.muted,
    fontSize: 15,
    marginTop: 5,
  },

  profileSymbol: {
    width: 57,
    height: 57,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    marginBottom: 12,
  },

  profileBackground: {
    color: '#38536F',
    fontSize: 12,
    lineHeight: 18,
  },

  focusCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    marginBottom: 14,
  },

  focusArea: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
  },

  focusIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 9,
  },

  focusCopy: {
    flex: 1,
  },

  focusTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '800',
  },

  focusDetail: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 2,
  },

  focusDivider: {
    height: 1,
    backgroundColor: '#EAF0F6',
  },

  profilePrimaryButton: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 10,
  },

  profilePrimaryText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    marginLeft: 8,
  },

  compareButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 10,
    marginTop: 9,
  },

  compareButtonText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '800',
    marginLeft: 7,
  },
});


