// ResultsScreen.js - public, integrity-verified election results

import React, { useEffect, useState } from 'react';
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
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getCandidateProfile } from '../data/candidateProfiles';

const API =
  Platform.OS === 'web'
    ? 'http://localhost:4000'
    : 'http://10.145.149.87:4000';

const C = {
  bg: '#F4F8FE',
  white: '#FFFFFF',
  blue: '#1769E8',
  blueDark: '#0F56C6',
  navy: '#102A43',
  muted: '#62748A',
  border: '#D8E2EF',
  paleBlue: '#EEF5FF',
  green: '#16834B',
  paleGreen: '#ECFDF3',
  amber: '#B45309',
  paleAmber: '#FFF8E8',
  red: '#B42318',
  paleRed: '#FFF1F0',
};

function Header({ navigation }) {
  return (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        <Pressable
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons
            name="arrow-back"
            size={23}
            color={C.navy}
          />
        </Pressable>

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

      <View style={styles.headerActions}>
        <Pressable
          style={styles.languageButton}
          onPress={() =>
            Alert.alert(
              'Language',
              'English is currently active.'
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
              'Results include readable labels, percentages, and large touch targets.'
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

function Message({
  tone = 'error',
  text,
}) {
  const error = tone === 'error';

  return (
    <View
      style={[
        styles.message,
        error
          ? styles.errorMessage
          : styles.infoMessage,
      ]}
    >
      <Ionicons
        name={
          error
            ? 'alert-circle-outline'
            : 'information-circle-outline'
        }
        size={21}
        color={error ? C.red : C.blue}
      />

      <Text
        style={[
          styles.messageText,
          {
            color: error
              ? C.red
              : C.blue,
          },
        ]}
      >
        {text}
      </Text>
    </View>
  );
}

function OutcomeCard({ data }) {
  const winner =
    data.outcome === 'WINNER'
      ? data.leaders?.[0]
      : null;

  const tie = data.outcome === 'TIE';

  return (
    <View style={styles.outcomeCard}>
      <View style={styles.trophyCircle}>
        <Ionicons
          name={
            winner
              ? 'trophy'
              : tie
                ? 'people'
                : 'hourglass-outline'
          }
          size={30}
          color={
            winner
              ? '#D97706'
              : C.blue
          }
        />
      </View>

      <View style={styles.outcomeCopy}>
        <Text style={styles.outcomeLabel}>
          OFFICIAL OUTCOME
        </Text>

        <Text style={styles.outcomeTitle}>
          {winner
            ? `${winner.name} wins`
            : tie
              ? 'The election ended in a tie'
              : 'No votes were recorded'}
        </Text>

        <Text style={styles.outcomeDetail}>
          {winner
            ? `${winner.party} received ${winner.vote_count} vote${
                winner.vote_count === 1
                  ? ''
                  : 's'
              }.`
            : tie
              ? `${data.leaders.length} candidates share the highest vote count.`
              : 'No winner can be declared for this election.'}
        </Text>
      </View>

      <View style={styles.totalBox}>
        <Text style={styles.totalNumber}>
          {data.total_votes}
        </Text>

        <Text style={styles.totalLabel}>
          TOTAL VOTES
        </Text>
      </View>
    </View>
  );
}

function ResultRow({
  candidate,
  rank,
}) {
  const profile = getCandidateProfile({
    id: candidate.candidate_id,
    name: candidate.name,
    party: candidate.party,
  });

  return (
    <View style={styles.resultRow}>
      <View style={styles.rankCircle}>
        <Text style={styles.rankText}>
          {rank}
        </Text>
      </View>

      {profile?.photo ? (
        <Image
          source={profile.photo}
          style={styles.photo}
          resizeMode="cover"
        />
      ) : (
        <View
          style={[
            styles.photo,
            styles.photoFallback,
          ]}
        >
          <Ionicons
            name="person-outline"
            size={25}
            color={C.muted}
          />
        </View>
      )}

      <View style={styles.resultCopy}>
        <View style={styles.resultHeading}>
          <View style={styles.resultIdentity}>
            <Text style={styles.candidateName}>
              {candidate.name}
            </Text>

            <Text style={styles.party}>
              {candidate.party}
            </Text>
          </View>

          <View style={styles.voteNumbers}>
            <Text style={styles.percentage}>
              {candidate.vote_percentage}%
            </Text>

            <Text style={styles.voteCount}>
              {candidate.vote_count} vote{
                candidate.vote_count === 1
                  ? ''
                  : 's'
              }
            </Text>
          </View>
        </View>

        <View style={styles.barTrack}>
          <View
            style={[
              styles.barFill,
              {
                width:
                  `${Math.max(
                    0,
                    Math.min(
                      100,
                      candidate.vote_percentage
                    )
                  )}%`,
              },
            ]}
          />
        </View>
      </View>
    </View>
  );
}

function IntegrityCard({ integrity }) {
  return (
    <View style={styles.integrityCard}>
      <View style={styles.integrityIcon}>
        <Ionicons
          name="shield-checkmark"
          size={24}
          color={C.green}
        />
      </View>

      <View style={styles.integrityCopy}>
        <Text style={styles.integrityTitle}>
          Ballot integrity verified
        </Text>

        <Text style={styles.integrityText}>
          The complete hash chain passed verification
          before these results were published.
          Verified ballots: {integrity.total_ballots}.
        </Text>

        <Text
          selectable
          style={styles.hashText}
        >
          Latest hash: {
            integrity.latest_hash ||
            'No ballots'
          }
        </Text>
      </View>
    </View>
  );
}

export default function ResultsScreen({
  navigation,
  route,
}) {
  const election = route.params?.election;

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState('');

  const [data, setData] =
    useState(null);

  useEffect(() => {
    let active = true;

    async function loadResults() {
      if (!election?.id) {
        setError(
          'Election information is missing.'
        );
        setLoading(false);
        return;
      }

      try {
        const response = await fetch(
          `${API}/api/elections/${election.id}/results`
        );

        const body =
          await response
            .json()
            .catch(() => ({}));

        if (
          !response.ok ||
          !body.published
        ) {
          throw new Error(
            body.error ||
              'Official results are unavailable.'
          );
        }

        if (active) {
          setData(body);
        }
      } catch (requestError) {
        if (active) {
          setError(
            requestError.message ||
              'Could not reach SecureVote. Check the backend and try again.'
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadResults();

    return () => {
      active = false;
    };
  }, [election?.id]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={
          styles.scrollContent
        }
      >
        <View style={styles.page}>
          <Header navigation={navigation} />

          <Text style={styles.title}>
            Official election results
          </Text>

          <Text style={styles.subtitle}>
            Published totals from the
            integrity-verified anonymous ballot record.
          </Text>

          {loading ? (
            <View style={styles.loadingCard}>
              <ActivityIndicator
                size="large"
                color={C.blue}
              />

              <Text style={styles.loadingText}>
                Verifying and loading results...
              </Text>
            </View>
          ) : error ? (
            <>
              <Message text={error} />

              <Pressable
                style={styles.outlineButton}
                onPress={() =>
                  navigation.goBack()
                }
              >
                <Text
                  style={styles.outlineButtonText}
                >
                  Return to dashboard
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.electionCard}>
                <View style={styles.documentIcon}>
                  <Ionicons
                    name="document-text-outline"
                    size={25}
                    color={C.blue}
                  />
                </View>

                <View style={styles.flexOne}>
                  <Text style={styles.eyebrow}>
                    CLOSED ELECTION
                  </Text>

                  <Text
                    style={styles.electionTitle}
                  >
                    {data.election.title}
                  </Text>

                  <Text
                    style={styles.electionMeta}
                  >
                    {data.election.constituency}
                  </Text>
                </View>

                <View
                  style={styles.publishedBadge}
                >
                  <Ionicons
                    name="checkmark-circle"
                    size={14}
                    color={C.green}
                  />

                  <Text
                    style={styles.publishedText}
                  >
                    PUBLISHED
                  </Text>
                </View>
              </View>

              <OutcomeCard data={data} />

              <View style={styles.resultsCard}>
                <Text style={styles.sectionTitle}>
                  Candidate results
                </Text>

                <Text
                  style={styles.sectionSubtitle}
                >
                  Ranked by verified vote count.
                  Percentages use {data.total_votes}
                  total vote{
                    data.total_votes === 1
                      ? ''
                      : 's'
                  }.
                </Text>

                {data.results.map(
                  (candidate, index) => (
                    <ResultRow
                      key={
                        candidate.candidate_id
                      }
                      candidate={candidate}
                      rank={index + 1}
                    />
                  )
                )}
              </View>

              <IntegrityCard
                integrity={data.integrity}
              />

              <Message
                tone="info"
                text="Results contain only aggregated totals. Individual voter selections remain private."
              />

              <Pressable
                style={({ pressed }) => [
                  styles.primaryButton,
                  pressed &&
                    styles.primaryButtonPressed,
                ]}
                onPress={() =>
                  navigation.reset({
                    index: 0,
                    routes: [
                      { name: 'Dashboard' },
                    ],
                  })
                }
              >
                <Ionicons
                  name="home-outline"
                  size={20}
                  color="#FFFFFF"
                />

                <Text
                  style={styles.primaryButtonText}
                >
                  Return to dashboard
                </Text>
              </Pressable>
            </>
          )}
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

  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  backButton: {
    width: 36,
    height: 40,
    justifyContent: 'center',
    marginRight: 4,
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
    marginBottom: 18,
  },

  message: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginTop: 13,
  },

  errorMessage: {
    backgroundColor: C.paleRed,
    borderColor: '#F0B6B2',
  },

  infoMessage: {
    backgroundColor: C.paleBlue,
    borderColor: '#C8DCFA',
  },

  messageText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 17,
    fontWeight: '600',
    marginLeft: 9,
  },

  loadingCard: {
    minHeight: 230,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 15,
    backgroundColor: C.white,
  },

  loadingText: {
    color: C.muted,
    fontSize: 12,
    marginTop: 11,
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

  documentIcon: {
    width: 50,
    height: 50,
    borderRadius: 13,
    backgroundColor: C.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 13,
  },

  eyebrow: {
    color: C.muted,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
  },

  electionTitle: {
    color: C.navy,
    fontSize: 18,
    fontWeight: '900',
    marginTop: 2,
  },

  electionMeta: {
    color: C.muted,
    fontSize: 11,
    marginTop: 3,
  },

  publishedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.paleGreen,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },

  publishedText: {
    color: C.green,
    fontSize: 9,
    fontWeight: '900',
    marginLeft: 4,
  },

  outcomeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: '#F1D49A',
    borderRadius: 15,
    backgroundColor: C.paleAmber,
  },

  trophyCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    marginRight: 14,
  },

  outcomeCopy: {
    flex: 1,
  },

  outcomeLabel: {
    color: C.amber,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
  },

  outcomeTitle: {
    color: C.navy,
    fontSize: 21,
    fontWeight: '900',
    marginTop: 3,
  },

  outcomeDetail: {
    color: C.muted,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 3,
  },

  totalBox: {
    minWidth: 90,
    alignItems: 'center',
    borderLeftWidth: 1,
    borderLeftColor: '#E9CC91',
    paddingLeft: 17,
    marginLeft: 12,
  },

  totalNumber: {
    color: C.navy,
    fontSize: 27,
    fontWeight: '900',
  },

  totalLabel: {
    color: C.muted,
    fontSize: 8,
    fontWeight: '900',
    marginTop: 2,
  },

  resultsCard: {
    marginTop: 14,
    padding: 17,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 15,
    backgroundColor: C.white,
  },

  sectionTitle: {
    color: C.navy,
    fontSize: 17,
    fontWeight: '900',
  },

  sectionSubtitle: {
    color: C.muted,
    fontSize: 10,
    lineHeight: 16,
    marginTop: 3,
    marginBottom: 5,
  },

  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#E7EDF5',
    paddingVertical: 14,
  },

  rankCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.paleBlue,
    marginRight: 10,
  },

  rankText: {
    color: C.blue,
    fontSize: 11,
    fontWeight: '900',
  },

  photo: {
    width: 55,
    height: 55,
    borderRadius: 28,
    backgroundColor: '#EDF3F8',
    marginRight: 12,
  },

  photoFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },

  resultCopy: {
    flex: 1,
  },

  resultHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  resultIdentity: {
    flex: 1,
    marginRight: 10,
  },

  candidateName: {
    color: C.navy,
    fontSize: 14,
    fontWeight: '900',
  },

  party: {
    color: C.muted,
    fontSize: 10,
    marginTop: 2,
  },

  voteNumbers: {
    alignItems: 'flex-end',
  },

  percentage: {
    color: C.blue,
    fontSize: 15,
    fontWeight: '900',
  },

  voteCount: {
    color: C.muted,
    fontSize: 9,
    marginTop: 2,
  },

  barTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: '#E8EEF6',
    overflow: 'hidden',
    marginTop: 9,
  },

  barFill: {
    height: 7,
    borderRadius: 4,
    backgroundColor: C.blue,
  },

  integrityCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 14,
    padding: 15,
    borderWidth: 1,
    borderColor: '#AFE0C2',
    borderRadius: 13,
    backgroundColor: C.paleGreen,
  },

  integrityIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    marginRight: 11,
  },

  integrityCopy: {
    flex: 1,
  },

  integrityTitle: {
    color: C.green,
    fontSize: 13,
    fontWeight: '900',
  },

  integrityText: {
    color: C.green,
    fontSize: 10,
    lineHeight: 16,
    marginTop: 3,
  },

  hashText: {
    color: C.green,
    fontSize: 9,
    lineHeight: 14,
    fontFamily:
      Platform.OS === 'ios'
        ? 'Menlo'
        : 'monospace',
    marginTop: 5,
  },

  primaryButton: {
    minHeight: 53,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: C.blue,
    marginTop: 14,
  },

  primaryButtonPressed: {
    backgroundColor: C.blueDark,
  },

  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
    marginLeft: 8,
  },

  outlineButton: {
    minHeight: 49,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: C.blue,
    borderRadius: 10,
    marginTop: 14,
  },

  outlineButtonText: {
    color: C.blue,
    fontSize: 12,
    fontWeight: '800',
  },
});
