import ReceiptBlockchainProof from '../blockchain/ReceiptBlockchainProof';
// ReviewVoteScreen.js - final review, secure vote submission and receipt

import React, { useState } from 'react';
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
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getCandidateProfile } from '../data/candidateProfiles';

import { API } from '../config/api';

import { useSecureVotingSession } from
  '../security/SecureVotingSession';

const C = {
  bg: '#FFFDF8',
  white: '#FFFFFF',
  blue: '#1769E8',
  blueDark: '#0F56C6',
  navy: '#102A43',
  muted: '#62748A',
  border: '#D8E2EF',
  paleBlue: '#EEF5FF',
  paleGreen: '#ECFDF3',
  green: '#16834B',
  paleAmber: '#FFF8E8',
  amber: '#B45309',
  paleRed: '#FFF1F0',
  red: '#B42318',
};

function Header({ onBack, showBack = true }) {
  return (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        {showBack ? (
          <Pressable
            style={({ pressed }) => [
              styles.iconButton,
              pressed && styles.pressed,
            ]}
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons
              name="arrow-back"
              size={23}
              color={C.navy}
            />
          </Pressable>
        ) : null}

        <View style={styles.shield}>
          <Ionicons
            name="shield-checkmark"
            size={18}
            color="#FFFFFF"
          />
        </View>

        <Text style={styles.brand}>
          SecureVote
        </Text>
      </View>

      <View style={styles.headerRight}>
        <Pressable
          style={styles.languageButton}
          onPress={() =>
            Alert.alert(
              'Choose language',
              'English is currently active. More languages will be added later.'
            )
          }
        >
          <Ionicons
            name="globe-outline"
            size={16}
            color={C.navy}
          />

          <Text style={styles.languageText}>
            English
          </Text>

          <Ionicons
            name="chevron-down"
            size={13}
            color={C.muted}
          />
        </Pressable>

        <Pressable
          style={styles.accessibilityButton}
          onPress={() =>
            Alert.alert(
              'Accessibility',
              'This screen supports readable labels and large touch targets.'
            )
          }
          accessibilityLabel="Accessibility options"
        >
          <Ionicons
            name="accessibility-outline"
            size={21}
            color={C.navy}
          />
        </Pressable>
      </View>
    </View>
  );
}

function Step({
  icon,
  number,
  label,
  active,
  complete,
}) {
  return (
    <View style={styles.step}>
      <View
        style={[
          styles.stepCircle,
          active && styles.stepCircleActive,
          complete && styles.stepCircleComplete,
        ]}
      >
        {complete ? (
          <Ionicons
            name="checkmark"
            size={15}
            color={C.green}
          />
        ) : icon ? (
          <Ionicons
            name={icon}
            size={15}
            color={active ? C.blue : C.muted}
          />
        ) : (
          <Text
            style={[
              styles.stepNumber,
              active && styles.stepNumberActive,
            ]}
          >
            {number}
          </Text>
        )}
      </View>

      <Text
        style={[
          styles.stepLabel,
          active && styles.stepLabelActive,
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

function ProgressSteps() {
  return (
    <View style={styles.progressCard}>
      <Step
        label="Account verified"
        complete
      />

      <View style={styles.stepLine} />

      <Step
        number="2"
        label="Choose candidate"
        complete
      />

      <View style={styles.stepLine} />

      <Step
        number="3"
        label="Review & vote"
        active
      />
    </View>
  );
}

function Notice({
  icon,
  text,
  tone = 'blue',
}) {
  const toneStyle = {
    blue: [styles.noticeBlue, C.blue],
    amber: [styles.noticeAmber, C.amber],
    red: [styles.noticeRed, C.red],
    green: [styles.noticeGreen, C.green],
  }[tone];

  return (
    <View
      style={[
        styles.notice,
        toneStyle[0],
      ]}
    >
      <Ionicons
        name={icon}
        size={20}
        color={toneStyle[1]}
      />

      <Text
        style={[
          styles.noticeText,
          { color: toneStyle[1] },
        ]}
      >
        {text}
      </Text>
    </View>
  );
}

function ReceiptScreen({
  navigation,
  election,
  receipt,
}) {
  const [verifying, setVerifying] =
    useState(false);

  const [verification, setVerification] =
    useState(null);

  const [verificationError, setVerificationError] =
    useState('');

  async function verifyReceipt() {
    if (verifying || verification) {
      return;
    }

    setVerifying(true);
    setVerificationError('');

    try {
      const token =
        await AsyncStorage.getItem('token');

      if (!token) {
        navigation.reset({
          index: 0,
          routes: [{ name: 'Login' }],
        });

        return;
      }

      const response = await fetch(
        `${API}/api/receipts/${receipt.transaction_id}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const body =
        await response
          .json()
          .catch(() => ({}));

      if (response.status === 401) {
        await AsyncStorage.multiRemove([
          'token',
          'voter',
        ]);

        navigation.reset({
          index: 0,
          routes: [{ name: 'Login' }],
        });

        return;
      }

      if (
        !response.ok ||
        !body.verified ||
        !body.included
      ) {
        throw new Error(
          body.error ||
            'Receipt verification failed.'
        );
      }

      if (
        body.receipt?.transaction_id !==
          receipt.transaction_id ||
        body.receipt?.ballot_hash !==
          receipt.ballot_hash
      ) {
        throw new Error(
          'The verified receipt does not match the displayed receipt.'
        );
      }

      setVerification(body);
    } catch (requestError) {
      setVerificationError(
        requestError.message ||
          'Could not verify this receipt.'
      );
    } finally {
      setVerifying(false);
    }
  }

  function returnToDashboard() {
    navigation.reset({
      index: 0,
      routes: [{ name: 'Dashboard' }],
    });
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.page}>
          <Header showBack={false} />

          <View style={styles.receiptHero}>
            <View style={styles.successCircle}>
              <Ionicons
                name="checkmark"
                size={38}
                color="#FFFFFF"
              />
            </View>

            <Text style={styles.receiptTitle}>
              Your vote was recorded
            </Text>

            <Text style={styles.receiptSubtitle}>
              Your anonymous ballot has been securely
              added to the election record.
            </Text>
          </View>

          <View style={styles.receiptCard}>
            <View style={styles.receiptHeadingRow}>
              <Ionicons
                name="receipt-outline"
                size={24}
                color={C.blue}
              />

              <View style={styles.flexOne}>
                <Text style={styles.cardTitle}>
                  Secure vote receipt
                </Text>

                <Text style={styles.cardSubtitle}>
                  Keep these details if you want to
                  verify the ballot later.
                </Text>
              </View>
            </View>

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>
                Election
              </Text>

              <Text style={styles.detailValue}>
                {election?.title ||
                  'General Election 2026'}
              </Text>
            </View>

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>
                Transaction ID
              </Text>

              <Text
                selectable
                style={[
                  styles.detailValue,
                  styles.mono,
                ]}
              >
                {receipt.transaction_id}
              </Text>
            </View>

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>
                Ballot hash
              </Text>

              <Text
                selectable
                style={[
                  styles.detailValue,
                  styles.mono,
                ]}
              >
                {receipt.ballot_hash}
              </Text>
            </View>

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>
                Recorded at
              </Text>

              <Text style={styles.detailValue}>
                {receipt.recorded_at}
              </Text>
            </View>
          </View>

          <Pressable
            style={[
              styles.verifyButton,
              verification &&
                styles.verifyButtonSuccess,
            ]}
            onPress={verifyReceipt}
            disabled={
              verifying ||
              Boolean(verification)
            }
            accessibilityRole="button"
            accessibilityState={{
              disabled:
                verifying ||
                Boolean(verification),
            }}
            accessibilityLabel="Verify secure vote receipt"
          >
            {verifying ? (
              <ActivityIndicator
                size="small"
                color={C.blue}
              />
            ) : (
              <Ionicons
                name={
                  verification
                    ? 'shield-checkmark'
                    : 'scan-outline'
                }
                size={20}
                color={
                  verification
                    ? C.green
                    : C.blue
                }
              />
            )}

            <Text
              style={[
                styles.verifyButtonText,
                verification &&
                  styles.verifyButtonTextSuccess,
              ]}
            >
              {verifying
                ? 'Verifying receipt...'
                : verification
                  ? 'Receipt verified'
                  : 'Verify receipt'}
            </Text>
          </Pressable>

          {verification ? (
            <Notice
              icon="shield-checkmark-outline"
              text={
                `Receipt verified in a valid chain of ${verification.chain.total_ballots} ballot${
                  verification.chain.total_ballots === 1
                    ? ''
                    : 's'
                }.`
              }
            />
          ) : null}

          {verificationError ? (
            <Notice
              tone="red"
              icon="alert-circle-outline"
              text={verificationError}
            />
          ) : null}

          <ReceiptBlockchainProof receipt={receipt} />

          <Notice
            icon="shield-checkmark-outline"
            text="For ballot privacy, this receipt does not reveal which candidate you selected."
          />

          <Pressable
            style={({ pressed }) => [
              styles.primaryButton,
              pressed &&
                styles.primaryButtonPressed,
            ]}
            onPress={returnToDashboard}
          >
            <Ionicons
              name="home-outline"
              size={20}
              color="#FFFFFF"
            />

            <Text style={styles.primaryButtonText}>
              Return to dashboard
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function ReviewVoteScreen({
  navigation,
  route,
}) {
  const election = route.params?.election;
  const candidate = route.params?.candidate;
  const {
    active: secureSessionActive,
    electionId: secureSessionElectionId,
    status: secureSessionStatus,
    message: secureSessionMessage,
    canProceed: secureSessionReady,
    authorizing,
    assertVoteAuthorizationCurrent,
    authorizeVote,
    stopSession,
  } = useSecureVotingSession();

  const secureSessionMatchesElection = Boolean(
    secureSessionActive &&
    Number(secureSessionElectionId) === Number(election?.id)
  );

  const profile = candidate
    ? getCandidateProfile(candidate)
    : null;

  const [confirmed, setConfirmed] =
    useState(false);

  const [submitting, setSubmitting] =
    useState(false);

  const [error, setError] =
    useState('');

  const [receipt, setReceipt] =
    useState(null);

  const [alreadyVoted, setAlreadyVoted] =
    useState(false);

  async function castVote(votingAuthorization) {
    if (
      !confirmed ||
      submitting ||
      alreadyVoted ||
      !candidate ||
      !election?.id ||
      typeof votingAuthorization !== 'string' ||
      !votingAuthorization
    ) {
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      const token =
        await AsyncStorage.getItem('token');

      if (!token) {
        navigation.reset({
          index: 0,
          routes: [{ name: 'Login' }],
        });

        return;
      }

      assertVoteAuthorizationCurrent(votingAuthorization, election.id);
      const response = await fetch(
        `${API}/api/elections/${election.id}/vote`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            candidate_id: candidate.id,
            voting_authorization: votingAuthorization,
          }),
        }
      );

      const body =
        await response
          .json()
          .catch(() => ({}));

      if (response.status === 401) {
        await AsyncStorage.multiRemove([
          'token',
          'voter',
        ]);

        navigation.reset({
          index: 0,
          routes: [{ name: 'Login' }],
        });

        return;
      }

      if (!response.ok) {
        throw new Error(
          body.error ||
            'Your vote could not be recorded.'
        );
      }

      if (!body.receipt) {
        throw new Error(
          'The server did not return a vote receipt.'
        );
      }

      stopSession('vote-recorded');
      setReceipt(body.receipt);
    } catch (requestError) {
      const message =
        requestError.message ||
        'Could not reach SecureVote. Check the backend and try again.';

      setError(message);

      if (
        message.toLowerCase().includes('voting permission') ||
        message.toLowerCase().includes('face verification')
      ) {
        setConfirmed(false);
      }

      if (
        message
          .toLowerCase()
          .includes('already voted')
      ) {
        setAlreadyVoted(true);
        setConfirmed(false);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function continueWithProtectedVote() {
    if (
      !confirmed ||
      submitting ||
      alreadyVoted ||
      !candidate ||
      !election?.id
    ) {
      return;
    }

    if (
      !secureSessionMatchesElection ||
      !secureSessionReady
    ) {
      setError(
        'The secure camera session is paused. Keep only your face visible and return to the candidate page if you need to restart it.'
      );
      return;
    }

    setError('');

    try {
      const authorization = await authorizeVote(election.id);
      await castVote(authorization.votingAuthorization);
    } catch (authorizationError) {
      setError(
        authorizationError?.message ||
          'The final identity check could not be completed.'
      );
      setConfirmed(false);
    }
  }

  if (!candidate || !election) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.missingState}>
          <Ionicons
            name="alert-circle-outline"
            size={46}
            color={C.red}
          />

          <Text style={styles.missingTitle}>
            Selection information is missing
          </Text>

          <Text style={styles.missingText}>
            Return to the candidate list and
            select a candidate again.
          </Text>

          <Pressable
            style={styles.outlineButton}
            onPress={() => navigation.goBack()}
          >
            <Text style={styles.outlineButtonText}>
              Return to candidates
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (receipt) {
    return (
      <ReceiptScreen
        navigation={navigation}
        election={election}
        receipt={receipt}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.page}>
          <Header
            onBack={() => navigation.goBack()}
          />

          <Text style={styles.title}>
            Review & cast your vote
          </Text>

          <Text style={styles.subtitle}>
            Check your selection carefully before
            securely casting your ballot.
          </Text>

          <ProgressSteps />

          {error ? (
            <Notice
              icon="alert-circle-outline"
              text={error}
              tone="red"
            />
          ) : null}

          <View style={styles.electionCard}>
            <View style={styles.cardIcon}>
              <Ionicons
                name="document-text-outline"
                size={25}
                color={C.blue}
              />
            </View>

            <View style={styles.flexOne}>
              <Text style={styles.cardEyebrow}>
                ELECTION
              </Text>

              <Text style={styles.cardTitle}>
                {election.title}
              </Text>

              <Text style={styles.cardSubtitle}>
                {election.constituency}
              </Text>
            </View>

            <View style={styles.activeBadge}>
              <Text style={styles.activeBadgeText}>
                ACTIVE
              </Text>
            </View>
          </View>

          <Text style={styles.sectionLabel}>
            YOUR SELECTED CANDIDATE
          </Text>

          <View style={styles.candidateCard}>
            {profile?.photo ? (
              <Image
                source={profile.photo}
                style={styles.candidatePhoto}
                resizeMode="cover"
                accessibilityLabel={
                  `${candidate.name} portrait`
                }
              />
            ) : (
              <View
                style={[
                  styles.candidatePhoto,
                  styles.photoFallback,
                ]}
              >
                <Ionicons
                  name="person-outline"
                  size={34}
                  color={C.muted}
                />
              </View>
            )}

            <View style={styles.flexOne}>
              <View style={styles.selectedBadge}>
                <Ionicons
                  name="checkmark-circle"
                  size={14}
                  color={C.green}
                />

                <Text
                  style={styles.selectedBadgeText}
                >
                  SELECTED
                </Text>
              </View>

              <Text style={styles.candidateName}>
                {candidate.name}
              </Text>

              <Text style={styles.candidateParty}>
                {candidate.party}
              </Text>

              <Text
                style={styles.candidateSummary}
                numberOfLines={2}
              >
                {profile?.summary ||
                  'Candidate in your constituency election.'}
              </Text>
            </View>

            <Pressable
              style={styles.changeButton}
              onPress={() => navigation.goBack()}
            >
              <Text style={styles.changeButtonText}>
                Change
              </Text>
            </Pressable>
          </View>

          <Notice
            icon="eye-off-outline"
            text="Your selection stays private. SecureVote stores participation separately from the anonymous ballot."
          />

          <Notice
            icon="warning-outline"
            tone="amber"
            text="Final step: after your vote is recorded, it cannot be changed or submitted again."
          />

          <Notice
            icon={
              secureSessionReady &&
              secureSessionMatchesElection
                ? 'shield-checkmark-outline'
                : 'scan-outline'
            }
            tone={
              secureSessionReady &&
              secureSessionMatchesElection
                ? 'green'
                : 'amber'
            }
            text={
              secureSessionReady &&
              secureSessionMatchesElection
                ? 'Continuous identity monitoring is active. The final one-time voting permission will be created automatically when you cast.'
                : secureSessionMessage ||
                  'The secure camera session must be restored before the backend will accept this vote.'
            }
          />

          <Pressable
            style={styles.confirmRow}
            onPress={() =>
              setConfirmed(
                (currentValue) => !currentValue
              )
            }
            accessibilityRole="checkbox"
            accessibilityState={{
              checked: confirmed,
            }}
          >
            <View
              style={[
                styles.checkbox,
                confirmed &&
                  styles.checkboxChecked,
              ]}
            >
              {confirmed ? (
                <Ionicons
                  name="checkmark"
                  size={16}
                  color="#FFFFFF"
                />
              ) : null}
            </View>

            <Text style={styles.confirmText}>
              I confirm that I reviewed my
              selection and want to cast this vote.
            </Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.primaryButton,
              (!confirmed ||
                submitting ||
                authorizing ||
                !secureSessionReady ||
                !secureSessionMatchesElection ||
                alreadyVoted) &&
                styles.primaryButtonDisabled,
              pressed &&
                confirmed &&
                !submitting &&
                !authorizing &&
                secureSessionReady &&
                secureSessionMatchesElection &&
                !alreadyVoted &&
                styles.primaryButtonPressed,
            ]}
            onPress={continueWithProtectedVote}
            disabled={
              !confirmed ||
              submitting ||
              authorizing ||
              !secureSessionReady ||
              !secureSessionMatchesElection ||
              alreadyVoted
            }
            accessibilityRole="button"
            accessibilityLabel={
              'Run final identity check and cast vote securely'
            }
          >
            {alreadyVoted ? (
              <>
                <Ionicons
                  name="checkmark-circle-outline"
                  size={21}
                  color="#FFFFFF"
                />

                <Text
                  style={styles.primaryButtonText}
                >
                  Vote already recorded
                </Text>
              </>
            ) : submitting || authorizing ? (
              <ActivityIndicator
                color="#FFFFFF"
              />
            ) : (
              <>
                <Ionicons
                  name={
                    'shield-checkmark-outline'
                  }
                  size={21}
                  color="#FFFFFF"
                />

                <Text
                  style={styles.primaryButtonText}
                >
                  Final check & cast vote securely
                </Text>
              </>
            )}
          </Pressable>

          <Pressable
            style={styles.backLink}
            onPress={() => navigation.goBack()}
          >
            <Ionicons
              name="arrow-back"
              size={17}
              color={C.blue}
            />

            <Text style={styles.backLinkText}>
              Go back and review candidates
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: C.bg,
  },

  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
  },

  page: {
    width: '100%',
    maxWidth: 920,
    paddingHorizontal: 20,
    paddingBottom: 30,
  },

  flexOne: {
    flex: 1,
  },

  header: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  iconButton: {
    width: 36,
    height: 40,
    justifyContent: 'center',
    marginRight: 4,
  },

  pressed: {
    opacity: 0.7,
  },

  shield: {
    width: 37,
    height: 42,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.blue,
  },

  brand: {
    marginLeft: 9,
    color: C.navy,
    fontSize: 19,
    fontWeight: '900',
  },

  languageButton: {
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    paddingHorizontal: 12,
  },

  languageText: {
    color: C.navy,
    fontSize: 12,
    fontWeight: '700',
    marginHorizontal: 7,
  },

  accessibilityButton: {
    width: 42,
    height: 42,
    marginLeft: 9,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },

  title: {
    color: C.navy,
    fontSize: 30,
    lineHeight: 37,
    fontWeight: '900',
    marginTop: 18,
  },

  subtitle: {
    color: C.muted,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 4,
  },

  progressCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 22,
    marginBottom: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    backgroundColor: C.white,
  },

  step: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },

  stepCircle: {
    width: 29,
    height: 29,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },

  stepCircleActive: {
    borderColor: C.blue,
    backgroundColor: C.paleBlue,
  },

  stepCircleComplete: {
    borderColor: '#73D7A0',
    backgroundColor: C.paleGreen,
  },

  stepNumber: {
    color: C.muted,
    fontSize: 12,
    fontWeight: '800',
  },

  stepNumberActive: {
    color: C.blue,
  },

  stepLabel: {
    color: C.muted,
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 7,
  },

  stepLabelActive: {
    color: C.blue,
  },

  stepLine: {
    flex: 1,
    minWidth: 12,
    height: 1,
    backgroundColor: C.border,
    marginHorizontal: 8,
  },

  electionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    backgroundColor: C.white,
  },

  cardIcon: {
    width: 50,
    height: 50,
    borderRadius: 13,
    backgroundColor: C.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 13,
  },

  cardEyebrow: {
    color: C.muted,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
  },

  cardTitle: {
    color: C.navy,
    fontSize: 16,
    fontWeight: '900',
    marginTop: 2,
  },

  cardSubtitle: {
    color: C.muted,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 2,
  },

  activeBadge: {
    backgroundColor: C.paleGreen,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },

  activeBadgeText: {
    color: C.green,
    fontSize: 9,
    fontWeight: '900',
  },

  sectionLabel: {
    color: C.muted,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
    marginTop: 17,
    marginBottom: 8,
  },

  candidateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderWidth: 2,
    borderColor: '#A9CAFB',
    borderRadius: 15,
    backgroundColor: C.white,
  },

  candidatePhoto: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: '#EDF3F8',
    marginRight: 15,
  },

  photoFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },

  selectedBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.paleGreen,
    borderRadius: 12,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },

  selectedBadgeText: {
    color: C.green,
    fontSize: 8,
    fontWeight: '900',
    marginLeft: 3,
  },

  candidateName: {
    color: C.navy,
    fontSize: 20,
    fontWeight: '900',
    marginTop: 5,
  },

  candidateParty: {
    color: C.muted,
    fontSize: 12,
    marginTop: 2,
  },

  candidateSummary: {
    color: C.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 6,
  },

  changeButton: {
    borderWidth: 1,
    borderColor: C.blue,
    borderRadius: 9,
    paddingHorizontal: 13,
    paddingVertical: 8,
    marginLeft: 10,
  },

  changeButtonText: {
    color: C.blue,
    fontSize: 11,
    fontWeight: '800',
  },

  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: 12,
    padding: 13,
    marginTop: 13,
  },

  noticeBlue: {
    backgroundColor: C.paleBlue,
    borderColor: '#C8DCFA',
  },

  noticeAmber: {
    backgroundColor: C.paleAmber,
    borderColor: '#F1D49A',
  },

  noticeRed: {
    backgroundColor: C.paleRed,
    borderColor: '#F0B6B2',
  },
  noticeGreen: {
    borderColor: '#B8DDC8',
    backgroundColor: C.paleGreen,
  },

  noticeText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 17,
    fontWeight: '600',
    marginLeft: 9,
  },

  confirmRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 17,
  },

  checkbox: {
    width: 23,
    height: 23,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#AFC2D9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },

  checkboxChecked: {
    borderColor: C.blue,
    backgroundColor: C.blue,
  },

  confirmText: {
    flex: 1,
    color: C.navy,
    fontSize: 12,
    lineHeight: 19,
    fontWeight: '700',
  },

  primaryButton: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: C.blue,
  },

  primaryButtonPressed: {
    backgroundColor: C.blueDark,
  },

  primaryButtonDisabled: {
    backgroundColor: '#9EB9DD',
  },

  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
    marginLeft: 8,
  },

  backLink: {
    minHeight: 45,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 5,
  },

  backLinkText: {
    color: C.blue,
    fontSize: 12,
    fontWeight: '800',
    marginLeft: 6,
  },

  receiptHero: {
    alignItems: 'center',
    marginTop: 32,
    marginBottom: 21,
  },

  successCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: C.green,
    alignItems: 'center',
    justifyContent: 'center',
  },

  receiptTitle: {
    color: C.navy,
    fontSize: 27,
    fontWeight: '900',
    textAlign: 'center',
    marginTop: 14,
  },

  receiptSubtitle: {
    maxWidth: 520,
    color: C.muted,
    fontSize: 12,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 5,
  },

  receiptCard: {
    padding: 17,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    backgroundColor: C.white,
  },

  receiptHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },

  detailRow: {
    borderTopWidth: 1,
    borderTopColor: '#E7EDF5',
    paddingVertical: 11,
  },

  detailLabel: {
    color: C.muted,
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 4,
  },

  detailValue: {
    color: C.navy,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
  },

  mono: {
    fontFamily:
      Platform.OS === 'ios'
        ? 'Menlo'
        : 'monospace',
    fontSize: 10,
  },

  missingState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },

  missingTitle: {
    color: C.navy,
    fontSize: 21,
    fontWeight: '900',
    textAlign: 'center',
    marginTop: 10,
  },

  missingText: {
    color: C.muted,
    fontSize: 12,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 6,
  },

  verifyButton: {
    minHeight: 49,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: C.blue,
    borderRadius: 10,
    backgroundColor: C.white,
    marginTop: 13,
  },

  verifyButtonSuccess: {
    borderColor: '#73D7A0',
    backgroundColor: C.paleGreen,
  },

  verifyButtonText: {
    color: C.blue,
    fontSize: 12,
    fontWeight: '900',
    marginLeft: 7,
  },

  verifyButtonTextSuccess: {
    color: C.green,
  },

  outlineButton: {
    minHeight: 46,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: C.blue,
    borderRadius: 10,
    paddingHorizontal: 20,
    marginTop: 15,
  },

  outlineButtonText: {
    color: C.blue,
    fontSize: 12,
    fontWeight: '800',
  },
});

