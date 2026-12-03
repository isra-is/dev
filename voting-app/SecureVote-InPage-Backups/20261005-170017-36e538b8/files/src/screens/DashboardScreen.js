// DashboardScreen.js - SecureVote Election Command Center

import React, {
  useEffect,
  useState,
} from 'react';

import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import AsyncStorage from
  '@react-native-async-storage/async-storage';

import { Ionicons } from
  '@expo/vector-icons';

import { API } from '../config/api';

import SecureVoteLanguageSelector from
  '../i18n/SecureVoteLanguageSelector';

import { useSecureVoteI18n } from
  '../i18n/SecureVoteI18n';

import {
  useAccessibility,
  useAccessibleHomeStyles,
} from '../accessibility/AccessibilitySettings';

const colors = {
  background: '#F5F8FD',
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

function maskPhoneNumber(phoneNumber) {
  if (!phoneNumber) {
    return 'Not available';
  }

  if (phoneNumber.length <= 7) {
    return phoneNumber;
  }

  return (
    phoneNumber.slice(0, 3) +
    '\u2022\u2022\u2022\u2022' +
    phoneNumber.slice(-4)
  );
}

function maskEmail(email) {
  if (!email || !email.includes('@')) {
    return email || 'Not provided';
  }

  const [localPart, domain] =
    email.split('@');

  return (
    localPart.slice(0, 1) +
    '*****@' +
    domain
  );
}

function formatAsOfDate() {
  try {
    return new Intl.DateTimeFormat(
      'en-GB',
      {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }
    ).format(new Date());
  } catch {
    return 'today';
  }
}

function useDashboardStyles() {
  const styles = useAccessibleHomeStyles(baseStyles);
  const { highContrast } = useAccessibility();

  if (!highContrast) return styles;

  return {
    ...styles,

    brandShield: {
      ...styles.brandShield,
      backgroundColor: '#111111',
    },

    candidateButton: {
      ...styles.candidateButton,
      backgroundColor: '#111111',
      borderColor: '#111111',
    },

    candidateButtonText: {
      ...styles.candidateButtonText,
      color: '#FFFFFF',
    },

    detailsButtonText: {
      ...styles.detailsButtonText,
      color: '#111111',
    },

    logoutButton: {
      ...styles.logoutButton,
      borderColor: '#111111',
    },

    logoutButtonText: {
      ...styles.logoutButtonText,
      color: '#111111',
    },
  };
}

function DashboardHeader({ onExit }) {
  const styles = useDashboardStyles();
  const { openAccessibility } = useAccessibility();

  return (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        <Pressable
          style={({ pressed }) => [
            styles.headerIconButton,
            pressed && styles.controlPressed,
          ]}
          onPress={onExit}
          accessibilityRole="button"
          accessibilityLabel="Log out and return to login"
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
            size={19}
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
          style={({ pressed }) => [
            styles.accessibilityButton,
            pressed && styles.controlPressed,
          ]}
          onPress={openAccessibility}
          accessibilityRole="button"
          accessibilityLabel="Accessibility options"
        >
          <Ionicons
            name="accessibility-outline"
            size={22}
            color={colors.text}
          />
        </Pressable>
      </View>
    </View>
  );
}

function JourneyStep({
  number,
  title,
  detail,
  state,
  compact,
}) {
  const styles = useDashboardStyles();
  const complete =
    state === 'complete';

  const active =
    state === 'active';

  return (
    <View
      style={[
        styles.journeyStep,
        compact &&
          styles.journeyStepCompact,
      ]}
    >
      <View
        style={[
          styles.stepCircle,
          complete &&
            styles.stepCircleComplete,
          active &&
            styles.stepCircleActive,
        ]}
      >
        {complete ? (
          <Ionicons
            name="checkmark"
            size={18}
            color={colors.green}
          />
        ) : (
          <Text
            style={[
              styles.stepNumber,
              active &&
                styles.stepNumberActive,
            ]}
          >
            {number}
          </Text>
        )}
      </View>

      <View style={styles.stepCopy}>
        <Text
          style={[
            styles.stepTitle,
            active &&
              styles.stepTitleActive,
          ]}
        >
          {title}
        </Text>

        <Text style={styles.stepDetail}>
          {detail}
        </Text>
      </View>
    </View>
  );
}

function VotingJourney({
  compact,
  hasVoted,
  verificationStatus,
}) {
  const styles = useDashboardStyles();
  const { t } = useSecureVoteI18n();
  const verified =
    verificationStatus ===
    'VERIFIED';

  const rejected =
    verificationStatus ===
    'REJECTED';

  return (
    <View style={styles.journeySection}>
      <Text style={styles.microHeading}>
        {t('dashboard.votingJourney')}
      </Text>

      <View
        style={[
          styles.journeyRow,
          compact &&
            styles.journeyRowCompact,
        ]}
      >
        <JourneyStep
          number="1"
          title={
            verified
              ? t('dashboard.accountVerified')
              : rejected
                ? t('dashboard.verificationRejected')
                : t('dashboard.verificationPending')
          }
          detail={
            verified
              ? t('dashboard.accountReady')
              : rejected
                ? t('dashboard.votingAccessBlocked')
                : t('dashboard.adminReviewRequired')
          }
          state={
            verified
              ? 'complete'
              : 'active'
          }
          compact={compact}
        />

        <View
          style={[
            styles.journeyLine,
            compact &&
              styles.journeyLineCompact,
          ]}
        />

        <JourneyStep
          number="2"
          title={t('dashboard.chooseCandidate')}
          detail={
            hasVoted
              ? t('dashboard.candidateSelected')
              : t('dashboard.selectCandidate')
          }
          state={
            hasVoted
              ? 'complete'
              : verified
                ? 'active'
                : 'pending'
          }
          compact={compact}
        />

        <View
          style={[
            styles.journeyLine,
            compact &&
              styles.journeyLineCompact,
          ]}
        />

        <JourneyStep
          number="3"
          title={t('dashboard.reviewVote')}
          detail={
            hasVoted
              ? t('dashboard.yourVoteRecorded')
              : t('dashboard.reviewAndVote')
          }
          state={
            hasVoted
              ? 'complete'
              : 'pending'
          }
          compact={compact}
        />
      </View>
    </View>
  );
}

function VerificationBanner({
  status,
}) {
  const styles = useDashboardStyles();
  const { t } = useSecureVoteI18n();
  if (status === 'VERIFIED') {
    return null;
  }

  const rejected =
    status === 'REJECTED';

  return (
    <View
      style={[
        styles.verificationBanner,
        rejected &&
          styles.verificationBannerRejected,
      ]}
      accessibilityRole="alert"
    >
      <View
        style={[
          styles.verificationBannerIcon,
          rejected &&
            styles.verificationBannerIconRejected,
        ]}
      >
        <Ionicons
          name={
            rejected
              ? 'close-circle-outline'
              : 'time-outline'
          }
          size={22}
          color={
            rejected
              ? colors.red
              : '#B54708'
          }
        />
      </View>

      <View
        style={
          styles.verificationBannerCopy
        }
      >
        <Text
          style={
            styles.verificationBannerTitle
          }
        >
          {rejected
            ? t('dashboard.verificationRejectedTitle')
            : t('dashboard.verificationPendingTitle')}
        </Text>

        <Text
          style={
            styles.verificationBannerText
          }
        >
          {rejected
            ? t('dashboard.verificationRejectedDetail')
            : t('dashboard.verificationPendingDetail')}
        </Text>
      </View>
    </View>
  );
}

function ElectionCard({
  election,
  navigation,
  compact,
  verificationStatus,
}) {
  const styles = useDashboardStyles();
  const { t } = useSecureVoteI18n();
  const hasVoted =
    Boolean(election.has_voted);

  const verified =
    verificationStatus ===
    'VERIFIED';

  const votingBlocked =
    !verified && !hasVoted;

  return (
    <View style={styles.electionCard}>
      <View
        style={[
          styles.electionMain,
          compact &&
            styles.electionMainCompact,
        ]}
      >
        <View
          style={[
            styles.electionArtworkWrap,
            compact &&
              styles.electionArtworkWrapCompact,
          ]}
        >
          <Image
            source={require(
              '../../assets/secure-vote-hero.png'
            )}
            style={
              styles.electionArtwork
            }
            resizeMode="contain"
            accessibilityLabel="Secure ballot box illustration"
          />
        </View>

        <View
          style={[
            styles.electionCopy,
            compact &&
              styles.electionCopyCompact,
          ]}
        >
          <View
            style={[
              styles.statusChip,
              votingBlocked &&
                styles.statusChipBlocked,
            ]}
          >
            <Text
              style={[
                styles.statusText,
                votingBlocked &&
                  styles.statusTextBlocked,
              ]}
            >
              {hasVoted
                ? t('dashboard.voteRecorded')
                : votingBlocked
                  ? t('dashboard.verificationRequired')
                  : t('dashboard.active')}
            </Text>
          </View>

          <Text
            style={
              styles.electionTitle
            }
          >
            {election.title}
          </Text>

          <Text
            style={
              styles.electionMeta
            }
          >
            {election.constituency ||
              'Your constituency'}
          </Text>

          <View
            style={styles.pollMessage}
          >
            <Ionicons
              name={
                hasVoted
                  ? 'checkmark-circle-outline'
                  : votingBlocked
                    ? 'lock-closed-outline'
                    : 'time-outline'
              }
              size={19}
              color={
                hasVoted
                  ? '#16834B'
                  : votingBlocked
                    ? '#B54708'
                    : colors.primary
              }
            />

            <View style={styles.pollCopy}>
              <Text
                style={styles.pollTitle}
              >
                {hasVoted
                  ? t('dashboard.voteSecurelyRecorded')
                  : votingBlocked
                    ? t('dashboard.votingLockedUntilVerified')
                    : t('dashboard.pollsOpen')}
              </Text>

              <Text
                style={
                  styles.pollDetail
                }
              >
                {hasVoted
                  ? t('dashboard.duplicateVotingBlocked')
                  : votingBlocked
                    ? t('dashboard.adminMustCompleteReview')
                    : t('dashboard.checkAnnouncements')}
              </Text>
            </View>
          </View>

          <View
            style={
              styles.electionDivider
            }
          />

          <Pressable
            style={({ pressed }) => [
              styles.candidateButton,

              hasVoted && {
                backgroundColor:
                  '#16834B',
              },

              votingBlocked &&
                styles.candidateButtonBlocked,

              pressed &&
                !hasVoted &&
                !votingBlocked &&
                styles.candidateButtonPressed,
            ]}
            onPress={() =>
              navigation.navigate(
                'Candidates',
                {
                  election,
                }
              )
            }
            disabled={
              hasVoted ||
              votingBlocked
            }
            accessibilityRole="button"
            accessibilityState={{
              disabled:
                hasVoted ||
                votingBlocked,
            }}
            accessibilityLabel={
              hasVoted
                ? `${t('dashboard.voteRecordedFor')} ${election.title}`
                : votingBlocked
                  ? t('dashboard.verificationRequiredBeforeCandidates')
                  : `${t('dashboard.viewCandidatesFor')} ${election.title}`
            }
          >
            <Ionicons
              name={
                hasVoted
                  ? 'checkmark-circle-outline'
                  : votingBlocked
                    ? 'lock-closed-outline'
                    : 'person-circle-outline'
              }
              size={24}
              color="#FFFFFF"
            />

            <Text
              style={
                styles.candidateButtonText
              }
            >
              {hasVoted
                ? t('dashboard.voteRecorded')
                : votingBlocked
                  ? t('dashboard.verificationRequired')
                  : t('dashboard.chooseCandidate')}
            </Text>
          </Pressable>
        </View>
      </View>

      <VotingJourney
        compact={compact}
        hasVoted={hasVoted}
        verificationStatus={
          verificationStatus
        }
      />
    </View>
  );
}

function LockedResults({
  compact,
  election,
  navigation,
}) {
  const styles = useDashboardStyles();
  const { t } = useSecureVoteI18n();
  const published =
    election?.status ===
    'CLOSED';

  return (
    <View
      style={[
        styles.resultsCard,
        compact &&
          styles.resultsCardCompact,
      ]}
    >
      <View
        style={
          styles.resultsHeading
        }
      >
        <View
          style={styles.resultsIcon}
        >
          <Ionicons
            name={
              published
                ? 'trophy-outline'
                : 'lock-closed'
            }
            size={21}
            color={colors.primary}
          />
        </View>

        <View>
          <Text
            style={
              styles.resultsTitle
            }
          >
            {t('dashboard.officialResults')}
          </Text>

          <Text
            style={
              styles.resultsSubtitle
            }
          >
            {published
              ? t('dashboard.publishedAfterBallotVerification')
              : t('dashboard.resultsAvailable')}
          </Text>
        </View>
      </View>

      <View
        style={[
          styles.resultsDivider,
          compact &&
            styles.resultsDividerCompact,
        ]}
      />

      <Text
        style={styles.resultsCopy}
      >
        {published
          ? t('dashboard.resultsPublishedText')
          : t('dashboard.resultsPendingText')}
      </Text>

      {published ? (
        <Pressable
          style={[
            styles.lockedChip,
            {
              backgroundColor:
                colors.primary,
            },
          ]}
          onPress={() =>
            navigation.navigate(
              'Results',
              {
                election,
              }
            )
          }
          accessibilityRole="button"
          accessibilityLabel={
            `View official results for ${election.title}`
          }
        >
          <Text
            style={[
              styles.lockedChipText,
              {
                color: '#FFFFFF',
              },
            ]}
          >
            View results
          </Text>
        </Pressable>
      ) : (
        <View
          style={styles.lockedChip}
        >
          <Text
            style={
              styles.lockedChipText
            }
          >
            {t('dashboard.locked')}
          </Text>
        </View>
      )}
    </View>
  );
}

function ProfileItem({
  icon,
  label,
  value,
  compact,
}) {
  const styles = useDashboardStyles();
  return (
    <View
      style={[
        styles.profileItem,
        compact &&
          styles.profileItemCompact,
      ]}
    >
      <View
        style={styles.profileIcon}
      >
        <Ionicons
          name={icon}
          size={19}
          color={colors.text}
        />
      </View>

      <View
        style={styles.profileCopy}
      >
        <Text
          style={
            styles.profileLabel
          }
        >
          {label}
        </Text>

        <Text
          style={
            styles.profileValue
          }
          numberOfLines={1}
        >
          {value}
        </Text>
      </View>
    </View>
  );
}

function FaceSecurityCard({
  navigation,
  verificationStatus,
}) {
  const styles = useDashboardStyles();
  const { t } = useSecureVoteI18n();
  const verified =
    verificationStatus ===
    'VERIFIED';

  return (
    <>
      <Text
        style={styles.microHeading}
      >
        {t('dashboard.faceSecurity')}
      </Text>

      <View
        style={
          styles.faceSecurityCard
        }
      >
        <View
          style={
            styles.faceSecurityIcon
          }
        >
          <Ionicons
            name="scan-outline"
            size={25}
            color={colors.primary}
          />
        </View>

        <View
          style={
            styles.faceSecurityCopy
          }
        >
          <Text
            style={
              styles.faceSecurityTitle
            }
          >
            {t('dashboard.faceEnrollmentTitle')}
          </Text>

          <Text
            style={
              styles.faceSecurityText
            }
          >
            {verified
              ? t('dashboard.faceSecurityDescription')
              : t('dashboard.faceEnrollmentPending')}
          </Text>
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.faceSecurityButton,

            !verified &&
              styles.faceSecurityButtonDisabled,

            pressed &&
              verified &&
              styles.controlPressed,
          ]}
          onPress={() =>
            navigation.navigate(
              'FaceEnrollment'
            )
          }
          disabled={!verified}
          accessibilityRole="button"
          accessibilityState={{
            disabled: !verified,
          }}
          accessibilityLabel={
            verified
              ? t('dashboard.openFaceEnrollment')
              : t('dashboard.faceEnrollmentRequiresVerified')
          }
        >
          <Ionicons
            name={
              verified
                ? 'chevron-forward'
                : 'lock-closed-outline'
            }
            size={20}
            color={
              verified
                ? colors.primary
                : '#8A9AAF'
            }
          />
        </Pressable>
      </View>
    </>
  );
}

/*
  IMPORTANT FIX:
  This complete VoterProfileCard function
  was missing in your broken file.
*/
function VoterProfileCard({
  voter,
  compact,
  onVoterUpdated,
}) {
  const styles = useDashboardStyles();
  const { t } = useSecureVoteI18n();

  const [detailsOpen, setDetailsOpen] =
    useState(false);

  const [editingEmail, setEditingEmail] =
    useState(false);

  const [emailDraft, setEmailDraft] =
    useState(voter.email || '');

  const [savingEmail, setSavingEmail] =
    useState(false);

  const [emailMessage, setEmailMessage] =
    useState('');

  const [emailError, setEmailError] =
    useState('');

  const [editingMobile, setEditingMobile] =
    useState(false);

  const [mobileDraft, setMobileDraft] =
    useState(voter.phone_e164 || '');

  const [mobilePassword, setMobilePassword] =
    useState('');

  const [mobileOtp, setMobileOtp] =
    useState('');

  const [mobileChallengeId, setMobileChallengeId] =
    useState('');

  const [mobileMaskedTarget, setMobileMaskedTarget] =
    useState('');

  const [mobileBusy, setMobileBusy] =
    useState(false);

  const [mobileMessage, setMobileMessage] =
    useState('');

  const [mobileError, setMobileError] =
    useState('');

  async function saveEmail() {
    const cleaned =
      emailDraft.trim().toLowerCase();

    setSavingEmail(true);
    setEmailError('');
    setEmailMessage('');

    try {
      const token =
        await AsyncStorage.getItem('token');

      if (!token) {
        throw new Error(
          'Your session has expired. Please sign in again.'
        );
      }

      const response = await fetch(
        `${API}/api/me/contact`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type':
              'application/json',
            Authorization:
              `Bearer ${token}`,
          },
          body: JSON.stringify({
            email:
              cleaned === ''
                ? null
                : cleaned,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error ||
            'Unable to update email.'
        );
      }

      if (data.voter) {
        await AsyncStorage.setItem(
          'voter',
          JSON.stringify(data.voter)
        );

        onVoterUpdated?.(data.voter);

        setEmailDraft(
          data.voter.email || ''
        );
      }

      setEditingEmail(false);
      setEmailMessage(
        cleaned
          ? t('dashboard.emailUpdated')
          : t('dashboard.emailRemoved')
      );
    } catch (error) {
      setEmailError(
        error.message ||
          'Unable to update email.'
      );
    } finally {
      setSavingEmail(false);
    }
  }

  async function requestMobileChange() {
    const newPhone =
      mobileDraft.trim();

    if (!newPhone) {
      setMobileError(
        'Enter the new mobile number.'
      );
      return;
    }

    if (!mobilePassword) {
      setMobileError(
        'Enter your current password.'
      );
      return;
    }

    setMobileBusy(true);
    setMobileError('');
    setMobileMessage('');

    try {
      const token =
        await AsyncStorage.getItem('token');

      if (!token) {
        throw new Error(
          'Your session has expired. Please sign in again.'
        );
      }

      const response = await fetch(
        `${API}/api/me/mobile-change/request`,
        {
          method: 'POST',
          headers: {
            'Content-Type':
              'application/json',
            Authorization:
              `Bearer ${token}`,
          },
          body: JSON.stringify({
            new_phone_e164:
              newPhone,
            current_password:
              mobilePassword,
          }),
        }
      );

      const data =
        await response.json();

      if (!response.ok) {
        throw new Error(
          data.error ||
            'Unable to send verification code.'
        );
      }

      setMobileChallengeId(
        data.challenge_id
      );

      setMobileMaskedTarget(
        data.masked_phone ||
          maskPhoneNumber(newPhone)
      );

      setMobilePassword('');
      setMobileOtp('');

      setMobileMessage(
        t('dashboard.otpSent')
      );
    } catch (error) {
      setMobileError(
        error.message ||
          'Unable to send verification code.'
      );
    } finally {
      setMobileBusy(false);
    }
  }

  async function verifyMobileChange() {
    if (!/^\d{6}$/.test(
      mobileOtp.trim()
    )) {
      setMobileError(
        'Enter the 6-digit verification code.'
      );
      return;
    }

    setMobileBusy(true);
    setMobileError('');
    setMobileMessage('');

    try {
      const token =
        await AsyncStorage.getItem('token');

      if (!token) {
        throw new Error(
          'Your session has expired. Please sign in again.'
        );
      }

      const response = await fetch(
        `${API}/api/me/mobile-change/verify`,
        {
          method: 'POST',
          headers: {
            'Content-Type':
              'application/json',
            Authorization:
              `Bearer ${token}`,
          },
          body: JSON.stringify({
            challenge_id:
              mobileChallengeId,
            otp:
              mobileOtp.trim(),
          }),
        }
      );

      const data =
        await response.json();

      if (!response.ok) {
        throw new Error(
          data.error ||
            'Unable to verify the code.'
        );
      }

      if (!data.token || !data.voter) {
        throw new Error(
          'The mobile number changed, but the refreshed session was not returned.'
        );
      }

      await AsyncStorage.setItem(
        'token',
        data.token
      );

      await AsyncStorage.setItem(
        'voter',
        JSON.stringify(data.voter)
      );

      onVoterUpdated?.(
        data.voter
      );

      setMobileDraft(
        data.voter.phone_e164 || ''
      );

      setMobileChallengeId('');
      setMobileMaskedTarget('');
      setMobilePassword('');
      setMobileOtp('');
      setEditingMobile(false);

      setMobileMessage(
        t('dashboard.mobileUpdated')
      );
    } catch (error) {
      setMobileError(
        error.message ||
          'Unable to verify the code.'
      );
    } finally {
      setMobileBusy(false);
    }
  }

  function cancelMobileChange() {
    setEditingMobile(false);
    setMobileDraft(
      voter.phone_e164 || ''
    );
    setMobilePassword('');
    setMobileOtp('');
    setMobileChallengeId('');
    setMobileMaskedTarget('');
    setMobileError('');
    setMobileMessage('');
  }
  const lockedRows = [
    {
      label: t('dashboard.fullName'),
      value:
        voter.full_name ||
        'Not available',
    },
    {
      label: t('dashboard.voterId'),
      value:
        voter.voter_id ||
        'Not available',
    },
    {
      label: t('dashboard.dateOfBirth'),
      value:
        voter.date_of_birth ||
        'Not available',
    },

    {
      label: t('dashboard.state'),
      value:
        voter.state ||
        'Not available',
    },
    {
      label: t('dashboard.constituency'),
      value:
        voter.constituency ||
        'Not available',
    },
    {
      label: t('dashboard.verification'),
      value:
        voter.verification_status ||
        'PENDING',
    },
  ];

  return (
    <>
      <Text style={styles.microHeading}>
        {t('dashboard.voterProfile')}
      </Text>

      <View style={styles.profileCard}>
        <View
          style={[
            styles.profileGrid,
            compact &&
              styles.profileGridCompact,
          ]}
        >
          <ProfileItem
            icon="person-outline"
            label={t('dashboard.email')}
            value={maskEmail(voter.email)}
            compact={compact}
          />

          <ProfileItem
            icon="call-outline"
            label={t('dashboard.mobile')}
            value={maskPhoneNumber(
              voter.phone_e164
            )}
            compact={compact}
          />

          <ProfileItem
            icon="location-outline"
            label={t('dashboard.state')}
            value={
              voter.state ||
              'Not available'
            }
            compact={compact}
          />

          <ProfileItem
            icon="business-outline"
            label={t('dashboard.constituency')}
            value={
              voter.constituency ||
              'Not available'
            }
            compact={compact}
          />
        </View>

        <View style={styles.profileDivider} />

        <Pressable
          style={({ pressed }) => [
            styles.detailsButton,
            pressed &&
              styles.controlPressed,
          ]}
          onPress={() => {
            setEmailDraft(
              voter.email || ''
            );
            setEmailMessage('');
            setEmailError('');
            setEditingEmail(false);
            setDetailsOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="View all voter details"
        >
          <Text
            style={
              styles.detailsButtonText
            }
          >
            {t('dashboard.viewAllDetails')}
          </Text>

          <Ionicons
            name="chevron-forward"
            size={15}
            color={colors.primary}
          />
        </Pressable>
      </View>

      <Modal
        visible={detailsOpen}
        transparent
        animationType="fade"
        onRequestClose={() =>
          setDetailsOpen(false)
        }
      >
        <View
          style={
            styles.detailsModalOverlay
          }
        >
          <View
            style={
              styles.detailsModalCard
            }
          >
            <View
              style={
                styles.detailsModalHeader
              }
            >
              <View
                style={
                  styles.detailsModalHeading
                }
              >
                <View
                  style={
                    styles.detailsModalIcon
                  }
                >
                  <Ionicons
                    name="person-circle-outline"
                    size={26}
                    color={colors.primary}
                  />
                </View>

                <View style={{ flex: 1 }}>
                  <Text
                    style={
                      styles.detailsModalTitle
                    }
                  >
                    {t('dashboard.profileTitle')}
                  </Text>

                  <Text
                    style={
                      styles.detailsModalSubtitle
                    }
                  >
                    {t(
                      'dashboard.profileSubtitle'
                    )}
                  </Text>
                </View>
              </View>

              <Pressable
                style={
                  styles.detailsModalCloseIcon
                }
                onPress={() =>
                  setDetailsOpen(false)
                }
                accessibilityRole="button"
                accessibilityLabel="Close voter profile"
              >
                <Ionicons
                  name="close"
                  size={21}
                  color={colors.text}
                />
              </Pressable>
            </View>

            <ScrollView
              style={
                styles.detailsModalBody
              }
              showsVerticalScrollIndicator={
                false
              }
              keyboardShouldPersistTaps="handled"
            >
              <View
                style={
                  styles.editableProfileRow
                }
              >
                <View style={{ flex: 1 }}>
                  <View
                    style={
                      styles.profileFieldHeading
                    }
                  >
                    <Text
                      style={
                        styles.detailsModalLabel
                      }
                    >
                      {t('dashboard.email')}
                    </Text>

                    <View
                      style={
                        styles.editableBadge
                      }
                    >
                      <Text
                        style={
                          styles.editableBadgeText
                        }
                      >
                        {t('dashboard.editable')}
                      </Text>
                    </View>
                  </View>

                  {editingEmail ? (
                    <>
                      <TextInput
                        value={emailDraft}
                        onChangeText={
                          setEmailDraft
                        }
                        placeholder={t('dashboard.emailPlaceholder')}
                        placeholderTextColor="#8A9AAF"
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoCorrect={false}
                        style={
                          styles.emailEditInput
                        }
                        accessibilityLabel="Email address"
                      />

                      <Text
                        style={
                          styles.emailEditHint
                        }
                      >
                        {t('dashboard.emailHint')}
                      </Text>

                      <View
                        style={
                          styles.emailEditActions
                        }
                      >
                        <Pressable
                          style={
                            styles.emailCancelButton
                          }
                          onPress={() => {
                            setEmailDraft(
                              voter.email || ''
                            );
                            setEditingEmail(
                              false
                            );
                            setEmailError('');
                          }}
                          disabled={
                            savingEmail
                          }
                        >
                          <Text
                            style={
                              styles.emailCancelText
                            }
                          >
                            {t('dashboard.cancel')}
                          </Text>
                        </Pressable>

                        <Pressable
                          style={[
                            styles.emailSaveButton,
                            savingEmail &&
                              styles.emailSaveButtonDisabled,
                          ]}
                          onPress={saveEmail}
                          disabled={
                            savingEmail
                          }
                        >
                          {savingEmail ? (
                            <ActivityIndicator
                              size="small"
                              color="#FFFFFF"
                            />
                          ) : (
                            <>
                              <Ionicons
                                name="checkmark"
                                size={17}
                                color="#FFFFFF"
                              />

                              <Text
                                style={
                                  styles.emailSaveText
                                }
                              >
                                {t('dashboard.saveEmail')}
                              </Text>
                            </>
                          )}
                        </Pressable>
                      </View>
                    </>
                  ) : (
                    <View
                      style={
                        styles.emailDisplayRow
                      }
                    >
                      <Text
                        style={
                          styles.detailsModalValue
                        }
                      >
                        {voter.email ||
                          t('dashboard.notProvided')}
                      </Text>

                      <Pressable
                        style={
                          styles.emailEditButton
                        }
                        onPress={() => {
                          setEmailDraft(
                            voter.email || ''
                          );
                          setEmailError('');
                          setEmailMessage('');
                          setEditingEmail(true);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel="Edit email"
                      >
                        <Ionicons
                          name="pencil-outline"
                          size={16}
                          color={colors.primary}
                        />

                        <Text
                          style={
                            styles.emailEditButtonText
                          }
                        >
                          {t('dashboard.edit')}
                        </Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              </View>

              {emailMessage ? (
                <View
                  style={
                    styles.profileSuccessMessage
                  }
                >
                  <Ionicons
                    name="checkmark-circle-outline"
                    size={17}
                    color={colors.green}
                  />

                  <Text
                    style={
                      styles.profileSuccessText
                    }
                  >
                    {emailMessage}
                  </Text>
                </View>
              ) : null}

              {emailError ? (
                <View
                  style={
                    styles.profileErrorMessage
                  }
                >
                  <Ionicons
                    name="alert-circle-outline"
                    size={17}
                    color={colors.red}
                  />

                  <Text
                    style={
                      styles.profileErrorText
                    }
                  >
                    {emailError}
                  </Text>
                </View>
              ) : null}

              {lockedRows.map((item) => (
                <View
                  key={item.label}
                  style={
                    styles.detailsModalRow
                  }
                >
                  <View
                    style={
                      styles.profileFieldHeading
                    }
                  >
                    <Text
                      style={
                        styles.detailsModalLabel
                      }
                    >
                      {item.label}
                    </Text>

                    <Ionicons
                      name="lock-closed-outline"
                      size={13}
                      color={colors.muted}
                    />
                  </View>

                  <Text
                    style={
                      styles.detailsModalValue
                    }
                  >
                    {item.value}
                  </Text>
                </View>
              ))}

              <View
                style={
                  styles.editableProfileRow
                }
              >
                <View
                  style={
                    styles.profileFieldHeading
                  }
                >
                  <Text
                    style={
                      styles.detailsModalLabel
                    }
                  >
                    {t('dashboard.mobile')}
                  </Text>

                  <View
                    style={
                      styles.editableBadge
                    }
                  >
                    <Text
                      style={
                        styles.editableBadgeText
                      }
                    >
                      {t('dashboard.otpRequired')}
                    </Text>
                  </View>
                </View>

                {!editingMobile ? (
                  <View
                    style={
                      styles.emailDisplayRow
                    }
                  >
                    <Text
                      style={
                        styles.detailsModalValue
                      }
                    >
                      {maskPhoneNumber(
                        voter.phone_e164
                      )}
                    </Text>

                    <Pressable
                      style={
                        styles.emailEditButton
                      }
                      onPress={() => {
                        setMobileDraft(
                          voter.phone_e164 || ''
                        );
                        setMobilePassword('');
                        setMobileOtp('');
                        setMobileChallengeId('');
                        setMobileMaskedTarget('');
                        setMobileError('');
                        setMobileMessage('');
                        setEditingMobile(true);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Change mobile number"
                    >
                      <Ionicons
                        name="phone-portrait-outline"
                        size={16}
                        color={colors.primary}
                      />

                      <Text
                        style={
                          styles.emailEditButtonText
                        }
                      >
                        {t('dashboard.change')}
                      </Text>
                    </Pressable>
                  </View>
                ) : !mobileChallengeId ? (
                  <>
                    <TextInput
                      value={mobileDraft}
                      onChangeText={
                        setMobileDraft
                      }
                      placeholder="+919876543210"
                      placeholderTextColor="#8A9AAF"
                      keyboardType="phone-pad"
                      autoCapitalize="none"
                      style={
                        styles.emailEditInput
                      }
                      accessibilityLabel="New mobile number"
                    />

                    <TextInput
                      value={mobilePassword}
                      onChangeText={
                        setMobilePassword
                      }
                      placeholder={t('dashboard.currentPassword')}
                      placeholderTextColor="#8A9AAF"
                      secureTextEntry
                      autoCapitalize="none"
                      style={
                        styles.emailEditInput
                      }
                      accessibilityLabel="Current password"
                    />

                    <Text
                      style={
                        styles.emailEditHint
                      }
                    >
                      {t('dashboard.mobileHint')}
                    </Text>

                    <View
                      style={
                        styles.emailEditActions
                      }
                    >
                      <Pressable
                        style={
                          styles.emailCancelButton
                        }
                        onPress={
                          cancelMobileChange
                        }
                        disabled={mobileBusy}
                      >
                        <Text
                          style={
                            styles.emailCancelText
                          }
                        >
                          Cancel
                        </Text>
                      </Pressable>

                      <Pressable
                        style={[
                          styles.emailSaveButton,
                          mobileBusy &&
                            styles.emailSaveButtonDisabled,
                        ]}
                        onPress={
                          requestMobileChange
                        }
                        disabled={mobileBusy}
                      >
                        {mobileBusy ? (
                          <ActivityIndicator
                            size="small"
                            color="#FFFFFF"
                          />
                        ) : (
                          <>
                            <Ionicons
                              name="send-outline"
                              size={16}
                              color="#FFFFFF"
                            />

                            <Text
                              style={
                                styles.emailSaveText
                              }
                            >
                              {t('dashboard.sendOtp')}
                            </Text>
                          </>
                        )}
                      </Pressable>
                    </View>
                  </>
                ) : (
                  <>
                    <View
                      style={
                        styles.mobileChangeNotice
                      }
                    >
                      <Ionicons
                        name="shield-checkmark-outline"
                        size={18}
                        color={colors.primary}
                      />

                      <Text
                        style={
                          styles.mobileChangeNoticeText
                        }
                      >
                        Code sent to{' '}
                        {mobileMaskedTarget}.
                        It expires in 5 minutes.
                      </Text>
                    </View>

                    <TextInput
                      value={mobileOtp}
                      onChangeText={(value) =>
                        setMobileOtp(
                          value
                            .replace(/\D/g, '')
                            .slice(0, 6)
                        )
                      }
                      placeholder={t('dashboard.otpPlaceholder')}
                      placeholderTextColor="#8A9AAF"
                      keyboardType="number-pad"
                      maxLength={6}
                      style={
                        styles.emailEditInput
                      }
                      accessibilityLabel="Mobile verification code"
                    />

                    <View
                      style={
                        styles.emailEditActions
                      }
                    >
                      <Pressable
                        style={
                          styles.emailCancelButton
                        }
                        onPress={
                          cancelMobileChange
                        }
                        disabled={mobileBusy}
                      >
                        <Text
                          style={
                            styles.emailCancelText
                          }
                        >
                          Cancel
                        </Text>
                      </Pressable>

                      <Pressable
                        style={[
                          styles.emailSaveButton,
                          mobileBusy &&
                            styles.emailSaveButtonDisabled,
                        ]}
                        onPress={
                          verifyMobileChange
                        }
                        disabled={mobileBusy}
                      >
                        {mobileBusy ? (
                          <ActivityIndicator
                            size="small"
                            color="#FFFFFF"
                          />
                        ) : (
                          <>
                            <Ionicons
                              name="checkmark-circle-outline"
                              size={17}
                              color="#FFFFFF"
                            />

                            <Text
                              style={
                                styles.emailSaveText
                              }
                            >
                              {t('dashboard.verifyOtp')}
                            </Text>
                          </>
                        )}
                      </Pressable>
                    </View>
                  </>
                )}

                {mobileMessage ? (
                  <View
                    style={
                      styles.profileSuccessMessage
                    }
                  >
                    <Ionicons
                      name="checkmark-circle-outline"
                      size={17}
                      color={colors.green}
                    />

                    <Text
                      style={
                        styles.profileSuccessText
                      }
                    >
                      {mobileMessage}
                    </Text>
                  </View>
                ) : null}

                {mobileError ? (
                  <View
                    style={
                      styles.profileErrorMessage
                    }
                  >
                    <Ionicons
                      name="alert-circle-outline"
                      size={17}
                      color={colors.red}
                    />

                    <Text
                      style={
                        styles.profileErrorText
                      }
                    >
                      {mobileError}
                    </Text>
                  </View>
                ) : null}
              </View>
            </ScrollView>

            <View
              style={
                styles.detailsModalFooter
              }
            >
              <Pressable
                style={
                  styles.detailsModalDoneButton
                }
                onPress={() =>
                  setDetailsOpen(false)
                }
                accessibilityRole="button"
              >
                <Text
                  style={
                    styles.detailsModalDoneText
                  }
                >
                  {t('dashboard.close')}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

export default function DashboardScreen({
  navigation,
}) {
  const styles = useDashboardStyles();
  const { t } = useSecureVoteI18n();

  const {
    voiceGuidance,
    speakText,
    stopVoice,
    clearVoice,
  } = useAccessibility();
  useEffect(() => navigation.addListener('blur', clearVoice), [navigation, clearVoice]);


  const { width } =
    useWindowDimensions();

  const compact =
    width < 600;

  const [
    voter,
    setVoter,
  ] = useState(null);

  const [
    elections,
    setElections,
  ] = useState([]);

  const [
    loading,
    setLoading,
  ] = useState(true);

  const [
    error,
    setError,
  ] = useState('');

  useEffect(() => {
    let screenActive = true;

    async function loadDashboard() {
      setLoading(true);
      setError('');

      const token =
        await AsyncStorage.getItem(
          'token'
        );

      if (!token) {
        navigation.reset({
          index: 0,
          routes: [
            {
              name: 'Login',
            },
          ],
        });

        return;
      }

      try {
        const profileResponse =
          await fetch(
            `${API}/api/me`,
            {
              headers: {
                Authorization:
                  `Bearer ${token}`,
              },
            }
          );

        const profileData =
          await profileResponse.json();

        if (
          profileResponse.status ===
          401
        ) {
          await AsyncStorage.multiRemove(
            [
              'token',
              'voter',
            ]
          );

          navigation.reset({
            index: 0,
            routes: [
              {
                name: 'Login',
              },
            ],
          });

          return;
        }

        if (!profileResponse.ok) {
          throw new Error(
            profileData.error ||
              'Unable to load voter profile.'
          );
        }

        if (screenActive) {
          setVoter(profileData);

          await AsyncStorage.setItem(
            'voter',
            JSON.stringify(
              profileData
            )
          );
        }

        const electionsResponse =
          await fetch(
            `${API}/api/me/elections`,
            {
              headers: {
                Authorization:
                  `Bearer ${token}`,
              },
            }
          );

        const electionsData =
          await electionsResponse.json();

        if (!electionsResponse.ok) {
          throw new Error(
            electionsData.error ||
              'Unable to load active elections.'
          );
        }

        if (screenActive) {
          setElections(
            Array.isArray(
              electionsData
            )
              ? electionsData
              : []
          );
        }
      } catch (requestError) {
        const cachedVoter =
          await AsyncStorage.getItem(
            'voter'
          );

        if (
          screenActive &&
          cachedVoter
        ) {
          try {
            setVoter(
              JSON.parse(
                cachedVoter
              )
            );
          } catch {
            setVoter(null);
          }
        }

        if (screenActive) {
          setError(
            requestError.message ||
              'Unable to load the dashboard.'
          );
        }
      } finally {
        if (screenActive) {
          setLoading(false);
        }
      }
    }

    loadDashboard();

    return () => {
      screenActive = false;
    };
  }, [navigation]);

  function buildDashboardSpeech() {
    const election =
      elections.find(
        (item) =>
          item?.status === 'ACTIVE'
      ) ||
      elections[0];

    const parts = [
      t('dashboard.welcome'),
      t('dashboard.commandCenter'),
    ];

    if (election) {
      if (election.title) {
        parts.push(
          election.title
        );
      }

      if (election.constituency) {
        parts.push(
          election.constituency
        );
      }

      if (election.has_voted) {
        parts.push(
          t(
            'dashboard.voteSecurelyRecorded'
          )
        );
      } else if (
        (voter?.verification_status ||
          'PENDING') !== 'VERIFIED'
      ) {
        parts.push(
          t(
            'dashboard.verificationRequired'
          )
        );
      } else {
        parts.push(
          t('dashboard.pollsOpen')
        );

        parts.push(
          t(
            'dashboard.chooseCandidate'
          )
        );
      }

      parts.push(
        t('dashboard.officialResults')
      );

      parts.push(
        t('dashboard.resultsAvailable')
      );
    } else {
      parts.push(
        t('dashboard.noActiveElections')
      );
    }

    parts.push(
      t('dashboard.faceSecurity')
    );

    parts.push(
      t(
        'dashboard.faceSecurityDescription'
      )
    );

    return parts
      .filter(Boolean)
      .join('. ');
  }

  async function onLogout() {
    await AsyncStorage.multiRemove(
      [
        'token',
        'voter',
      ]
    );

    navigation.reset({
      index: 0,
      routes: [
        {
          name: 'Login',
        },
      ],
    });
  }

  if (loading) {
    return (
      <SafeAreaView
        style={
          styles.loadingContainer
        }
      >
        <ActivityIndicator
          size="large"
          color={colors.primary}
        />

        <Text
          style={
            styles.loadingText
          }
        >
          Loading your voter
          dashboard...
        </Text>
      </SafeAreaView>
    );
  }

  if (!voter) {
    return (
      <SafeAreaView
        style={
          styles.loadingContainer
        }
      >
        <Text
          style={
            styles.errorTitle
          }
        >
          Dashboard unavailable
        </Text>

        <Text
          style={
            styles.errorMessage
          }
        >
          {error ||
            'Unable to load your voter profile.'}
        </Text>

        <Pressable
          style={
            styles.returnButton
          }
          onPress={onLogout}
          accessibilityRole="button"
        >
          <Text
            style={
              styles.returnButtonText
            }
          >
            Return to login
          </Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={styles.container}
    >
      <ScrollView
        contentContainerStyle={
          styles.content
        }
        showsVerticalScrollIndicator={
          false
        }
      >
        <DashboardHeader
          onExit={onLogout}
        />

        {voiceGuidance ? (
          <View
            style={
              styles.voiceActionBar
            }
          >
            <Pressable
              style={({ pressed }) => [
                styles.voiceActionButton,
                pressed &&
                  styles.controlPressed,
              ]}
              onPress={() =>
                speakText(
                  buildDashboardSpeech()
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
                  styles.voiceActionText
                }
              >
                {t('dashboard.readPage')}
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.voiceActionButton,
                styles.voiceStopButton,
                pressed &&
                  styles.controlPressed,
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
                  styles.voiceStopText
                }
              >
                {t(
                  'dashboard.stopVoice'
                )}
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View
          style={styles.welcomeRow}
        >
          <Text
            style={styles.title}
          >
            {t('dashboard.welcome')},{' '}
            {voter.full_name ||
              'Voter'}
          </Text>

          <Ionicons
            name="hand-left-outline"
            size={27}
            color="#F59A3A"
          />
        </View>

        <Text
          style={styles.subtitle}
        >
          {t('dashboard.commandCenter')}
        </Text>

        {error ? (
          <View
            style={
              styles.errorBanner
            }
            accessibilityRole="alert"
          >
            <Ionicons
              name="alert-circle-outline"
              size={19}
              color={colors.red}
            />

            <Text
              style={
                styles.errorBannerText
              }
            >
              {error}
            </Text>
          </View>
        ) : null}

        <VerificationBanner
          status={
            voter.verification_status ||
            'PENDING'
          }
        />

        {elections.length === 0 ? (
          <View
            style={
              styles.emptyCard
            }
          >
            <Ionicons
              name="calendar-outline"
              size={27}
              color={colors.primary}
            />

            <Text
              style={
                styles.emptyTitle
              }
            >
              {t('dashboard.noActiveElections')}
            </Text>

            <Text
              style={
                styles.emptyCopy
              }
            >
              There are no elections
              available for your
              constituency right now.
            </Text>
          </View>
        ) : (
          elections.map(
            (election) => (
              <ElectionCard
                key={
                  election.id
                }
                election={
                  election
                }
                navigation={
                  navigation
                }
                compact={
                  compact
                }
                verificationStatus={
                  voter.verification_status ||
                  'PENDING'
                }
              />
            )
          )
        )}

        <LockedResults
          compact={compact}
          election={
            elections.find(
              (election) =>
                election.status ===
                'CLOSED'
            ) ||
            elections[0]
          }
          navigation={navigation}
        />

        <FaceSecurityCard
          navigation={navigation}
          verificationStatus={
            voter.verification_status ||
            'PENDING'
          }
        />

        <VoterProfileCard
          voter={voter}
          compact={compact}
          onVoterUpdated={setVoter}
        />

        <Pressable
          style={({ pressed }) => [
            styles.logoutButton,
            pressed &&
              styles.logoutButtonPressed,
          ]}
          onPress={onLogout}
          accessibilityRole="button"
          accessibilityLabel={t('dashboard.logout')}
        >
          <Ionicons
            name="log-out-outline"
            size={20}
            color={colors.red}
          />

          <Text
            style={
              styles.logoutButtonText
            }
          >
            {t('dashboard.logout')}
          </Text>
        </Pressable>

        <Text
          style={
            styles.prototypeNote
          }
        >
          {t('dashboard.footerDisclaimer')}
        </Text>

        <Text
          style={styles.asOfDate}
        >
          {t('dashboard.asOf')} {formatAsOfDate()}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const baseStyles =
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor:
        colors.background,
    },

    content: {
      width: '100%',
      maxWidth: 760,
      alignSelf: 'center',
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 26,
    },

    loadingContainer: {
      flex: 1,
      backgroundColor:
        colors.background,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
    },

    loadingText: {
      color: colors.muted,
      fontSize: 14,
      marginTop: 12,
    },

    header: {
      minHeight: 54,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent:
        'space-between',
      marginBottom: 9,
    },

    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 1,
    },

    headerIconButton: {
      width: 34,
      height: 38,
      justifyContent: 'center',
    },

    brandShield: {
      width: 34,
      height: 39,
      borderRadius: 10,
      backgroundColor:
        colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 8,
    },

    brandName: {
      color: colors.text,
      fontSize: 19,
      fontWeight: '800',
    },

    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      marginLeft: 8,
    },

    languageButton: {
      minHeight: 38,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor:
        colors.surface,
      borderWidth: 1,
      borderColor:
        colors.border,
      borderRadius: 10,
      paddingHorizontal: 10,
      marginRight: 8,
    },

    languageText: {
      color: colors.text,
      fontSize: 12,
      fontWeight: '600',
      marginHorizontal: 6,
    },

    accessibilityButton: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor:
        colors.surface,
      borderWidth: 1,
      borderColor:
        colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },

    controlPressed: {
      backgroundColor:
        '#EAF2FF',
    },

    voiceActionBar: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 12,
    },

    voiceActionButton: {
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

    voiceActionText: {
      color: colors.primary,
      fontSize: 11,
      fontWeight: '800',
    },

    voiceStopButton: {
      borderColor: '#F4B9B5',
      backgroundColor:
        colors.paleRed,
    },

    voiceStopText: {
      color: colors.red,
      fontSize: 11,
      fontWeight: '800',
    },

    welcomeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
    },

    title: {
      color: colors.text,
      fontSize: 28,
      lineHeight: 34,
      fontWeight: '800',
      letterSpacing: -0.45,
      marginRight: 7,
    },

    subtitle: {
      color: colors.muted,
      fontSize: 13,
      lineHeight: 19,
      marginTop: 3,
      marginBottom: 16,
    },

    errorBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      backgroundColor:
        colors.paleRed,
      borderWidth: 1,
      borderColor:
        '#FFD1CC',
      borderRadius: 10,
      padding: 11,
      marginBottom: 14,
    },

    errorBannerText: {
      flex: 1,
      color: colors.red,
      fontSize: 12,
      lineHeight: 17,
      marginLeft: 7,
    },

    verificationBanner: {
      marginBottom: 14,
      padding: 13,
      borderWidth: 1,
      borderColor:
        '#F3C98B',
      borderRadius: 11,
      backgroundColor:
        '#FFF8E8',
      flexDirection: 'row',
      alignItems: 'center',
    },

    verificationBannerRejected: {
      borderColor:
        '#FFD1CC',
      backgroundColor:
        colors.paleRed,
    },

    verificationBannerIcon: {
      width: 39,
      height: 39,
      marginRight: 10,
      borderRadius: 11,
      backgroundColor:
        '#FFF0D2',
      alignItems: 'center',
      justifyContent: 'center',
    },

    verificationBannerIconRejected: {
      backgroundColor:
        '#FFE5E2',
    },

    verificationBannerCopy: {
      flex: 1,
    },

    verificationBannerTitle: {
      color: colors.text,
      fontSize: 12,
      fontWeight: '800',
    },

    verificationBannerText: {
      marginTop: 3,
      color: colors.muted,
      fontSize: 10,
      lineHeight: 15,
    },

    electionCard: {
      backgroundColor:
        colors.surface,
      borderWidth: 1,
      borderColor:
        colors.border,
      borderRadius: 15,
      overflow: 'hidden',
      marginBottom: 14,
    },

    electionMain: {
      flexDirection: 'row',
      alignItems: 'stretch',
      minHeight: 240,
      paddingHorizontal: 18,
      paddingTop: 17,
    },

    electionMainCompact: {
      flexDirection: 'column',
      paddingHorizontal: 15,
    },

    electionArtworkWrap: {
      width: '44%',
      justifyContent: 'center',
      paddingRight: 16,
    },

    electionArtworkWrapCompact: {
      width: '100%',
      height: 185,
      paddingRight: 0,
    },

    electionArtwork: {
      width: '100%',
      height: '100%',
    },

    electionCopy: {
      flex: 1,
      paddingTop: 3,
      paddingBottom: 17,
    },

    electionCopyCompact: {
      paddingTop: 0,
    },

    statusChip: {
      alignSelf: 'flex-start',
      backgroundColor:
        colors.paleGreen,
      borderRadius: 14,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },

    statusText: {
      color: colors.green,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.3,
    },

    statusChipBlocked: {
      backgroundColor:
        '#FFF0D2',
    },

    statusTextBlocked: {
      color: '#B54708',
    },

    electionTitle: {
      color: colors.text,
      fontSize: 27,
      lineHeight: 32,
      fontWeight: '800',
      letterSpacing: -0.4,
      marginTop: 8,
    },

    electionMeta: {
      color: colors.muted,
      fontSize: 14,
      fontWeight: '600',
      marginTop: 3,
    },

    pollMessage: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      marginTop: 15,
    },

    pollCopy: {
      flex: 1,
      marginLeft: 8,
    },

    pollTitle: {
      color: colors.text,
      fontSize: 11,
      lineHeight: 16,
      fontWeight: '700',
    },

    pollDetail: {
      color: colors.muted,
      fontSize: 10,
      lineHeight: 15,
      marginTop: 2,
    },

    electionDivider: {
      height: 1,
      backgroundColor:
        '#E7EDF5',
      marginVertical: 13,
    },

    candidateButton: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor:
        colors.primary,
      borderRadius: 9,
      paddingHorizontal: 18,
    },

    candidateButtonPressed: {
      backgroundColor:
        colors.primaryDark,
    },

    candidateButtonBlocked: {
      backgroundColor:
        '#7F8FA3',
    },

    candidateButtonText: {
      color: '#FFFFFF',
      fontSize: 15,
      fontWeight: '800',
      marginLeft: 8,
    },

    journeySection: {
      borderTopWidth: 1,
      borderTopColor:
        colors.border,
      paddingHorizontal: 18,
      paddingTop: 13,
      paddingBottom: 16,
    },

    microHeading: {
      color: '#7A8DA3',
      fontSize: 9,
      fontWeight: '800',
      letterSpacing: 0.45,
      marginBottom: 9,
    },

    journeyRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },

    journeyRowCompact: {
      flexDirection: 'column',
      alignItems: 'stretch',
    },

    journeyStep: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      minWidth: 0,
    },

    journeyStepCompact: {
      width: '100%',
      minHeight: 48,
    },

    stepCircle: {
      width: 33,
      height: 33,
      borderRadius: 17,
      borderWidth: 1,
      borderColor:
        colors.border,
      backgroundColor:
        '#F8FAFD',
      alignItems: 'center',
      justifyContent: 'center',
    },

    stepCircleComplete: {
      borderColor:
        '#42C77A',
      backgroundColor:
        colors.paleGreen,
    },

    stepCircleActive: {
      borderColor:
        colors.primary,
      borderWidth: 2,
      backgroundColor:
        '#FFFFFF',
    },

    stepNumber: {
      color: '#8A9AAF',
      fontSize: 12,
      fontWeight: '800',
    },

    stepNumberActive: {
      color: colors.primary,
    },

    stepCopy: {
      flex: 1,
      minWidth: 0,
      marginLeft: 8,
    },

    stepTitle: {
      color: colors.text,
      fontSize: 10,
      lineHeight: 14,
      fontWeight: '800',
    },

    stepTitleActive: {
      color: colors.primary,
    },

    stepDetail: {
      color: colors.muted,
      fontSize: 8,
      lineHeight: 12,
      marginTop: 2,
    },

    journeyLine: {
      width: 33,
      height: 1,
      backgroundColor:
        '#D5DFEA',
      marginHorizontal: 5,
    },

    journeyLineCompact: {
      width: 1,
      height: 9,
      marginLeft: 16,
      marginVertical: 1,
    },

    resultsCard: {
      minHeight: 78,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor:
        colors.surface,
      borderWidth: 1,
      borderColor:
        colors.border,
      borderRadius: 13,
      paddingHorizontal: 17,
      marginBottom: 16,
    },

    resultsCardCompact: {
      flexWrap: 'wrap',
      paddingVertical: 14,
    },

    resultsHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      minWidth: 240,
    },

    resultsIcon: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor:
        colors.paleBlue,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 10,
    },

    resultsTitle: {
      color: colors.text,
      fontSize: 13,
      fontWeight: '800',
    },

    resultsSubtitle: {
      color: colors.muted,
      fontSize: 9,
      marginTop: 3,
    },

    resultsDivider: {
      width: 1,
      height: 43,
      backgroundColor:
        colors.border,
      marginHorizontal: 18,
    },

    resultsDividerCompact: {
      display: 'none',
    },

    resultsCopy: {
      flex: 1,
      color: colors.muted,
      fontSize: 10,
      lineHeight: 15,
    },

    lockedChip: {
      backgroundColor:
        colors.paleBlue,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 7,
      marginLeft: 12,
    },

    lockedChipText: {
      color: colors.primary,
      fontSize: 9,
      fontWeight: '800',
    },

    faceSecurityCard: {
      minHeight: 82,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor:
        colors.surface,
      borderWidth: 1,
      borderColor:
        colors.border,
      borderRadius: 13,
      paddingHorizontal: 14,
      paddingVertical: 12,
      marginBottom: 16,
    },

    faceSecurityIcon: {
      width: 46,
      height: 46,
      borderRadius: 23,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor:
        colors.paleBlue,
      marginRight: 11,
    },

    faceSecurityCopy: {
      flex: 1,
      minWidth: 0,
    },

    faceSecurityTitle: {
      color: colors.text,
      fontSize: 12,
      fontWeight: '800',
    },

    faceSecurityText: {
      color: colors.muted,
      fontSize: 9,
      lineHeight: 14,
      marginTop: 3,
    },

    faceSecurityButton: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor:
        colors.paleBlue,
      marginLeft: 9,
    },

    faceSecurityButtonDisabled: {
      backgroundColor:
        '#F0F3F7',
    },

    profileCard: {
      backgroundColor:
        colors.surface,
      borderWidth: 1,
      borderColor:
        colors.border,
      borderRadius: 13,
      paddingHorizontal: 16,
      paddingTop: 13,
      paddingBottom: 8,
      marginBottom: 14,
    },

    profileGrid: {
      flexDirection: 'row',
      alignItems: 'center',
    },

    profileGridCompact: {
      flexWrap: 'wrap',
      alignItems: 'stretch',
    },

    profileItem: {
      flex: 1,
      minWidth: 0,
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 9,
      borderRightWidth: 1,
      borderRightColor:
        '#E7EDF5',
    },

    profileItemCompact: {
      flexBasis: '50%',
      maxWidth: '50%',
      borderRightWidth: 0,
      paddingHorizontal: 4,
      marginBottom: 8,
    },

    profileIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor:
        '#F3F7FC',
      borderWidth: 1,
      borderColor:
        '#DFE8F3',
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 8,
    },

    profileCopy: {
      flex: 1,
      minWidth: 0,
    },

    profileLabel: {
      color: colors.muted,
      fontSize: 9,
      marginBottom: 3,
    },

    profileValue: {
      color: colors.text,
      fontSize: 10,
      fontWeight: '700',
    },

    profileDivider: {
      height: 1,
      backgroundColor:
        '#E7EDF5',
      marginTop: 10,
    },

    detailsButton: {
      minHeight: 35,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },

    detailsButtonText: {
      color: colors.primary,
      fontSize: 10,
      fontWeight: '700',
      marginRight: 3,
    },

    logoutButton: {
      minHeight: 47,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor:
        colors.surface,
      borderWidth: 1.4,
      borderColor:
        '#FF776F',
      borderRadius: 9,
    },

    logoutButtonPressed: {
      backgroundColor:
        colors.paleRed,
    },

    logoutButtonText: {
      color: colors.red,
      fontSize: 14,
      fontWeight: '800',
      marginLeft: 8,
    },

    prototypeNote: {
      color: '#7A8DA3',
      fontSize: 8,
      textAlign: 'center',
      marginTop: 12,
    },

    asOfDate: {
      color: '#7A8DA3',
      fontSize: 8,
      textAlign: 'center',
      marginTop: 4,
    },

    detailsModalOverlay: {
      flex: 1,
      justifyContent: 'center',
      padding: 18,
      backgroundColor:
        'rgba(16, 42, 67, 0.48)',
    },

    detailsModalCard: {
      width: '100%',
      maxWidth: 480,
      maxHeight: '88%',
      alignSelf: 'center',
      backgroundColor:
        colors.surface,
      borderRadius: 18,
      borderWidth: 1,
      borderColor:
        colors.border,
      overflow: 'hidden',
    },

    detailsModalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent:
        'space-between',
      paddingHorizontal: 18,
      paddingVertical: 16,
      borderBottomWidth: 1,
      borderBottomColor:
        '#E7EDF5',
    },

    detailsModalHeading: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
    },

    detailsModalIcon: {
      width: 42,
      height: 42,
      borderRadius: 21,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor:
        colors.paleBlue,
      marginRight: 11,
    },

    detailsModalTitle: {
      color: colors.text,
      fontSize: 18,
      fontWeight: '800',
    },

    detailsModalSubtitle: {
      color: colors.muted,
      fontSize: 10,
      marginTop: 3,
    },

    detailsModalCloseIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor:
        colors.border,
      marginLeft: 10,
    },

    detailsModalBody: {
      paddingHorizontal: 18,
      paddingVertical: 6,
    },

    detailsModalRow: {
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor:
        '#EDF1F6',
    },

    detailsModalLabel: {
      color: colors.muted,
      fontSize: 10,
      marginBottom: 4,
    },

    detailsModalValue: {
      color: colors.text,
      fontSize: 13,
      fontWeight: '700',
    },

    editableProfileRow: {
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: '#EDF1F6',
    },

    profileFieldHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },

    editableBadge: {
      backgroundColor: colors.paleBlue,
      borderRadius: 10,
      paddingHorizontal: 7,
      paddingVertical: 3,
    },

    editableBadgeText: {
      color: colors.primary,
      fontSize: 8,
      fontWeight: '800',
      letterSpacing: 0.3,
    },

    emailDisplayRow: {
      minHeight: 32,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },

    emailEditButton: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 8,
      backgroundColor: colors.paleBlue,
      marginLeft: 10,
    },

    emailEditButtonText: {
      color: colors.primary,
      fontSize: 11,
      fontWeight: '800',
      marginLeft: 4,
    },

    emailEditInput: {
      minHeight: 44,
      marginTop: 7,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 9,
      backgroundColor: '#FFFFFF',
      color: colors.text,
      fontSize: 13,
    },

    emailEditHint: {
      color: colors.muted,
      fontSize: 9,
      lineHeight: 13,
      marginTop: 5,
    },

    emailEditActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      marginTop: 10,
    },

    emailCancelButton: {
      minHeight: 38,
      paddingHorizontal: 15,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      marginRight: 8,
    },

    emailCancelText: {
      color: colors.text,
      fontSize: 11,
      fontWeight: '700',
    },

    emailSaveButton: {
      minHeight: 38,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 15,
      backgroundColor: colors.primary,
      borderRadius: 8,
    },

    emailSaveButtonDisabled: {
      opacity: 0.65,
    },

    emailSaveText: {
      color: '#FFFFFF',
      fontSize: 11,
      fontWeight: '800',
      marginLeft: 5,
    },

    profileSuccessMessage: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 10,
      marginTop: 8,
      borderRadius: 8,
      backgroundColor: colors.paleGreen,
    },

    profileSuccessText: {
      flex: 1,
      color: colors.green,
      fontSize: 10,
      fontWeight: '700',
      marginLeft: 6,
    },

    profileErrorMessage: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 10,
      marginTop: 8,
      borderRadius: 8,
      backgroundColor: colors.paleRed,
    },

    profileErrorText: {
      flex: 1,
      color: colors.red,
      fontSize: 10,
      lineHeight: 14,
      marginLeft: 6,
    },

    mobileChangeNotice: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 11,
      marginVertical: 12,
      borderRadius: 9,
      backgroundColor: colors.paleBlue,
    },

    mobileChangeNoticeText: {
      flex: 1,
      color: '#38536F',
      fontSize: 10,
      lineHeight: 15,
      marginLeft: 7,
    },
    detailsModalFooter: {
      padding: 16,
      borderTopWidth: 1,
      borderTopColor:
        '#E7EDF5',
    },

    detailsModalDoneButton: {
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor:
        colors.primary,
      borderRadius: 9,
    },

    detailsModalDoneText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '800',
    },
    emptyCard: {
      alignItems: 'center',
      backgroundColor:
        colors.surface,
      borderWidth: 1,
      borderColor:
        colors.border,
      borderRadius: 15,
      padding: 26,
      marginBottom: 14,
    },

    emptyTitle: {
      color: colors.text,
      fontSize: 17,
      fontWeight: '800',
      marginTop: 9,
    },

    emptyCopy: {
      color: colors.muted,
      fontSize: 13,
      lineHeight: 19,
      textAlign: 'center',
      marginTop: 6,
    },

    errorTitle: {
      color: colors.text,
      fontSize: 23,
      fontWeight: '700',
      marginBottom: 10,
    },

    errorMessage: {
      color: colors.muted,
      fontSize: 15,
      lineHeight: 22,
      textAlign: 'center',
    },

    returnButton: {
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor:
        colors.primary,
      borderRadius: 10,
      paddingHorizontal: 28,
      marginTop: 16,
    },

    returnButtonText: {
      color: colors.primary,
      fontSize: 14,
      fontWeight: '800',
    },
  });
