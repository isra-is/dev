import { BlindAnnouncement } from '../accessibility/InPageReading';
import ReceiptBlockchainProof from '../blockchain/ReceiptBlockchainProof';
import { GuidedPressable as Pressable, GuideTarget, ReadingRegion, ListenButton } from "../accessibility/InPageReading";
import { GuidedPage, ReadingText as Text } from '../accessibility/InPageReading';
import SecureVoteLanguageSelector from '../i18n/SecureVoteLanguageSelector';
import { useAccessibility } from '../accessibility/AccessibilitySettings';
import { useBallotCopy, useBallotStyles } from '../accessibility/BallotAccessibility';
// ReviewVoteScreen.js - final review, secure vote submission and receipt

import React, { useState } from 'react';
import { ActivityIndicator, Image, Platform, ScrollView, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getCandidateProfile } from '../data/candidateProfiles';
import { API } from '../config/api';
import { useSecureVotingSession } from '../security/SecureVotingSession';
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
  red: '#B42318'
};
function Header({
  onBack,
  showBack = true
}) {
  const {
    b,
    languageInfo
  } = useBallotCopy();
  const styles = useBallotStyles(baseStyles);
  const {
    openAccessibility
  } = useAccessibility();
  return <View style={styles.header}>
      <View style={styles.headerLeft}>
        {showBack ? <Pressable style={({
        pressed
      }) => [styles.iconButton, pressed && styles.pressed]} onPress={onBack} accessibilityRole="button" accessibilityLabel={b("Go back")}>
            <Ionicons name="arrow-back" size={23} color={C.navy} />
          </Pressable> : null}

        <View style={styles.shield}>
          <Ionicons name="shield-checkmark" size={18} color="#FFFFFF" />
        </View>

        <Text style={[styles.brand, {
        writingDirection: languageInfo.direction
      }]}>
          SecureVote
        </Text>
      </View>

      <View style={styles.headerRight}>
        <SecureVoteLanguageSelector />
        <Pressable style={[styles.iconButton || styles.backButton, {
        minWidth: 44,
        minHeight: 44
      }]} onPress={openAccessibility} accessibilityRole="button" accessibilityLabel={b('Accessibility options')}><Ionicons name="accessibility-outline" size={23} color={C.navy} /></Pressable>
      </View>
    </View>;
}
function Step({
  icon,
  number,
  label,
  active,
  complete
}) {
  const {
    b,
    languageInfo
  } = useBallotCopy();
  const styles = useBallotStyles(baseStyles);
  return <View style={styles.step}>
      <View style={[styles.stepCircle, active && styles.stepCircleActive, complete && styles.stepCircleComplete]}>
        {complete ? <Ionicons name="checkmark" size={15} color={C.green} /> : icon ? <Ionicons name={icon} size={15} color={active ? C.blue : C.muted} /> : <Text style={[[styles.stepNumber, active && styles.stepNumberActive], {
        writingDirection: languageInfo.direction
      }]}>
            {number}
          </Text>}
      </View>

      <Text style={[[styles.stepLabel, active && styles.stepLabelActive], {
      writingDirection: languageInfo.direction
    }]}>
        {label}
      </Text>
    </View>;
}
function ProgressSteps() {
  const {
    b,
    languageInfo
  } = useBallotCopy();
  const styles = useBallotStyles(baseStyles);
  return <View style={styles.progressCard}>
      <Step label={b("Account verified")} complete />

      <View style={styles.stepLine} />

      <Step number="2" label={b("Choose candidate")} complete />

      <View style={styles.stepLine} />

      <Step number="3" label={b("Review & vote")} active />
    </View>;
}
function Notice({
  icon,
  text,
  tone = 'blue'
}) {
  const {
    b,
    languageInfo
  } = useBallotCopy();
  const styles = useBallotStyles(baseStyles);
  const toneStyle = {
    blue: [styles.noticeBlue, C.blue],
    amber: [styles.noticeAmber, C.amber],
    red: [styles.noticeRed, C.red],
    green: [styles.noticeGreen, C.green]
  }[tone];
  return <View accessibilityRole={tone === 'red' ? 'alert' : undefined} accessibilityLiveRegion="polite" style={[styles.notice, toneStyle[0]]}>
      <BlindAnnouncement text={tone==='red'?text:null}/>
      <Ionicons name={icon} size={20} color={toneStyle[1]} />

      <Text style={[[styles.noticeText, {
      color: toneStyle[1]
    }], {
      writingDirection: languageInfo.direction
    }]}>
        {text}
      </Text>
    </View>;
}
function ReceiptScreen({
  navigation,
  election,
  receipt
}) {
  const {
    b,
    languageInfo
  } = useBallotCopy();
  const styles = useBallotStyles(baseStyles);
  const [verifying, setVerifying] = useState(false);
  const [verification, setVerification] = useState(null);
  const [verificationError, setVerificationError] = useState('');
  async function verifyReceipt() {
    if (verifying || verification) {
      return;
    }
    setVerifying(true);
    setVerificationError('');
    try {
      const token = await AsyncStorage.getItem('token');
      if (!token) {
        navigation.reset({
          index: 0,
          routes: [{
            name: 'Login'
          }]
        });
        return;
      }
      const response = await fetch(`${API}/api/receipts/${receipt.transaction_id}`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      const body = await response.json().catch(() => ({}));
      if (response.status === 401) {
        await AsyncStorage.multiRemove(['token', 'voter']);
        navigation.reset({
          index: 0,
          routes: [{
            name: 'Login'
          }]
        });
        return;
      }
      if (!response.ok || !body.verified || !body.included) {
        throw new Error(body.error || 'Receipt verification failed.');
      }
      if (body.receipt?.transaction_id !== receipt.transaction_id || body.receipt?.ballot_hash !== receipt.ballot_hash) {
        throw new Error('The verified receipt does not match the displayed receipt.');
      }
      setVerification(body);
    } catch (requestError) {
      setVerificationError(requestError.message || 'Could not verify this receipt.');
    } finally {
      setVerifying(false);
    }
  }
  function returnToDashboard() {
    navigation.reset({
      index: 0,
      routes: [{
        name: 'Dashboard'
      }]
    });
  }
  return <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.page}>
          <Header showBack={false} />
          

          <GuideTarget guideLabel={b("Your vote was recorded")} blindText={b("Your anonymous ballot has been securely added to the election record.")} style={styles.receiptHero}>
            <View style={styles.successCircle}>
              <Ionicons name="checkmark" size={38} color="#FFFFFF" />
            </View>

            <Text style={[styles.receiptTitle, {
            writingDirection: languageInfo.direction
          }]}>{b("Your vote was recorded")}</Text>

            <Text style={[styles.receiptSubtitle, {
            writingDirection: languageInfo.direction
          }]}>{b("Your anonymous ballot has been securely added to the election record.")}</Text>
          </GuideTarget>

          <View style={styles.receiptCard}>
            <View style={styles.receiptHeadingRow}>
              <Ionicons name="receipt-outline" size={24} color={C.blue} />

              <View style={styles.flexOne}>
                <Text style={[styles.cardTitle, {
                writingDirection: languageInfo.direction
              }]}>{b("Secure vote receipt")}</Text>

                <Text style={[styles.cardSubtitle, {
                writingDirection: languageInfo.direction
              }]}>{b("Keep these details if you want to verify the ballot later.")}</Text>
              </View>
            </View>

            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, {
              writingDirection: languageInfo.direction
            }]}>{b("Election")}</Text>

              <Text style={[styles.detailValue, {
              writingDirection: languageInfo.direction
            }]}>
                {election?.title || 'General Election 2026'}
              </Text>
            </View>

            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, {
              writingDirection: languageInfo.direction
            }]}>{b("Transaction ID")}</Text>

              <Text selectable style={[[styles.detailValue, styles.mono], {
              writingDirection: languageInfo.direction
            }]}>
                {receipt.transaction_id}
              </Text>
            </View>

            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, {
              writingDirection: languageInfo.direction
            }]}>{b("Ballot hash")}</Text>

              <Text selectable style={[[styles.detailValue, styles.mono], {
              writingDirection: languageInfo.direction
            }]}>
                {receipt.ballot_hash}
              </Text>
            </View>

            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, {
              writingDirection: languageInfo.direction
            }]}>{b("Recorded at")}</Text>

              <Text style={[styles.detailValue, {
              writingDirection: languageInfo.direction
            }]}>
                {receipt.recorded_at}
              </Text>
            </View>
          </View>

          <Pressable style={[styles.verifyButton, verification && styles.verifyButtonSuccess]} onPress={verifyReceipt} disabled={verifying || Boolean(verification)} accessibilityRole="button" accessibilityState={{
          disabled: verifying || Boolean(verification)
        }} accessibilityLabel={b("Verify secure vote receipt")} guideKey="receipt">
            {verifying ? <ActivityIndicator size="small" color={C.blue} /> : <Ionicons name={verification ? 'shield-checkmark' : 'scan-outline'} size={20} color={verification ? C.green : C.blue} />}

            <Text style={[[styles.verifyButtonText, verification && styles.verifyButtonTextSuccess], {
            writingDirection: languageInfo.direction
          }]}>
              {verifying ? 'Verifying receipt...' : verification ? 'Receipt verified' : 'Verify receipt'}
            </Text>
          </Pressable>

          {verification ? <Notice icon="shield-checkmark-outline" text={b('Receipt verified. Ballots in the local hash chain: {count}.', {
          count: verification.chain.total_ballots
        })} /> : null}

          {verificationError ? <Notice tone="red" icon="alert-circle-outline" text={verificationError} /> : null}

          <ReceiptBlockchainProof receipt={receipt} />

          <Notice icon="shield-checkmark-outline" text={b("For ballot privacy, this receipt does not reveal which candidate you selected.")} />

          <Pressable style={({
          pressed
        }) => [styles.primaryButton, pressed && styles.primaryButtonPressed]} onPress={returnToDashboard} accessibilityRole="button" guideKey="tap">
            <Ionicons name="home-outline" size={20} color="#FFFFFF" />

            <Text style={[styles.primaryButtonText, {
            writingDirection: languageInfo.direction
          }]}>{b("Return to dashboard")}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>;
}
function ReviewVoteScreen({
  navigation,
  route
}) {
  const {
    b,
    languageInfo
  } = useBallotCopy();
  const styles = useBallotStyles(baseStyles);
  const election = route.params?.election;
  const candidate = route.params?.candidate;
  const {
    active: secureSessionActive,
    electionId: secureSessionElectionId,
    status: secureSessionStatus,
    message: secureSessionMessage,
    canProceed: secureSessionReady,
    authorizing,
    authorizeVote,
    assertVoteAuthorizationCurrent,
    stopSession
  } = useSecureVotingSession();
  const secureSessionMatchesElection = Boolean(secureSessionActive && Number(secureSessionElectionId) === Number(election?.id));
  const profile = candidate ? getCandidateProfile(candidate) : null;
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [alreadyVoted, setAlreadyVoted] = useState(false);
  async function castVote(votingAuthorization) {
    if (!confirmed || submitting || alreadyVoted || !candidate || !election?.id || typeof votingAuthorization !== 'string' || !votingAuthorization) {
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const token = await AsyncStorage.getItem('token');
      if (!token) {
        navigation.reset({
          index: 0,
          routes: [{
            name: 'Login'
          }]
        });
        return;
      }
      assertVoteAuthorizationCurrent(votingAuthorization, election.id);
      const response = await fetch(`${API}/api/elections/${election.id}/vote`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          candidate_id: candidate.id,
          voting_authorization: votingAuthorization
        })
      });
      const body = await response.json().catch(() => ({}));
      if (response.status === 401) {
        await AsyncStorage.multiRemove(['token', 'voter']);
        navigation.reset({
          index: 0,
          routes: [{
            name: 'Login'
          }]
        });
        return;
      }
      if (!response.ok) {
        throw new Error(body.error || 'Your vote could not be recorded.');
      }
      if (!body.receipt) {
        throw new Error('The server did not return a vote receipt.');
      }
      stopSession('vote-recorded');
      setReceipt(body.receipt);
    } catch (requestError) {
      const message = requestError.message || 'Could not reach SecureVote. Check the backend and try again.';
      setError(message);
      if (message.toLowerCase().includes('voting permission') || message.toLowerCase().includes('face verification')) {
        setConfirmed(false);
      }
      if (message.toLowerCase().includes('already voted')) {
        setAlreadyVoted(true);
        setConfirmed(false);
      }
    } finally {
      setSubmitting(false);
    }
  }
  async function continueWithProtectedVote() {
    if (!confirmed || submitting || alreadyVoted || !candidate || !election?.id) {
      return;
    }
    if (!secureSessionMatchesElection || !secureSessionReady) {
      setError('The secure camera session is paused. Keep only your face visible and return to the candidate page if you need to restart it.');
      return;
    }
    setError('');
    try {
      const authorization = await authorizeVote(election.id);
      await castVote(authorization.votingAuthorization);
    } catch (authorizationError) {
      setError(authorizationError?.message || 'The final identity check could not be completed.');
      setConfirmed(false);
    }
  }
  if (!candidate || !election) {
    return <SafeAreaView style={styles.safeArea}>
        <View style={styles.missingState}>
          <Ionicons name="alert-circle-outline" size={46} color={C.red} />

          <Text style={[styles.missingTitle, {
          writingDirection: languageInfo.direction
        }]} accessibilityRole="header">{b("Selection information is missing")}</Text>

          <Text style={[styles.missingText, {
          writingDirection: languageInfo.direction
        }]}>{b("Return to the candidate list and select a candidate again.")}</Text>

          <Pressable style={styles.outlineButton} onPress={() => navigation.goBack()} accessibilityRole="button">
            <Text style={[styles.outlineButtonText, {
            writingDirection: languageInfo.direction
          }]}>{b("Return to candidates")}</Text>
          </Pressable>
        </View>
      </SafeAreaView>;
  }
  if (receipt) {
    return <ReceiptScreen navigation={navigation} election={election} receipt={receipt} />;
  }
  return <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.page}>
          <Header onBack={() => navigation.goBack()} />
          

          <Text style={[styles.title, {
          writingDirection: languageInfo.direction
        }]} accessibilityRole="header">{b("Review & cast your vote")}</Text>

          <Text style={[styles.subtitle, {
          writingDirection: languageInfo.direction
        }]}>{b("Check your selection carefully before securely casting your ballot.")}</Text>

          <ProgressSteps />

          {error ? <Notice icon="alert-circle-outline" text={error} tone="red" /> : null}

          <View style={styles.electionCard}>
            <View style={styles.cardIcon}>
              <Ionicons name="document-text-outline" size={25} color={C.blue} />
            </View>

            <View style={styles.flexOne}>
              <Text style={[styles.cardEyebrow, {
              writingDirection: languageInfo.direction
            }]}>{b("Election")}</Text>

              <Text style={[styles.cardTitle, {
              writingDirection: languageInfo.direction
            }]}>
                {election.title}
              </Text>

              <Text style={[styles.cardSubtitle, {
              writingDirection: languageInfo.direction
            }]}>
                {election.constituency}
              </Text>
            </View>

            <View style={styles.activeBadge}>
              <Text style={[styles.activeBadgeText, {
              writingDirection: languageInfo.direction
            }]}>{b("ACTIVE")}</Text>
            </View>
          </View>

          <Text style={[styles.sectionLabel, {
          writingDirection: languageInfo.direction
        }]}>{b("YOUR SELECTED CANDIDATE")}</Text>

          <ReadingRegion style={styles.candidateCard} id="selected-candidate">
            {profile?.photo ? <Image source={profile.photo} style={styles.candidatePhoto} resizeMode="cover" accessibilityLabel={`${candidate.name} portrait`} /> : <View style={[styles.candidatePhoto, styles.photoFallback]}>
                <Ionicons name="person-outline" size={34} color={C.muted} />
              </View>}

            <View style={styles.flexOne}>
              <View style={styles.selectedBadge}>
                <Ionicons name="checkmark-circle" size={14} color={C.green} />

                <Text style={[styles.selectedBadgeText, {
                writingDirection: languageInfo.direction
              }]}>{b("SELECTED")}</Text>
              </View>

              <Text style={[styles.candidateName, {
              writingDirection: languageInfo.direction
            }]}>
                {candidate.name}
              </Text>

              <Text style={[styles.candidateParty, {
              writingDirection: languageInfo.direction
            }]}>
                {candidate.party}
              </Text>

              <Text style={[styles.candidateSummary, {
              writingDirection: languageInfo.direction
            }]} numberOfLines={2}>
                {profile?.summary || 'Candidate in your constituency election.'}
              </Text>
            </View>

            <Pressable style={styles.changeButton} onPress={() => navigation.goBack()} accessibilityRole="button">
              <Text style={[styles.changeButtonText, {
              writingDirection: languageInfo.direction
            }]}>{b("Change")}</Text>
            </Pressable>
          <ListenButton target="selected-candidate" selection /></ReadingRegion>

          <Notice icon="eye-off-outline" text="Your selection stays private. SecureVote stores participation separately from the anonymous ballot." />

          <Notice icon="warning-outline" tone="amber" text={b("Final step: after your vote is recorded, it cannot be changed or submitted again.")} />

          <Notice icon={secureSessionReady && secureSessionMatchesElection ? 'shield-checkmark-outline' : 'scan-outline'} tone={secureSessionReady && secureSessionMatchesElection ? 'green' : 'amber'} text={secureSessionReady && secureSessionMatchesElection ? 'Continuous identity monitoring is active. The final one-time voting permission will be created automatically when you cast.' : secureSessionMessage || 'The secure camera session must be restored before the backend will accept this vote.'} />

          <Pressable style={styles.confirmRow} onPress={() => setConfirmed(currentValue => !currentValue)} accessibilityRole="checkbox" accessibilityState={{
          checked: confirmed
        }} accessibilityLabel={b("I confirm that I reviewed my selection and want to cast this vote.")} guideKey="confirmChoice" guideComplete={confirmed}>
            <View style={[styles.checkbox, confirmed && styles.checkboxChecked]}>
              {confirmed ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
            </View>

            <Text style={[styles.confirmText, {
            writingDirection: languageInfo.direction
          }]}>{b("I confirm that I reviewed my selection and want to cast this vote.")}</Text>
          </Pressable>

          <Pressable style={({
          pressed
        }) => [styles.primaryButton, (!confirmed || submitting || authorizing || !secureSessionReady || !secureSessionMatchesElection || alreadyVoted) && styles.primaryButtonDisabled, pressed && confirmed && !submitting && !authorizing && secureSessionReady && secureSessionMatchesElection && !alreadyVoted && styles.primaryButtonPressed]} onPress={continueWithProtectedVote} accessibilityState={{
          busy: submitting || authorizing,
          disabled: !confirmed || submitting || authorizing || !secureSessionReady || !secureSessionMatchesElection || alreadyVoted
        }} disabled={!confirmed || submitting || authorizing || !secureSessionReady || !secureSessionMatchesElection || alreadyVoted} accessibilityRole="button" accessibilityLabel={b("Final check & cast vote securely")} blindConfirmKey={`${election.id}:${candidate.id}`} guideKey="castVote">
            {alreadyVoted ? <>
                <Ionicons name="checkmark-circle-outline" size={21} color="#FFFFFF" />

                <Text style={[styles.primaryButtonText, {
              writingDirection: languageInfo.direction
            }]}>{b("Vote already recorded")}</Text>
              </> : submitting || authorizing ? <ActivityIndicator color="#FFFFFF" /> : <>
                <Ionicons name={'shield-checkmark-outline'} size={21} color="#FFFFFF" />

                <Text style={[styles.primaryButtonText, {
              writingDirection: languageInfo.direction
            }]}>{b("Final check & cast vote securely")}</Text>
              </>}
          </Pressable>

          <Pressable style={styles.backLink} onPress={() => navigation.goBack()} accessibilityRole="button">
            <Ionicons name="arrow-back" size={17} color={C.blue} />

            <Text style={[styles.backLinkText, {
            writingDirection: languageInfo.direction
          }]}>{b("Return to candidates")}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>;
}
const baseStyles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: C.bg
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center'
  },
  page: {
    width: '100%',
    maxWidth: 920,
    paddingHorizontal: 20,
    paddingBottom: 30
  },
  flexOne: {
    flex: 1
  },
  header: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  iconButton: {
    width: 36,
    height: 40,
    justifyContent: 'center',
    marginRight: 4
  },
  pressed: {
    opacity: 0.7
  },
  shield: {
    width: 37,
    height: 42,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.blue
  },
  brand: {
    marginLeft: 9,
    color: C.navy,
    fontSize: 19,
    fontWeight: '900'
  },
  languageButton: {
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    paddingHorizontal: 12
  },
  languageText: {
    color: C.navy,
    fontSize: 12,
    fontWeight: '700',
    marginHorizontal: 7
  },
  accessibilityButton: {
    width: 42,
    height: 42,
    marginLeft: 9,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center'
  },
  title: {
    color: C.navy,
    fontSize: 30,
    lineHeight: 37,
    fontWeight: '900',
    marginTop: 18
  },
  subtitle: {
    color: C.muted,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 4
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
    backgroundColor: C.white
  },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1
  },
  stepCircle: {
    width: 29,
    height: 29,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center'
  },
  stepCircleActive: {
    borderColor: C.blue,
    backgroundColor: C.paleBlue
  },
  stepCircleComplete: {
    borderColor: '#73D7A0',
    backgroundColor: C.paleGreen
  },
  stepNumber: {
    color: C.muted,
    fontSize: 12,
    fontWeight: '800'
  },
  stepNumberActive: {
    color: C.blue
  },
  stepLabel: {
    color: C.muted,
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 7
  },
  stepLabelActive: {
    color: C.blue
  },
  stepLine: {
    flex: 1,
    minWidth: 12,
    height: 1,
    backgroundColor: C.border,
    marginHorizontal: 8
  },
  electionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    backgroundColor: C.white
  },
  cardIcon: {
    width: 50,
    height: 50,
    borderRadius: 13,
    backgroundColor: C.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 13
  },
  cardEyebrow: {
    color: C.muted,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8
  },
  cardTitle: {
    color: C.navy,
    fontSize: 16,
    fontWeight: '900',
    marginTop: 2
  },
  cardSubtitle: {
    color: C.muted,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 2
  },
  activeBadge: {
    backgroundColor: C.paleGreen,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  activeBadgeText: {
    color: C.green,
    fontSize: 9,
    fontWeight: '900'
  },
  sectionLabel: {
    color: C.muted,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
    marginTop: 17,
    marginBottom: 8
  },
  candidateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderWidth: 2,
    borderColor: '#A9CAFB',
    borderRadius: 15,
    backgroundColor: C.white
  },
  candidatePhoto: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: '#EDF3F8',
    marginRight: 15
  },
  photoFallback: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  selectedBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.paleGreen,
    borderRadius: 12,
    paddingHorizontal: 7,
    paddingVertical: 4
  },
  selectedBadgeText: {
    color: C.green,
    fontSize: 8,
    fontWeight: '900',
    marginLeft: 3
  },
  candidateName: {
    color: C.navy,
    fontSize: 20,
    fontWeight: '900',
    marginTop: 5
  },
  candidateParty: {
    color: C.muted,
    fontSize: 12,
    marginTop: 2
  },
  candidateSummary: {
    color: C.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 6
  },
  changeButton: {
    borderWidth: 1,
    borderColor: C.blue,
    borderRadius: 9,
    paddingHorizontal: 13,
    paddingVertical: 8,
    marginLeft: 10
  },
  changeButtonText: {
    color: C.blue,
    fontSize: 11,
    fontWeight: '800'
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: 12,
    padding: 13,
    marginTop: 13
  },
  noticeBlue: {
    backgroundColor: C.paleBlue,
    borderColor: '#C8DCFA'
  },
  noticeAmber: {
    backgroundColor: C.paleAmber,
    borderColor: '#F1D49A'
  },
  noticeRed: {
    backgroundColor: C.paleRed,
    borderColor: '#F0B6B2'
  },
  noticeGreen: {
    borderColor: '#B8DDC8',
    backgroundColor: C.paleGreen
  },
  noticeText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 17,
    fontWeight: '600',
    marginLeft: 9
  },
  confirmRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 17
  },
  checkbox: {
    width: 23,
    height: 23,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#AFC2D9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10
  },
  checkboxChecked: {
    borderColor: C.blue,
    backgroundColor: C.blue
  },
  confirmText: {
    flex: 1,
    color: C.navy,
    fontSize: 12,
    lineHeight: 19,
    fontWeight: '700'
  },
  primaryButton: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: C.blue
  },
  primaryButtonPressed: {
    backgroundColor: C.blueDark
  },
  primaryButtonDisabled: {
    backgroundColor: '#9EB9DD'
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
    marginLeft: 8
  },
  backLink: {
    minHeight: 45,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 5
  },
  backLinkText: {
    color: C.blue,
    fontSize: 12,
    fontWeight: '800',
    marginLeft: 6
  },
  receiptHero: {
    alignItems: 'center',
    marginTop: 32,
    marginBottom: 21
  },
  successCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: C.green,
    alignItems: 'center',
    justifyContent: 'center'
  },
  receiptTitle: {
    color: C.navy,
    fontSize: 27,
    fontWeight: '900',
    textAlign: 'center',
    marginTop: 14
  },
  receiptSubtitle: {
    maxWidth: 520,
    color: C.muted,
    fontSize: 12,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 5
  },
  receiptCard: {
    padding: 17,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    backgroundColor: C.white
  },
  receiptHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8
  },
  detailRow: {
    borderTopWidth: 1,
    borderTopColor: '#E7EDF5',
    paddingVertical: 11
  },
  detailLabel: {
    color: C.muted,
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 4
  },
  detailValue: {
    color: C.navy,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700'
  },
  mono: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 10
  },
  missingState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24
  },
  missingTitle: {
    color: C.navy,
    fontSize: 21,
    fontWeight: '900',
    textAlign: 'center',
    marginTop: 10
  },
  missingText: {
    color: C.muted,
    fontSize: 12,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 6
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
    marginTop: 13
  },
  verifyButtonSuccess: {
    borderColor: '#73D7A0',
    backgroundColor: C.paleGreen
  },
  verifyButtonText: {
    color: C.blue,
    fontSize: 12,
    fontWeight: '900',
    marginLeft: 7
  },
  verifyButtonTextSuccess: {
    color: C.green
  },
  outlineButton: {
    minHeight: 46,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: C.blue,
    borderRadius: 10,
    paddingHorizontal: 20,
    marginTop: 15
  },
  outlineButtonText: {
    color: C.blue,
    fontSize: 12,
    fontWeight: '800'
  }
});
export default function GuidedReviewVoteScreen(props) {
  return <GuidedPage navigation={props.navigation}><ReviewVoteScreen {...props} /></GuidedPage>;
}
