param(
  [string]$ProjectRoot = 'C:\dev\voting-app'
)

$ErrorActionPreference = 'Stop'

function Write-Utf8NoBom {
  param(
    [string]$Path,
    [string]$Content
  )

  $encoding = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $Content, $encoding)
}

function Insert-AfterRegex {
  param(
    [string]$Content,
    [string]$Pattern,
    [string]$Addition,
    [string]$Label
  )

  $match = [regex]::Match(
    $Content,
    $Pattern,
    [System.Text.RegularExpressions.RegexOptions]::Singleline
  )

  if (-not $match.Success) {
    throw "Could not find $Label. No existing file was overwritten."
  }

  return $Content.Substring(0, $match.Index + $match.Length) +
    $Addition +
    $Content.Substring($match.Index + $match.Length)
}

function Insert-BeforeLiteral {
  param(
    [string]$Content,
    [string]$Needle,
    [string]$Addition,
    [string]$Label
  )

  $index = $Content.IndexOf($Needle)

  if ($index -lt 0) {
    throw "Could not find $Label. No existing file was overwritten."
  }

  return $Content.Substring(0, $index) +
    $Addition +
    $Content.Substring($index)
}

$appPath = Join-Path $ProjectRoot 'App.js'
$loginPath = Join-Path $ProjectRoot 'src\screens\LoginScreen.js'
$screensPath = Join-Path $ProjectRoot 'src\screens'

if (-not (Test-Path $appPath)) {
  throw "App.js was not found at $appPath"
}

if (-not (Test-Path $loginPath)) {
  throw "LoginScreen.js was not found at $loginPath"
}

$adminLoginPath = Join-Path $screensPath 'AdminLoginScreen.js'
$adminDashboardPath = Join-Path $screensPath 'AdminDashboardScreen.js'

$adminLoginContent = @'
// AdminLoginScreen.js - SecureVote administrator authentication

import React, { useState } from 'react';

import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import AsyncStorage from
  '@react-native-async-storage/async-storage';

import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

const API =
  Platform.OS === 'web'
    ? 'http://localhost:4000'
    : 'http://192.168.1.37:4000';

const colors = {
  background: '#F4F8FF',
  surface: '#FFFFFF',
  navy: '#102A43',
  primary: '#1769E8',
  primaryDark: '#0F56C6',
  textMuted: '#62748A',
  border: '#D7E2F0',
  paleBlue: '#EAF2FF',
  saffron: '#F28C28',
  paleSaffron: '#FFF1DF',
  paleRed: '#FFF0EE',
  danger: '#B42318',
  green: '#228B55',
};

export default function AdminLoginScreen({ navigation }) {
  const { width } = useWindowDimensions();
  const wide = width >= 860;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function submitLogin() {
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !password) {
      setError('Enter your administrator email and password.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await fetch(`${API}/api/admin/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: cleanEmail,
          password,
        }),
      });

      const body = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          body.error || 'Administrator login failed.'
        );
      }

      if (!body.token || !body.administrator) {
        throw new Error('The server returned an incomplete admin session.');
      }

      await AsyncStorage.multiSet([
        ['adminToken', body.token],
        ['adminProfile', JSON.stringify(body.administrator)],
      ]);

      navigation.reset({
        index: 0,
        routes: [{ name: 'AdminDashboard' }],
      });
    } catch (err) {
      setError(
        err.message === 'Network request failed'
          ? 'Cannot reach the SecureVote server. Confirm that the backend is running.'
          : err.message
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.shell, wide && styles.shellWide]}>
            {wide && (
              <View style={styles.informationPanel}>
                <View style={styles.tricolorRibbon}>
                  <View style={styles.saffronBand} />
                  <View style={styles.whiteBand} />
                  <View style={styles.greenBand} />
                </View>

                <View style={styles.brandRow}>
                  <View style={styles.brandIcon}>
                    <Ionicons
                      name="shield-checkmark"
                      size={27}
                      color={colors.primary}
                    />
                  </View>
                  <Text style={styles.brandText}>SecureVote</Text>
                </View>

                <View style={styles.panelCopy}>
                  <View style={styles.panelBadge}>
                    <Ionicons
                      name="lock-closed"
                      size={14}
                      color="#B84D09"
                    />
                    <Text style={styles.panelBadgeText}>
                      RESTRICTED ACCESS
                    </Text>
                  </View>

                  <Text style={styles.panelTitle}>
                    Election control, secured from the first step.
                  </Text>

                  <Text style={styles.panelDescription}>
                    Authorized election officers can monitor elections,
                    candidates and ballot activity from one protected console.
                  </Text>

                  <View style={styles.featureList}>
                    <Feature
                      text="Role-protected administration"
                      color={colors.saffron}
                    />
                    <Feature
                      text="Verified election information"
                      color={colors.primary}
                    />
                    <Feature
                      text="Clear operational visibility"
                      color={colors.green}
                    />
                  </View>
                </View>

                <Text style={styles.panelFooter}>
                  SecureVote Election Management System
                </Text>
              </View>
            )}

            <View style={styles.formPanel}>
              <View style={styles.formCard}>
                {!wide && (
                  <View style={styles.mobileBrandRow}>
                    <View style={styles.mobileBrandIcon}>
                      <Ionicons
                        name="shield-checkmark"
                        size={24}
                        color={colors.primary}
                      />
                    </View>
                    <Text style={styles.mobileBrandText}>SecureVote</Text>
                  </View>
                )}

                <View style={styles.consoleBadge}>
                  <Ionicons
                    name="business-outline"
                    size={15}
                    color={colors.primary}
                  />
                  <Text style={styles.consoleBadgeText}>
                    ELECTION MANAGEMENT CONSOLE
                  </Text>
                </View>

                <Text style={styles.title}>Administrator sign in</Text>
                <Text style={styles.subtitle}>
                  Use your authorized administrator account to continue.
                </Text>

                {error ? (
                  <View style={styles.errorBox}>
                    <Ionicons
                      name="alert-circle-outline"
                      size={19}
                      color={colors.danger}
                    />
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                ) : null}

                <Text style={styles.label}>Administrator email</Text>
                <View style={styles.inputWrap}>
                  <Ionicons
                    name="mail-outline"
                    size={20}
                    color={colors.textMuted}
                  />
                  <TextInput
                    style={styles.input}
                    value={email}
                    onChangeText={setEmail}
                    placeholder="admin@securevote.local"
                    placeholderTextColor="#8A9AAF"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!loading}
                    returnKeyType="next"
                    accessibilityLabel="Administrator email"
                  />
                </View>

                <Text style={styles.label}>Password</Text>
                <View style={styles.inputWrap}>
                  <Ionicons
                    name="key-outline"
                    size={20}
                    color={colors.textMuted}
                  />
                  <TextInput
                    style={styles.input}
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Enter your password"
                    placeholderTextColor="#8A9AAF"
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    editable={!loading}
                    returnKeyType="done"
                    onSubmitEditing={submitLogin}
                    accessibilityLabel="Administrator password"
                  />
                  <Pressable
                    onPress={() => setShowPassword((value) => !value)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={
                      showPassword ? 'Hide password' : 'Show password'
                    }
                  >
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={21}
                      color={colors.textMuted}
                    />
                  </Pressable>
                </View>

                <Pressable
                  style={({ pressed }) => [
                    styles.signInButton,
                    pressed && styles.signInButtonPressed,
                    loading && styles.buttonDisabled,
                  ]}
                  onPress={submitLogin}
                  disabled={loading}
                  accessibilityRole="button"
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <>
                      <Text style={styles.signInText}>
                        Enter Admin Console
                      </Text>
                      <Ionicons
                        name="arrow-forward"
                        size={19}
                        color="#FFFFFF"
                      />
                    </>
                  )}
                </Pressable>

                <View style={styles.securityNote}>
                  <Ionicons
                    name="information-circle-outline"
                    size={19}
                    color={colors.green}
                  />
                  <Text style={styles.securityNoteText}>
                    Access is logged and restricted to authorized election
                    administrators.
                  </Text>
                </View>

                <Pressable
                  style={({ pressed }) => [
                    styles.voterLink,
                    pressed && styles.linkPressed,
                  ]}
                  onPress={() => navigation.navigate('Login')}
                  accessibilityRole="button"
                >
                  <Ionicons
                    name="arrow-back"
                    size={17}
                    color={colors.primary}
                  />
                  <Text style={styles.voterLinkText}>
                    Return to voter login
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Feature({ text, color }) {
  return (
    <View style={styles.featureRow}>
      <View
        style={[
          styles.featureIcon,
          { backgroundColor: color },
        ]}
      >
        <Ionicons name="checkmark" size={15} color="#FFFFFF" />
      </View>
      <Text style={styles.featureText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 18,
  },
  shell: {
    width: '100%',
    maxWidth: 1080,
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    shadowColor: '#102A43',
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 5,
  },
  shellWide: {
    minHeight: 650,
    flexDirection: 'row',
  },
  informationPanel: {
    width: '46%',
    padding: 40,
    justifyContent: 'space-between',
    position: 'relative',
    borderRightWidth: 1,
    borderRightColor: '#E7E0D5',
    backgroundColor: '#FFFDF8',
  },
  tricolorRibbon: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 8,
    flexDirection: 'row',
  },
  saffronBand: {
    flex: 1,
    backgroundColor: colors.saffron,
  },
  whiteBand: {
    flex: 1,
    borderBottomWidth: 1,
    borderBottomColor: '#DCE4ED',
    backgroundColor: '#FFFFFF',
  },
  greenBand: {
    flex: 1,
    backgroundColor: colors.green,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#D8E6F8',
    backgroundColor: colors.paleBlue,
  },
  brandText: {
    marginLeft: 12,
    color: colors.navy,
    fontSize: 23,
    fontWeight: '900',
  },
  panelCopy: {
    marginVertical: 40,
  },
  panelBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#F5C995',
    backgroundColor: colors.paleSaffron,
  },
  panelBadgeText: {
    marginLeft: 7,
    color: '#A8430B',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  panelTitle: {
    marginTop: 22,
    color: colors.navy,
    fontSize: 34,
    lineHeight: 42,
    fontWeight: '900',
  },
  panelDescription: {
    marginTop: 17,
    color: '#52677D',
    fontSize: 15,
    lineHeight: 24,
  },
  featureList: {
    marginTop: 28,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  featureIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureText: {
    marginLeft: 11,
    color: colors.navy,
    fontSize: 14,
    fontWeight: '700',
  },
  panelFooter: {
    color: '#557064',
    fontSize: 12,
  },
  formPanel: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
    backgroundColor: colors.surface,
  },
  formCard: {
    width: '100%',
    maxWidth: 440,
  },
  mobileBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 28,
  },
  mobileBrandIcon: {
    width: 43,
    height: 43,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paleBlue,
  },
  mobileBrandText: {
    marginLeft: 10,
    color: colors.navy,
    fontSize: 21,
    fontWeight: '900',
  },
  consoleBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.paleBlue,
  },
  consoleBadgeText: {
    marginLeft: 6,
    color: colors.primaryDark,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.65,
  },
  title: {
    marginTop: 18,
    color: colors.navy,
    fontSize: 29,
    lineHeight: 35,
    fontWeight: '900',
  },
  subtitle: {
    marginTop: 8,
    marginBottom: 25,
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 21,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 17,
    padding: 11,
    borderWidth: 1,
    borderColor: '#FFD1CC',
    borderRadius: 10,
    backgroundColor: colors.paleRed,
  },
  errorText: {
    flex: 1,
    marginLeft: 8,
    color: colors.danger,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '650',
  },
  label: {
    marginBottom: 7,
    color: colors.navy,
    fontSize: 13,
    fontWeight: '800',
  },
  inputWrap: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    backgroundColor: '#FBFDFF',
  },
  input: {
    flex: 1,
    minWidth: 0,
    marginHorizontal: 10,
    paddingVertical: 13,
    color: colors.navy,
    fontSize: 15,
    outlineStyle: 'none',
  },
  signInButton: {
    minHeight: 53,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    borderRadius: 11,
    backgroundColor: colors.primary,
    shadowColor: colors.primary,
    shadowOpacity: 0.24,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  signInButtonPressed: {
    backgroundColor: colors.primaryDark,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  signInText: {
    marginRight: 9,
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  securityNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 18,
    padding: 11,
    borderRadius: 10,
    backgroundColor: '#EFFAF4',
  },
  securityNoteText: {
    flex: 1,
    marginLeft: 8,
    color: '#37644D',
    fontSize: 12,
    lineHeight: 18,
  },
  voterLink: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 22,
    padding: 8,
  },
  voterLinkText: {
    marginLeft: 7,
    color: colors.primary,
    fontSize: 13,
    fontWeight: '800',
  },
  linkPressed: {
    opacity: 0.62,
  },
});
'@

$adminDashboardContent = @'
// AdminDashboardScreen.js - SecureVote administration overview

import React, { useCallback, useEffect, useState } from 'react';

import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import AsyncStorage from
  '@react-native-async-storage/async-storage';

import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

const API =
  Platform.OS === 'web'
    ? 'http://localhost:4000'
    : 'http://192.168.1.37:4000';

const colors = {
  background: '#F4F8FF',
  surface: '#FFFFFF',
  navy: '#102A43',
  primary: '#1769E8',
  primaryDark: '#0F56C6',
  textMuted: '#62748A',
  border: '#D7E2F0',
  paleBlue: '#EAF2FF',
  green: '#228B55',
  paleGreen: '#EAF8F0',
  orange: '#C96A13',
  paleOrange: '#FFF4E8',
  danger: '#B42318',
  paleRed: '#FFF0EE',
};

export default function AdminDashboardScreen({ navigation }) {
  const { width } = useWindowDimensions();
  const wide = width >= 820;

  const [profile, setProfile] = useState(null);
  const [elections, setElections] = useState([]);
  const [selectedElectionId, setSelectedElectionId] = useState(null);
  const [candidateData, setCandidateData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const clearAdminSession = useCallback(async () => {
    await AsyncStorage.multiRemove(['adminToken', 'adminProfile']);
    navigation.reset({
      index: 0,
      routes: [{ name: 'AdminLogin' }],
    });
  }, [navigation]);

  const authorizedRequest = useCallback(
    async (path) => {
      const token = await AsyncStorage.getItem('adminToken');

      if (!token) {
        await clearAdminSession();
        throw new Error('Administrator session not found.');
      }

      const response = await fetch(`${API}${path}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const body = await response.json().catch(() => ({}));

      if (response.status === 401 || response.status === 403) {
        await clearAdminSession();
        throw new Error('Your administrator session has expired.');
      }

      if (!response.ok) {
        throw new Error(body.error || 'Unable to load administrator data.');
      }

      return body;
    },
    [clearAdminSession]
  );

  const loadDashboard = useCallback(
    async (showRefresh = false) => {
      if (showRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError('');

      try {
        const [profileBody, electionBody] = await Promise.all([
          authorizedRequest('/api/admin/me'),
          authorizedRequest('/api/admin/elections'),
        ]);

        const normalizedElections = Array.isArray(electionBody)
          ? electionBody
          : electionBody
            ? [electionBody]
            : [];

        setProfile(profileBody);
        setElections(normalizedElections);

        const currentId = normalizedElections.some(
          (item) => item.id === selectedElectionId
        )
          ? selectedElectionId
          : normalizedElections[0]?.id;

        setSelectedElectionId(currentId || null);

        if (currentId) {
          const candidates = await authorizedRequest(
            `/api/admin/elections/${currentId}/candidates`
          );
          setCandidateData(candidates);
        } else {
          setCandidateData(null);
        }
      } catch (err) {
        if (!err.message.includes('session')) {
          setError(
            err.message === 'Network request failed'
              ? 'Cannot reach the SecureVote server. Confirm that the backend is running.'
              : err.message
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authorizedRequest, selectedElectionId]
  );

  useEffect(() => {
    loadDashboard();
  }, []);

  async function selectElection(id) {
    setSelectedElectionId(id);
    setError('');

    try {
      const candidates = await authorizedRequest(
        `/api/admin/elections/${id}/candidates`
      );
      setCandidateData(candidates);
    } catch (err) {
      if (!err.message.includes('session')) {
        setError(err.message);
      }
    }
  }

  const activeCount = elections.filter(
    (item) => item.status === 'ACTIVE'
  ).length;

  const totalCandidates = elections.reduce(
    (sum, item) => sum + Number(item.candidate_count || 0),
    0
  );

  const totalBallots = elections.reduce(
    (sum, item) => sum + Number(item.ballot_count || 0),
    0
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingPage}>
        <View style={styles.loadingIcon}>
          <Ionicons
            name="shield-checkmark"
            size={29}
            color={colors.primary}
          />
        </View>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Loading admin console…</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <View style={styles.topBarInner}>
          <View style={styles.brandRow}>
            <View style={styles.brandIcon}>
              <Ionicons
                name="shield-checkmark"
                size={23}
                color={colors.primary}
              />
            </View>
            <View>
              <Text style={styles.brandText}>SecureVote</Text>
              <Text style={styles.brandSubtext}>ADMIN CONSOLE</Text>
            </View>
          </View>

          <View style={styles.accountRow}>
            {wide && profile ? (
              <View style={styles.accountTextWrap}>
                <Text style={styles.accountName}>{profile.full_name}</Text>
                <Text style={styles.accountRole}>Election Administrator</Text>
              </View>
            ) : null}

            <Pressable
              style={({ pressed }) => [
                styles.logoutButton,
                pressed && styles.buttonPressed,
              ]}
              onPress={clearAdminSession}
              accessibilityRole="button"
            >
              <Ionicons
                name="log-out-outline"
                size={19}
                color={colors.danger}
              />
              {wide && <Text style={styles.logoutText}>Sign out</Text>}
            </Pressable>
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.pageContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadDashboard(true)}
            tintColor={colors.primary}
          />
        }
      >
        <View style={styles.contentInner}>
          <View style={[styles.hero, wide && styles.heroWide]}>
            <View style={styles.heroCopy}>
              <View style={styles.liveBadge}>
                <View style={styles.liveDot} />
                <Text style={styles.liveBadgeText}>SYSTEM CONNECTED</Text>
              </View>
              <Text style={styles.heroTitle}>Election Control Centre</Text>
              <Text style={styles.heroSubtitle}>
                Monitor election readiness, candidates and anonymous ballot
                activity from one secure workspace.
              </Text>
            </View>

            <View style={styles.heroShield}>
              <Ionicons
                name="lock-closed"
                size={34}
                color="#FFFFFF"
              />
            </View>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Ionicons
                name="alert-circle-outline"
                size={20}
                color={colors.danger}
              />
              <Text style={styles.errorText}>{error}</Text>
              <Pressable onPress={() => loadDashboard(true)}>
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : null}

          <View style={[styles.statsGrid, wide && styles.statsGridWide]}>
            <StatCard
              icon="file-tray-full-outline"
              label="Total elections"
              value={elections.length}
              tone="blue"
              wide={wide}
            />
            <StatCard
              icon="radio-button-on-outline"
              label="Active elections"
              value={activeCount}
              tone="green"
              wide={wide}
            />
            <StatCard
              icon="people-outline"
              label="Candidates"
              value={totalCandidates}
              tone="orange"
              wide={wide}
            />
            <StatCard
              icon="shield-checkmark-outline"
              label="Anonymous ballots"
              value={totalBallots}
              tone="navy"
              wide={wide}
            />
          </View>

          <View style={[styles.workspace, wide && styles.workspaceWide]}>
            <View style={[styles.card, styles.electionCard]}>
              <View style={styles.cardHeader}>
                <View>
                  <Text style={styles.cardEyebrow}>ELECTIONS</Text>
                  <Text style={styles.cardTitle}>Election overview</Text>
                </View>
                <Pressable
                  style={({ pressed }) => [
                    styles.refreshButton,
                    pressed && styles.buttonPressed,
                  ]}
                  onPress={() => loadDashboard(true)}
                  accessibilityRole="button"
                >
                  <Ionicons
                    name="refresh"
                    size={18}
                    color={colors.primary}
                  />
                </Pressable>
              </View>

              {elections.length === 0 ? (
                <EmptyState
                  icon="calendar-outline"
                  title="No elections created"
                  text="Created elections will appear here."
                />
              ) : (
                elections.map((election) => {
                  const selected = election.id === selectedElectionId;

                  return (
                    <Pressable
                      key={election.id}
                      style={({ pressed }) => [
                        styles.electionRow,
                        selected && styles.electionRowSelected,
                        pressed && styles.buttonPressed,
                      ]}
                      onPress={() => selectElection(election.id)}
                    >
                      <View style={styles.electionMain}>
                        <View style={styles.electionTitleRow}>
                          <Text
                            style={styles.electionTitle}
                            numberOfLines={2}
                          >
                            {election.title}
                          </Text>
                          <StatusBadge status={election.status} />
                        </View>

                        <View style={styles.locationRow}>
                          <Ionicons
                            name="location-outline"
                            size={15}
                            color={colors.textMuted}
                          />
                          <Text style={styles.locationText}>
                            {election.constituency}
                          </Text>
                        </View>

                        <View style={styles.miniStatsRow}>
                          <Text style={styles.miniStat}>
                            {election.candidate_count} candidates
                          </Text>
                          <View style={styles.miniDivider} />
                          <Text style={styles.miniStat}>
                            {election.ballot_count} ballots
                          </Text>
                        </View>
                      </View>

                      <Ionicons
                        name="chevron-forward"
                        size={20}
                        color={selected ? colors.primary : '#91A1B5'}
                      />
                    </Pressable>
                  );
                })
              )}
            </View>

            <View style={[styles.card, styles.candidateCard]}>
              <View style={styles.cardHeader}>
                <View>
                  <Text style={styles.cardEyebrow}>CANDIDATES</Text>
                  <Text style={styles.cardTitle}>
                    {candidateData?.election?.title || 'Select an election'}
                  </Text>
                </View>

                {candidateData?.candidates ? (
                  <View style={styles.countBadge}>
                    <Text style={styles.countBadgeText}>
                      {candidateData.candidates.length}
                    </Text>
                  </View>
                ) : null}
              </View>

              {!candidateData?.candidates?.length ? (
                <EmptyState
                  icon="people-outline"
                  title="No candidates to display"
                  text="Choose an election containing registered candidates."
                />
              ) : (
                candidateData.candidates.map((candidate, index) => (
                  <View
                    key={candidate.id}
                    style={[
                      styles.candidateRow,
                      index === candidateData.candidates.length - 1 &&
                        styles.lastCandidateRow,
                    ]}
                  >
                    <View style={styles.candidateAvatar}>
                      <Text style={styles.candidateInitial}>
                        {candidate.name.charAt(0).toUpperCase()}
                      </Text>
                    </View>

                    <View style={styles.candidateCopy}>
                      <Text style={styles.candidateName}>{candidate.name}</Text>
                      <Text style={styles.candidateParty}>{candidate.party}</Text>
                    </View>

                    <View style={styles.verifiedIcon}>
                      <Ionicons
                        name="checkmark"
                        size={15}
                        color={colors.green}
                      />
                    </View>
                  </View>
                ))
              )}
            </View>
          </View>

          <View style={styles.phaseNote}>
            <Ionicons
              name="construct-outline"
              size={19}
              color={colors.primary}
            />
            <Text style={styles.phaseNoteText}>
              Secure overview is active. Election creation and lifecycle
              controls will be added in the next verified step.
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function StatCard({ icon, label, value, tone, wide }) {
  const toneStyles = {
    blue: [styles.toneBlue, colors.primary],
    green: [styles.toneGreen, colors.green],
    orange: [styles.toneOrange, colors.orange],
    navy: [styles.toneNavy, colors.navy],
  };

  const [backgroundStyle, iconColor] = toneStyles[tone];

  return (
    <View style={[styles.statCard, wide && styles.statCardWide]}>
      <View style={[styles.statIcon, backgroundStyle]}>
        <Ionicons name={icon} size={22} color={iconColor} />
      </View>
      <View>
        <Text style={styles.statValue}>{value}</Text>
        <Text style={styles.statLabel}>{label}</Text>
      </View>
    </View>
  );
}

function StatusBadge({ status }) {
  const active = status === 'ACTIVE';
  const upcoming = status === 'UPCOMING';

  return (
    <View
      style={[
        styles.statusBadge,
        active
          ? styles.statusActive
          : upcoming
            ? styles.statusUpcoming
            : styles.statusClosed,
      ]}
    >
      <View
        style={[
          styles.statusDot,
          {
            backgroundColor: active
              ? colors.green
              : upcoming
                ? colors.orange
                : colors.danger,
          },
        ]}
      />
      <Text
        style={[
          styles.statusText,
          {
            color: active
              ? colors.green
              : upcoming
                ? colors.orange
                : colors.danger,
          },
        ]}
      >
        {status}
      </Text>
    </View>
  );
}

function EmptyState({ icon, title, text }) {
  return (
    <View style={styles.emptyState}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={25} color={colors.primary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loadingPage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  loadingIcon: {
    width: 58,
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    borderRadius: 18,
    backgroundColor: colors.paleBlue,
  },
  loadingText: {
    marginTop: 13,
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '700',
  },
  topBar: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  topBarInner: {
    width: '100%',
    maxWidth: 1180,
    minHeight: 70,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandIcon: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: colors.paleBlue,
  },
  brandText: {
    marginLeft: 10,
    color: colors.navy,
    fontSize: 19,
    fontWeight: '900',
  },
  brandSubtext: {
    marginLeft: 10,
    marginTop: 1,
    color: colors.textMuted,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  accountTextWrap: {
    alignItems: 'flex-end',
    marginRight: 13,
  },
  accountName: {
    color: colors.navy,
    fontSize: 13,
    fontWeight: '850',
  },
  accountRole: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 10,
  },
  logoutButton: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#F3C7C2',
    borderRadius: 10,
    backgroundColor: colors.paleRed,
  },
  logoutText: {
    marginLeft: 6,
    color: colors.danger,
    fontSize: 12,
    fontWeight: '850',
  },
  pageContent: {
    paddingHorizontal: 16,
    paddingVertical: 22,
  },
  contentInner: {
    width: '100%',
    maxWidth: 1180,
    alignSelf: 'center',
  },
  hero: {
    padding: 24,
    borderRadius: 18,
    backgroundColor: colors.navy,
    overflow: 'hidden',
  },
  heroWide: {
    minHeight: 190,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 35,
  },
  heroCopy: {
    flex: 1,
    maxWidth: 690,
  },
  liveBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  liveDot: {
    width: 7,
    height: 7,
    marginRight: 7,
    borderRadius: 4,
    backgroundColor: '#55D98D',
  },
  liveBadgeText: {
    color: '#DCEAFF',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  heroTitle: {
    marginTop: 17,
    color: '#FFFFFF',
    fontSize: 29,
    lineHeight: 35,
    fontWeight: '900',
  },
  heroSubtitle: {
    marginTop: 9,
    color: '#C7D6E8',
    fontSize: 14,
    lineHeight: 22,
  },
  heroShield: {
    width: 78,
    height: 78,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 30,
    borderRadius: 24,
    backgroundColor: colors.primary,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FFD1CC',
    borderRadius: 11,
    backgroundColor: colors.paleRed,
  },
  errorText: {
    flex: 1,
    marginLeft: 8,
    color: colors.danger,
    fontSize: 13,
  },
  retryText: {
    marginLeft: 10,
    color: colors.danger,
    fontSize: 12,
    fontWeight: '900',
  },
  statsGrid: {
    marginTop: 16,
  },
  statsGridWide: {
    flexDirection: 'row',
    marginHorizontal: -6,
  },
  statCard: {
    minHeight: 94,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    padding: 17,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    backgroundColor: colors.surface,
  },
  statCardWide: {
    flex: 1,
    marginHorizontal: 6,
  },
  statIcon: {
    width: 45,
    height: 45,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 13,
    borderRadius: 13,
  },
  toneBlue: {
    backgroundColor: colors.paleBlue,
  },
  toneGreen: {
    backgroundColor: colors.paleGreen,
  },
  toneOrange: {
    backgroundColor: colors.paleOrange,
  },
  toneNavy: {
    backgroundColor: '#E8EEF5',
  },
  statValue: {
    color: colors.navy,
    fontSize: 23,
    fontWeight: '900',
  },
  statLabel: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },
  workspace: {
    marginTop: 4,
  },
  workspaceWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginHorizontal: -7,
  },
  card: {
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 17,
    backgroundColor: colors.surface,
  },
  electionCard: {
    flex: 1.05,
    marginHorizontal: 7,
    marginBottom: 14,
  },
  candidateCard: {
    flex: 0.95,
    marginHorizontal: 7,
    marginBottom: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 17,
  },
  cardEyebrow: {
    color: colors.primary,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  cardTitle: {
    marginTop: 4,
    color: colors.navy,
    fontSize: 18,
    fontWeight: '900',
  },
  refreshButton: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: colors.paleBlue,
  },
  buttonPressed: {
    opacity: 0.62,
  },
  electionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    backgroundColor: '#FBFDFF',
  },
  electionRowSelected: {
    borderColor: colors.primary,
    backgroundColor: '#F2F7FF',
  },
  electionMain: {
    flex: 1,
    marginRight: 10,
  },
  electionTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  electionTitle: {
    flex: 1,
    marginRight: 8,
    color: colors.navy,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '850',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 7,
  },
  locationText: {
    marginLeft: 5,
    color: colors.textMuted,
    fontSize: 11,
  },
  miniStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 9,
  },
  miniStat: {
    color: '#4A6077',
    fontSize: 10,
    fontWeight: '750',
  },
  miniDivider: {
    width: 3,
    height: 3,
    marginHorizontal: 8,
    borderRadius: 2,
    backgroundColor: '#9DABBB',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusActive: {
    backgroundColor: colors.paleGreen,
  },
  statusUpcoming: {
    backgroundColor: colors.paleOrange,
  },
  statusClosed: {
    backgroundColor: colors.paleRed,
  },
  statusDot: {
    width: 6,
    height: 6,
    marginRight: 5,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.45,
  },
  countBadge: {
    minWidth: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: colors.paleBlue,
  },
  countBadgeText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '900',
  },
  candidateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: '#E9EFF6',
  },
  lastCandidateRow: {
    borderBottomWidth: 0,
  },
  candidateAvatar: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: colors.paleBlue,
  },
  candidateInitial: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: '900',
  },
  candidateCopy: {
    flex: 1,
    marginHorizontal: 11,
  },
  candidateName: {
    color: colors.navy,
    fontSize: 13,
    fontWeight: '850',
  },
  candidateParty: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 11,
  },
  verifiedIcon: {
    width: 27,
    height: 27,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: colors.paleGreen,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 35,
    paddingHorizontal: 15,
  },
  emptyIcon: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    backgroundColor: colors.paleBlue,
  },
  emptyTitle: {
    marginTop: 13,
    color: colors.navy,
    fontSize: 14,
    fontWeight: '850',
  },
  emptyText: {
    marginTop: 5,
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
  },
  phaseNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 2,
    padding: 13,
    borderRadius: 12,
    backgroundColor: colors.paleBlue,
  },
  phaseNoteText: {
    flex: 1,
    marginLeft: 9,
    color: '#3D5F85',
    fontSize: 12,
    lineHeight: 18,
  },
});
'@

Write-Utf8NoBom -Path $adminLoginPath -Content $adminLoginContent
Write-Utf8NoBom -Path $adminDashboardPath -Content $adminDashboardContent

$appContent = [System.IO.File]::ReadAllText($appPath)

if ($appContent -notmatch "AdminLoginScreen") {
  $adminImports = @'


import AdminLoginScreen from
  './src/screens/AdminLoginScreen';

import AdminDashboardScreen from
  './src/screens/AdminDashboardScreen';
'@

  $appContent = Insert-AfterRegex `
    -Content $appContent `
    -Pattern 'import\s+ResultsScreen\s+from\s+[''"]\./src/screens/ResultsScreen[''"];' `
    -Addition $adminImports `
    -Label 'the ResultsScreen import in App.js'
}

if ($appContent -notmatch 'name="AdminLogin"') {
  $adminRoutes = @'
        <Stack.Screen
          name="AdminLogin"
          component={AdminLoginScreen}
          options={{
            headerShown: false,
          }}
        />

        <Stack.Screen
          name="AdminDashboard"
          component={AdminDashboardScreen}
          options={{
            headerShown: false,
            gestureEnabled: false,
          }}
        />

'@

  $appContent = Insert-BeforeLiteral `
    -Content $appContent `
    -Needle '      </Stack.Navigator>' `
    -Addition $adminRoutes `
    -Label 'the Stack.Navigator closing tag in App.js'
}

$loginContent = [System.IO.File]::ReadAllText($loginPath)

if ($loginContent -notmatch "navigation\.navigate\(\s*'AdminLogin'") {
  $adminLink = @'


                  <Pressable
                    style={({ pressed }) => [
                      styles.adminAccessLink,
                      pressed &&
                        styles.adminAccessLinkPressed,
                    ]}
                    onPress={() =>
                      navigation.navigate(
                        'AdminLogin'
                      )
                    }
                    accessibilityRole="button"
                  >
                    <Ionicons
                      name="lock-closed-outline"
                      size={16}
                      color="#62748A"
                    />

                    <Text
                      style={
                        styles.adminAccessText
                      }
                    >
                      Election Administrator
                    </Text>

                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color="#8A9AAF"
                    />
                  </Pressable>
'@

  $loginContent = Insert-AfterRegex `
    -Content $loginContent `
    -Pattern "(?s)<Pressable\s+style=\{\(\{ pressed \}\) => \[\s*styles\.createButton,.*?</Pressable>" `
    -Addition $adminLink `
    -Label 'the Create Voter Account button in LoginScreen.js'
}

if ($loginContent -notmatch 'adminAccessLink:') {
  $adminStyles = @'
  adminAccessLink: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },

  adminAccessLinkPressed: {
    opacity: 0.62,
  },

  adminAccessText: {
    marginHorizontal: 7,
    color: '#62748A',
    fontSize: 12,
    fontWeight: '750',
  },

'@

  $loginContent = Insert-BeforeLiteral `
    -Content $loginContent `
    -Needle '  errorMessage: {' `
    -Addition $adminStyles `
    -Label 'the errorMessage style in LoginScreen.js'
}

Write-Utf8NoBom -Path $appPath -Content $appContent
Write-Utf8NoBom -Path $loginPath -Content $loginContent

$checks = [ordered]@{
  AdminLoginScreen = Test-Path $adminLoginPath
  AdminDashboardScreen = Test-Path $adminDashboardPath
  AppImport = $appContent -match 'AdminLoginScreen'
  AdminLoginRoute = $appContent -match 'name="AdminLogin"'
  AdminDashboardRoute = $appContent -match 'name="AdminDashboard"'
  VoterLoginAdminLink = $loginContent -match "navigation\.navigate\(\s*'AdminLogin'"
}

[pscustomobject]$checks | Format-List

if ($checks.Values -contains $false) {
  throw 'One or more admin frontend checks failed.'
}

Write-Host 'SecureVote admin frontend step 1 installed successfully.' -ForegroundColor Green
