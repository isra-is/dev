// DashboardScreen.js - voter profile and active elections

import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';

const API =
  Platform.OS === 'web'
    ? 'http://localhost:4000'
    : 'http://192.168.1.37:4000';

function maskPhoneNumber(phoneNumber) {
  if (!phoneNumber) {
    return 'Not available';
  }

  if (phoneNumber.length <= 7) {
    return phoneNumber;
  }

  return (
    phoneNumber.slice(0, 3) +
    '••••' +
    phoneNumber.slice(-4)
  );
}

export default function DashboardScreen({ navigation }) {
  const [voter, setVoter] = useState(null);
  const [elections, setElections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let screenActive = true;

    async function loadDashboard() {
      setLoading(true);
      setError('');

      const token = await AsyncStorage.getItem('token');

      if (!token) {
        navigation.reset({
          index: 0,
          routes: [{ name: 'Login' }],
        });

        return;
      }

      try {
        const profileResponse = await fetch(
          API + '/api/me',
          {
            headers: {
              Authorization: 'Bearer ' + token,
            },
          }
        );

        const profileData =
          await profileResponse.json();

        if (profileResponse.status === 401) {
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
            JSON.stringify(profileData)
          );
        }

        const electionsResponse = await fetch(
          API + '/api/elections'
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
            Array.isArray(electionsData)
              ? electionsData
              : []
          );
        }
      } catch (requestError) {
        const cachedVoter =
          await AsyncStorage.getItem('voter');

        if (screenActive && cachedVoter) {
          try {
            setVoter(JSON.parse(cachedVoter));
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

  async function onLogout() {
    await AsyncStorage.multiRemove([
      'token',
      'voter',
    ]);

    navigation.reset({
      index: 0,
      routes: [{ name: 'Login' }],
    });
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator
          size="large"
          color="#155EEF"
        />

        <Text style={styles.loadingText}>
          Loading your voter dashboard…
        </Text>
      </SafeAreaView>
    );
  }

  if (!voter) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <Text style={styles.errorTitle}>
          Dashboard unavailable
        </Text>

        <Text style={styles.errorMessage}>
          {error ||
            'Unable to load your voter profile.'}
        </Text>

        <TouchableOpacity
          style={styles.logout}
          onPress={onLogout}
          accessibilityRole="button"
        >
          <Text style={styles.logoutText}>
            Return to login
          </Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.eyebrow}>
          VOTER DASHBOARD
        </Text>

        <Text style={styles.title}>
          Welcome, {voter.full_name || 'Voter'}
        </Text>

        <Text style={styles.subtitle}>
          Review your registered information and
          available elections.
        </Text>

        {error ? (
          <Text style={styles.errorBanner}>
            {error}
          </Text>
        ) : null}

        <View style={styles.profileCard}>
          <Text style={styles.cardHeading}>
            Registered voter details
          </Text>

          <View style={styles.profileRow}>
            <Text style={styles.profileLabel}>
              Email
            </Text>

            <Text style={styles.profileValue}>
              {voter.email || 'Not available'}
            </Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.profileRow}>
            <Text style={styles.profileLabel}>
              Mobile
            </Text>

            <Text style={styles.profileValue}>
              {maskPhoneNumber(voter.phone_e164)}
            </Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.profileRow}>
            <Text style={styles.profileLabel}>
              State
            </Text>

            <Text style={styles.profileValue}>
              {voter.state || 'Not available'}
            </Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.profileRow}>
            <Text style={styles.profileLabel}>
              Constituency
            </Text>

            <Text style={styles.profileValue}>
              {voter.constituency ||
                'Not available'}
            </Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>
          Active elections
        </Text>

        {elections.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              No active elections
            </Text>

            <Text style={styles.cardBody}>
              There are no elections available for
              your constituency right now.
            </Text>
          </View>
        ) : (
          elections.map((election) => (
            <View
              key={election.id}
              style={styles.card}
            >
              <View style={styles.cardHeader}>
                <View style={styles.cardTitleArea}>
                  <Text style={styles.cardTitle}>
                    {election.title}
                  </Text>

                  <Text style={styles.cardMeta}>
                    {election.constituency}
                  </Text>
                </View>

                <View style={styles.statusChip}>
                  <Text style={styles.statusText}>
                    ACTIVE
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.cardButton}
                disabled
                accessibilityRole="button"
                accessibilityState={{
                  disabled: true,
                }}
              >
                <Text style={styles.cardButtonText}>
                  View candidates
                </Text>
              </TouchableOpacity>

              <Text style={styles.comingSoon}>
                Candidate selection will be connected
                in the next step.
              </Text>
            </View>
          ))
        )}

        <TouchableOpacity
          style={styles.logout}
          onPress={onLogout}
          accessibilityRole="button"
        >
          <Text style={styles.logoutText}>
            Log out securely
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F7FB',
  },

  content: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    paddingHorizontal: 22,
    paddingTop: 36,
    paddingBottom: 48,
  },

  loadingContainer: {
    flex: 1,
    backgroundColor: '#F4F7FB',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },

  loadingText: {
    color: '#52667A',
    fontSize: 15,
    marginTop: 14,
  },

  eyebrow: {
    color: '#155EEF',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1.8,
    marginBottom: 10,
  },

  title: {
    color: '#102A43',
    fontSize: 30,
    fontWeight: '700',
    marginBottom: 8,
  },

  subtitle: {
    color: '#52667A',
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 24,
  },

  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#D9E2EC',
    padding: 20,
    marginBottom: 30,
  },

  cardHeading: {
    color: '#102A43',
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 18,
  },

  profileRow: {
    paddingVertical: 4,
  },

  profileLabel: {
    color: '#627D98',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 5,
    letterSpacing: 0.3,
  },

  profileValue: {
    color: '#102A43',
    fontSize: 16,
    fontWeight: '500',
  },

  divider: {
    height: 1,
    backgroundColor: '#E6ECF2',
    marginVertical: 14,
  },

  sectionTitle: {
    color: '#102A43',
    fontSize: 21,
    fontWeight: '700',
    marginBottom: 14,
  },

  card: {
    backgroundColor: '#FFFFFF',
    padding: 20,
    borderRadius: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#D9E2EC',
  },

  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 18,
  },

  cardTitleArea: {
    flex: 1,
    paddingRight: 12,
  },

  cardTitle: {
    color: '#102A43',
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 6,
  },

  cardMeta: {
    color: '#52667A',
    fontSize: 14,
  },

  cardBody: {
    color: '#52667A',
    fontSize: 15,
    lineHeight: 22,
  },

  statusChip: {
    backgroundColor: '#ECFDF3',
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },

  statusText: {
    color: '#027A48',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },

  cardButton: {
    minHeight: 50,
    backgroundColor: '#AABFD8',
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },

  cardButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },

  comingSoon: {
    color: '#627D98',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 10,
    textAlign: 'center',
  },

  logout: {
    minHeight: 52,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#FDA29B',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },

  logoutText: {
    color: '#B42318',
    fontSize: 15,
    fontWeight: '700',
  },

  errorBanner: {
    color: '#B42318',
    backgroundColor: '#FEF3F2',
    borderColor: '#FECDCA',
    borderWidth: 1,
    padding: 12,
    borderRadius: 10,
    marginBottom: 18,
    lineHeight: 20,
  },

  errorTitle: {
    color: '#102A43',
    fontSize: 23,
    fontWeight: '700',
    marginBottom: 10,
  },

  errorMessage: {
    color: '#52667A',
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
});