$ErrorActionPreference = 'Stop'

# SecureVote Admin Election Management - Step 4 installer
# Connects the protected election and candidate routes to the admin console.

$frontendPath = 'C:\dev\voting-app'
$appPath = Join-Path $frontendPath 'App.js'
$dashboardPath = Join-Path $frontendPath 'src\screens\AdminDashboardScreen.js'
$managementScreenPath = Join-Path $frontendPath (
  'src\screens\AdminElectionManagementScreen.js'
)
$backupRoot = 'C:\dev\securevote-backups'
$backupPath = Join-Path $backupRoot (
  'admin-election-step4-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
)

function Write-Utf8NoBom {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Path,

    [Parameter(Mandatory = $true)]
    [string]$Content
  )

  $utf8 = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $Content, $utf8)
}

function Normalize-Lf {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Text
  )

  return [regex]::Replace($Text, "\r\n?", "`n")
}

function Replace-Required {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Text,

    [Parameter(Mandatory = $true)]
    [string]$OldText,

    [Parameter(Mandatory = $true)]
    [string]$NewText,

    [Parameter(Mandatory = $true)]
    [string]$Label
  )

  $oldNormalized = Normalize-Lf $OldText
  $newNormalized = Normalize-Lf $NewText

  if (-not $Text.Contains($oldNormalized)) {
    throw "Required code marker was not found: $Label"
  }

  return $Text.Replace($oldNormalized, $newNormalized)
}

$requiredPaths = @(
  $appPath,
  $dashboardPath
)

foreach ($requiredPath in $requiredPaths) {
  if (-not (Test-Path -LiteralPath $requiredPath -PathType Leaf)) {
    throw "Required project file was not found: $requiredPath"
  }
}

if (Test-Path -LiteralPath $managementScreenPath) {
  throw (
    'AdminElectionManagementScreen.js already exists. ' +
    'Step 4 was stopped to avoid overwriting an existing file.'
  )
}

$appSource = Normalize-Lf ([System.IO.File]::ReadAllText($appPath))
$dashboardSource = Normalize-Lf (
  [System.IO.File]::ReadAllText($dashboardPath)
)

if (
  $appSource.Contains('AdminElectionManagementScreen') -or
  $dashboardSource.Contains(
    "navigation.navigate('AdminElectionManagement')"
  )
) {
  throw (
    'Step 4 appears to be fully or partially installed already. ' +
    'No files were changed.'
  )
}

if (
  -not $appSource.Contains('AdminAuditReportsScreen') -or
  -not $dashboardSource.Contains(
    "navigation.navigate('AdminAuditReports')"
  )
) {
  throw (
    'SecureVote Audit & Reports Step 3 was not detected. ' +
    'Install and verify Step 3 before running Step 4.'
  )
}

New-Item -ItemType Directory -Path $backupPath -Force | Out-Null
Copy-Item -LiteralPath $appPath -Destination $backupPath
Copy-Item -LiteralPath $dashboardPath -Destination $backupPath

$appSource = Replace-Required `
  -Text $appSource `
  -OldText (@'
import AdminAuditReportsScreen from
  './src/screens/AdminAuditReportsScreen';
'@
  ) `
  -NewText (@'
import AdminAuditReportsScreen from
  './src/screens/AdminAuditReportsScreen';

import AdminElectionManagementScreen from
  './src/screens/AdminElectionManagementScreen';
'@
  ) `
  -Label 'election management screen import'

$appSource = Replace-Required `
  -Text $appSource `
  -OldText (@'
        <Stack.Screen
          name="AdminAuditReports"
          component={AdminAuditReportsScreen}
          options={{
            headerShown: false,
          }}
        />
'@
  ) `
  -NewText (@'
        <Stack.Screen
          name="AdminAuditReports"
          component={AdminAuditReportsScreen}
          options={{
            headerShown: false,
          }}
        />

        <Stack.Screen
          name="AdminElectionManagement"
          component={AdminElectionManagementScreen}
          options={{
            headerShown: false,
          }}
        />
'@
  ) `
  -Label 'election management navigation route'

$dashboardSource = Replace-Required `
  -Text $dashboardSource `
  -OldText (@'
  function openWorkspace(label) {
    if (label === 'Audit & Reports') {
      navigation.navigate('AdminAuditReports');
      return;
    }

    setNotice(
      label +
        ' will be connected as a separate protected workspace. This integrity overview remains read-only.'
    );
  }
'@
  ) `
  -NewText (@'
  function openWorkspace(label) {
    if (label === 'Elections' || label === 'Candidates') {
      navigation.navigate('AdminElectionManagement');
      return;
    }

    if (label === 'Audit & Reports') {
      navigation.navigate('AdminAuditReports');
      return;
    }

    setNotice(
      label +
        ' will be connected as a separate protected workspace. This integrity overview remains read-only.'
    );
  }
'@
  ) `
  -Label 'election management workspace navigation'

$managementScreenSource = @'
// AdminElectionManagementScreen.js - protected election management workspace

import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  Platform,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

const API = Platform.OS === 'web'
  ? 'http://localhost:4000'
  : 'http://192.168.1.37:4000';

const colors = {
  background: '#FFFDF8',
  surface: '#FFFFFF',
  navy: '#102A43',
  textMuted: '#62748A',
  border: '#D7E1EE',
  primary: '#1769E8',
  primaryDark: '#0F56C6',
  paleBlue: '#EAF2FF',
  green: '#168847',
  paleGreen: '#EFF9F0',
  orange: '#F58A2A',
  paleOrange: '#FFF4E8',
  danger: '#B42318',
  paleRed: '#FFF0EE',
};

const statusColors = {
  UPCOMING: {
    background: colors.paleOrange,
    foreground: '#B54708',
  },
  ACTIVE: {
    background: colors.paleGreen,
    foreground: colors.green,
  },
  CLOSED: {
    background: '#EEF2F6',
    foreground: '#526478',
  },
};

function formatDate(value) {
  if (!value) {
    return 'Not available';
  }

  const parsed = new Date(value.replace(' ', 'T') + 'Z');

  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return parsed.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function StatusBadge({ status }) {
  const palette = statusColors[status] || statusColors.CLOSED;

  return (
    <View
      style={[
        styles.statusBadge,
        { backgroundColor: palette.background },
      ]}
    >
      <View
        style={[
          styles.statusDot,
          { backgroundColor: palette.foreground },
        ]}
      />
      <Text
        style={[
          styles.statusText,
          { color: palette.foreground },
        ]}
      >
        {status}
      </Text>
    </View>
  );
}

function Metric({ icon, value, label, tone = 'blue' }) {
  const toneStyle = tone === 'green'
    ? styles.metricIconGreen
    : tone === 'orange'
      ? styles.metricIconOrange
      : styles.metricIconBlue;

  return (
    <View style={styles.metricCard}>
      <View style={[styles.metricIcon, toneStyle]}>
        <Ionicons
          name={icon}
          size={19}
          color={
            tone === 'green'
              ? colors.green
              : tone === 'orange'
                ? colors.orange
                : colors.primary
          }
        />
      </View>
      <View style={styles.metricCopy}>
        <Text style={styles.metricValue}>{value}</Text>
        <Text style={styles.metricLabel}>{label}</Text>
      </View>
    </View>
  );
}

export default function AdminElectionManagementScreen({ navigation }) {
  const { width } = useWindowDimensions();
  const compact = width < 900;
  const narrow = width < 620;

  const [profile, setProfile] = useState(null);
  const [elections, setElections] = useState([]);
  const [selectedElectionId, setSelectedElectionId] = useState(null);
  const [candidateData, setCandidateData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingStatus, setPendingStatus] = useState('');
  const [title, setTitle] = useState('');
  const [constituency, setConstituency] = useState('');
  const [candidateName, setCandidateName] = useState('');
  const [candidateParty, setCandidateParty] = useState('');

  const isAdmin = profile?.role === 'ELECTION_ADMIN';

  const selectedElection = useMemo(
    () => elections.find(
      (election) => election.id === selectedElectionId
    ) || null,
    [elections, selectedElectionId]
  );

  const totals = useMemo(() => ({
    all: elections.length,
    upcoming: elections.filter(
      (election) => election.status === 'UPCOMING'
    ).length,
    active: elections.filter(
      (election) => election.status === 'ACTIVE'
    ).length,
  }), [elections]);

  const clearSession = useCallback(async () => {
    await AsyncStorage.multiRemove([
      'adminAccessToken',
      'adminProfile',
    ]);

    navigation.reset({
      index: 0,
      routes: [{ name: 'AdminLogin' }],
    });
  }, [navigation]);

  const authorizedRequest = useCallback(async (
    path,
    options = {}
  ) => {
    const token = await AsyncStorage.getItem('adminAccessToken');

    if (!token) {
      await clearSession();
      throw new Error('Administrator session expired.');
    }

    const response = await fetch(API + path, {
      ...options,
      headers: {
        Accept: 'application/json',
        Authorization: 'Bearer ' + token,
        ...(options.body
          ? { 'Content-Type': 'application/json' }
          : {}),
        ...(options.headers || {}),
      },
    });

    const body = await response.json().catch(() => ({}));

    if (response.status === 401 || response.status === 403) {
      await clearSession();
      throw new Error(
        body.error || 'Administrator authorization failed.'
      );
    }

    if (!response.ok) {
      throw new Error(
        body.error || 'The protected request could not be completed.'
      );
    }

    return body;
  }, [clearSession]);

  const loadWorkspace = useCallback(async ({
    refresh = false,
    preferredElectionId = null,
  } = {}) => {
    if (refresh) {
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

      const nextElections = Array.isArray(electionBody)
        ? electionBody
        : [];
      setProfile(profileBody);
      setElections(nextElections);

      setSelectedElectionId((currentId) => {
        const preferred = preferredElectionId || currentId;
        const preferredExists = nextElections.some(
          (election) => election.id === preferred
        );

        if (preferredExists) {
          return preferred;
        }

        const active = nextElections.find(
          (election) => election.status === 'ACTIVE'
        );
        const upcoming = nextElections.find(
          (election) => election.status === 'UPCOMING'
        );

        return active?.id || upcoming?.id || nextElections[0]?.id || null;
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [authorizedRequest]);

  const loadCandidates = useCallback(async (electionId) => {
    if (!electionId) {
      setCandidateData(null);
      return;
    }

    setCandidatesLoading(true);
    setError('');

    try {
      const body = await authorizedRequest(
        '/api/admin/elections/' + electionId + '/candidates'
      );
      setCandidateData(body);
    } catch (err) {
      setError(err.message);
      setCandidateData(null);
    } finally {
      setCandidatesLoading(false);
    }
  }, [authorizedRequest]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    setCandidateName('');
    setCandidateParty('');
    setPendingStatus('');
    loadCandidates(selectedElectionId);
  }, [loadCandidates, selectedElectionId]);

  async function createElection() {
    const cleanedTitle = title.trim();
    const cleanedConstituency = constituency.trim();

    if (cleanedTitle.length < 3 || cleanedConstituency.length < 2) {
      setError(
        'Enter an election title and constituency before creating it.'
      );
      return;
    }

    setBusyAction('create-election');
    setError('');
    setNotice('');

    try {
      const body = await authorizedRequest('/api/admin/elections', {
        method: 'POST',
        body: JSON.stringify({
          title: cleanedTitle,
          constituency: cleanedConstituency,
        }),
      });

      setTitle('');
      setConstituency('');
      setNotice(
        'Upcoming election created. Add at least two candidates before activation.'
      );
      await loadWorkspace({
        refresh: true,
        preferredElectionId: body.election.id,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction('');
    }
  }

  async function addCandidate() {
    if (!selectedElection) {
      return;
    }

    const cleanedName = candidateName.trim();
    const cleanedParty = candidateParty.trim();

    if (cleanedName.length < 2 || cleanedParty.length < 2) {
      setError('Enter the candidate name and party.');
      return;
    }

    setBusyAction('add-candidate');
    setError('');
    setNotice('');

    try {
      await authorizedRequest(
        '/api/admin/elections/' + selectedElection.id + '/candidates',
        {
          method: 'POST',
          body: JSON.stringify({
            name: cleanedName,
            party: cleanedParty,
          }),
        }
      );

      setCandidateName('');
      setCandidateParty('');
      setNotice('Candidate added to the upcoming election.');
      await loadWorkspace({
        refresh: true,
        preferredElectionId: selectedElection.id,
      });
      await loadCandidates(selectedElection.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction('');
    }
  }

  async function confirmStatusChange() {
    if (!selectedElection || !pendingStatus) {
      return;
    }

    const nextStatus = pendingStatus;
    setBusyAction('status-change');
    setError('');
    setNotice('');

    try {
      await authorizedRequest(
        '/api/admin/elections/' + selectedElection.id + '/status',
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        }
      );

      setPendingStatus('');
      setNotice(
        nextStatus === 'ACTIVE'
          ? 'Election activated. Candidate changes are now locked.'
          : 'Election securely closed. Its status cannot be reopened.'
      );
      await loadWorkspace({
        refresh: true,
        preferredElectionId: selectedElection.id,
      });
      await loadCandidates(selectedElection.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction('');
    }
  }

  const candidateCount = selectedElection?.candidate_count || 0;
  const nextStatus = selectedElection?.status === 'UPCOMING'
    ? 'ACTIVE'
    : selectedElection?.status === 'ACTIVE'
      ? 'CLOSED'
      : '';

  const statusDisabled =
    !isAdmin ||
    !nextStatus ||
    busyAction !== '' ||
    (nextStatus === 'ACTIVE' && candidateCount < 2);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingPage}>
          <View style={styles.loadingShield}>
            <Ionicons
              name="shield-checkmark-outline"
              size={28}
              color={colors.primary}
            />
          </View>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingTitle}>
            Loading election management
          </Text>
          <Text style={styles.loadingText}>
            Verifying the protected administrator session.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <View style={styles.brand}>
          <View style={styles.brandShield}>
            <Ionicons
              name="shield-checkmark"
              size={20}
              color={colors.primary}
            />
          </View>
          <View>
            <Text style={styles.brandName}>SecureVote</Text>
            <Text style={styles.brandSub}>ELECTION MANAGEMENT</Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          {!narrow && profile && (
            <View style={styles.accountBlock}>
              <Text style={styles.accountName} numberOfLines={1}>
                {profile.full_name || profile.email}
              </Text>
              <Text style={styles.accountRole}>
                {profile.role === 'AUDITOR'
                  ? 'Security Auditor'
                  : 'Election Administrator'}
              </Text>
            </View>
          )}

          <Pressable
            onPress={() => navigation.navigate('AdminDashboard')}
            style={({ pressed }) => [
              styles.headerButton,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name="arrow-back-outline"
              size={17}
              color={colors.primary}
            />
            {!narrow && (
              <Text style={styles.headerButtonText}>Overview</Text>
            )}
          </Pressable>

          <Pressable
            onPress={clearSession}
            style={({ pressed }) => [
              styles.headerButton,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name="log-out-outline"
              size={17}
              color={colors.primary}
            />
            {!narrow && (
              <Text style={styles.headerButtonText}>Sign out</Text>
            )}
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.page}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.content}>
          <View style={[
            styles.titleRow,
            narrow && styles.titleRowNarrow,
          ]}>
            <View style={styles.titleCopy}>
              <Text style={styles.pageTitle}>Election Management</Text>
              <Text style={styles.pageSubtitle}>
                Prepare candidates, activate voting, and close elections through protected transitions.
              </Text>
            </View>

            <Pressable
              disabled={refreshing}
              onPress={() => loadWorkspace({ refresh: true })}
              style={({ pressed }) => [
                styles.primaryButton,
                (pressed || refreshing) && styles.pressed,
              ]}
            >
              {refreshing ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Ionicons
                  name="refresh-outline"
                  size={18}
                  color="#FFFFFF"
                />
              )}
              <Text style={styles.primaryButtonText}>Refresh</Text>
            </Pressable>
          </View>

          {!isAdmin && (
            <View style={styles.readOnlyBanner}>
              <Ionicons
                name="eye-outline"
                size={21}
                color={colors.primary}
              />
              <View style={styles.bannerCopy}>
                <Text style={styles.bannerTitle}>Auditor read-only access</Text>
                <Text style={styles.bannerText}>
                  You can review elections and candidates, but only an election administrator can make changes.
                </Text>
              </View>
            </View>
          )}

          {!!error && (
            <View style={styles.errorBanner}>
              <Ionicons
                name="alert-circle-outline"
                size={20}
                color={colors.danger}
              />
              <Text style={styles.errorText}>{error}</Text>
              <Pressable onPress={() => setError('')}>
                <Text style={styles.dismissError}>Dismiss</Text>
              </Pressable>
            </View>
          )}

          {!!notice && (
            <View style={styles.successBanner}>
              <Ionicons
                name="checkmark-circle-outline"
                size={20}
                color={colors.green}
              />
              <Text style={styles.successText}>{notice}</Text>
              <Pressable onPress={() => setNotice('')}>
                <Text style={styles.dismissSuccess}>Dismiss</Text>
              </Pressable>
            </View>
          )}

          <View style={[
            styles.metrics,
            narrow && styles.metricsNarrow,
          ]}>
            <Metric
              icon="file-tray-full-outline"
              value={totals.all}
              label="Total elections"
            />
            <Metric
              icon="time-outline"
              value={totals.upcoming}
              label="Upcoming"
              tone="orange"
            />
            <Metric
              icon="radio-button-on-outline"
              value={totals.active}
              label="Active"
              tone="green"
            />
          </View>

          <View style={[
            styles.workspace,
            compact && styles.workspaceCompact,
          ]}>
            <View style={[
              styles.leftColumn,
              compact && styles.leftColumnCompact,
            ]}>
              {isAdmin && (
                <View style={styles.card}>
                  <View style={styles.cardHeadingRow}>
                    <View style={styles.sectionIconBlue}>
                      <Ionicons
                        name="add-outline"
                        size={21}
                        color={colors.primary}
                      />
                    </View>
                    <View style={styles.cardHeadingCopy}>
                      <Text style={styles.cardTitle}>Create election</Text>
                      <Text style={styles.cardSubtitle}>
                        New elections begin in Upcoming status.
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.fieldLabel}>Election title</Text>
                  <TextInput
                    value={title}
                    onChangeText={setTitle}
                    placeholder="Example: Municipal Election 2027"
                    placeholderTextColor="#8A9AB0"
                    style={styles.input}
                    maxLength={150}
                  />

                  <Text style={styles.fieldLabel}>Constituency</Text>
                  <TextInput
                    value={constituency}
                    onChangeText={setConstituency}
                    placeholder="Example: Mumbai Central"
                    placeholderTextColor="#8A9AB0"
                    style={styles.input}
                    maxLength={100}
                  />

                  <Pressable
                    disabled={busyAction !== ''}
                    onPress={createElection}
                    style={({ pressed }) => [
                      styles.fullPrimaryButton,
                      (pressed || busyAction !== '') && styles.pressed,
                    ]}
                  >
                    {busyAction === 'create-election' ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Ionicons
                        name="add-circle-outline"
                        size={19}
                        color="#FFFFFF"
                      />
                    )}
                    <Text style={styles.primaryButtonText}>
                      Create upcoming election
                    </Text>
                  </Pressable>
                </View>
              )}

              <View style={styles.listSection}>
                <View style={styles.listHeadingRow}>
                  <View>
                    <Text style={styles.cardTitle}>Election records</Text>
                    <Text style={styles.cardSubtitle}>
                      Select one to manage its candidates and status.
                    </Text>
                  </View>
                  <Text style={styles.recordCount}>
                    {elections.length} shown
                  </Text>
                </View>

                {elections.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <Ionicons
                      name="file-tray-outline"
                      size={25}
                      color={colors.textMuted}
                    />
                    <Text style={styles.emptyTitle}>No elections yet</Text>
                    <Text style={styles.emptyText}>
                      Create the first upcoming election to begin preparation.
                    </Text>
                  </View>
                ) : elections.map((election) => {
                  const selected = election.id === selectedElectionId;

                  return (
                    <Pressable
                      key={election.id}
                      onPress={() => setSelectedElectionId(election.id)}
                      style={({ pressed }) => [
                        styles.electionItem,
                        selected && styles.electionItemSelected,
                        pressed && styles.pressed,
                      ]}
                    >
                      <View style={styles.electionItemTop}>
                        <Text
                          style={styles.electionItemTitle}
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
                        <Text style={styles.locationText} numberOfLines={1}>
                          {election.constituency}
                        </Text>
                      </View>
                      <View style={styles.itemStats}>
                        <Text style={styles.itemStat}>
                          {election.candidate_count} candidates
                        </Text>
                        <View style={styles.smallDivider} />
                        <Text style={styles.itemStat}>
                          {election.ballot_count} ballots
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.rightColumn}>
              {!selectedElection ? (
                <View style={styles.detailEmpty}>
                  <View style={styles.largeIconBlue}>
                    <Ionicons
                      name="file-tray-full-outline"
                      size={28}
                      color={colors.primary}
                    />
                  </View>
                  <Text style={styles.detailEmptyTitle}>
                    Select an election
                  </Text>
                  <Text style={styles.detailEmptyText}>
                    Election information and candidate controls will appear here.
                  </Text>
                </View>
              ) : (
                <>
                  <View style={styles.card}>
                    <View style={styles.detailHeading}>
                      <View style={styles.detailTitleCopy}>
                        <Text style={styles.eyebrow}>SELECTED ELECTION</Text>
                        <Text style={styles.detailTitle}>
                          {selectedElection.title}
                        </Text>
                        <View style={styles.locationRow}>
                          <Ionicons
                            name="location-outline"
                            size={16}
                            color={colors.textMuted}
                          />
                          <Text style={styles.locationText}>
                            {selectedElection.constituency}
                          </Text>
                        </View>
                      </View>
                      <StatusBadge status={selectedElection.status} />
                    </View>

                    <View style={[
                      styles.detailStats,
                      narrow && styles.detailStatsNarrow,
                    ]}>
                      <View style={styles.detailStat}>
                        <Text style={styles.detailStatValue}>
                          {selectedElection.candidate_count}
                        </Text>
                        <Text style={styles.detailStatLabel}>Candidates</Text>
                      </View>
                      <View style={styles.detailStat}>
                        <Text style={styles.detailStatValue}>
                          {selectedElection.ballot_count}
                        </Text>
                        <Text style={styles.detailStatLabel}>
                          Anonymous ballots
                        </Text>
                      </View>
                      <View style={styles.detailStatWide}>
                        <Text style={styles.detailStatDate}>
                          {formatDate(selectedElection.created_at)}
                        </Text>
                        <Text style={styles.detailStatLabel}>Created</Text>
                      </View>
                    </View>

                    {nextStatus && isAdmin && (
                      <View style={styles.transitionBox}>
                        <View style={styles.transitionCopy}>
                          <Text style={styles.transitionTitle}>
                            {nextStatus === 'ACTIVE'
                              ? 'Ready to activate?'
                              : 'Ready to close voting?'}
                          </Text>
                          <Text style={styles.transitionText}>
                            {nextStatus === 'ACTIVE'
                              ? candidateCount < 2
                                ? 'Add at least two candidates before activation.'
                                : 'Activation locks the candidate list and opens voting.'
                              : 'Closing locks voting and cannot be reversed from this console.'}
                          </Text>
                        </View>
                        <Pressable
                          disabled={statusDisabled}
                          onPress={() => setPendingStatus(nextStatus)}
                          style={({ pressed }) => [
                            nextStatus === 'CLOSED'
                              ? styles.outlineDangerButton
                              : styles.outlineGreenButton,
                            statusDisabled && styles.disabledButton,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Ionicons
                            name={
                              nextStatus === 'ACTIVE'
                                ? 'play-circle-outline'
                                : 'lock-closed-outline'
                            }
                            size={18}
                            color={
                              statusDisabled
                                ? colors.textMuted
                                : nextStatus === 'ACTIVE'
                                  ? colors.green
                                  : colors.danger
                            }
                          />
                          <Text style={[
                            styles.transitionButtonText,
                            {
                              color: statusDisabled
                                ? colors.textMuted
                                : nextStatus === 'ACTIVE'
                                  ? colors.green
                                  : colors.danger,
                            },
                          ]}>
                            {nextStatus === 'ACTIVE'
                              ? 'Activate election'
                              : 'Close election'}
                          </Text>
                        </Pressable>
                      </View>
                    )}

                    {!!pendingStatus && (
                      <View style={
                        pendingStatus === 'CLOSED'
                          ? styles.confirmDanger
                          : styles.confirmGreen
                      }>
                        <View style={styles.confirmCopy}>
                          <Text style={styles.confirmTitle}>
                            Confirm {pendingStatus.toLowerCase()} transition
                          </Text>
                          <Text style={styles.confirmText}>
                            This protected change is permanent and will be recorded in Audit & Reports.
                          </Text>
                        </View>
                        <View style={styles.confirmActions}>
                          <Pressable
                            disabled={busyAction !== ''}
                            onPress={() => setPendingStatus('')}
                            style={styles.cancelButton}
                          >
                            <Text style={styles.cancelButtonText}>Cancel</Text>
                          </Pressable>
                          <Pressable
                            disabled={busyAction !== ''}
                            onPress={confirmStatusChange}
                            style={({ pressed }) => [
                              styles.confirmButton,
                              pendingStatus === 'CLOSED'
                                ? styles.confirmButtonDanger
                                : styles.confirmButtonGreen,
                              pressed && styles.pressed,
                            ]}
                          >
                            {busyAction === 'status-change' && (
                              <ActivityIndicator color="#FFFFFF" />
                            )}
                            <Text style={styles.confirmButtonText}>
                              Confirm transition
                            </Text>
                          </Pressable>
                        </View>
                      </View>
                    )}
                  </View>

                  <View style={styles.card}>
                    <View style={styles.cardHeadingRow}>
                      <View style={styles.sectionIconGreen}>
                        <Ionicons
                          name="people-outline"
                          size={21}
                          color={colors.green}
                        />
                      </View>
                      <View style={styles.cardHeadingCopy}>
                        <Text style={styles.cardTitle}>Candidates</Text>
                        <Text style={styles.cardSubtitle}>
                          Candidate changes are allowed only while Upcoming.
                        </Text>
                      </View>
                    </View>

                    {candidatesLoading ? (
                      <View style={styles.inlineLoading}>
                        <ActivityIndicator color={colors.primary} />
                        <Text style={styles.inlineLoadingText}>
                          Loading candidates...
                        </Text>
                      </View>
                    ) : (candidateData?.candidates || []).length === 0 ? (
                      <View style={styles.candidateEmpty}>
                        <Text style={styles.candidateEmptyTitle}>
                          No candidates added
                        </Text>
                        <Text style={styles.candidateEmptyText}>
                          Add at least two verified candidates before activating this election.
                        </Text>
                      </View>
                    ) : (
                      <View style={styles.candidateList}>
                        {(candidateData?.candidates || []).map(
                          (candidate, index) => (
                            <View key={candidate.id} style={styles.candidateRow}>
                              <View style={styles.candidateNumber}>
                                <Text style={styles.candidateNumberText}>
                                  {index + 1}
                                </Text>
                              </View>
                              <View style={styles.candidateCopy}>
                                <Text style={styles.candidateName}>
                                  {candidate.name}
                                </Text>
                                <Text style={styles.candidateParty}>
                                  {candidate.party}
                                </Text>
                              </View>
                              <Ionicons
                                name="checkmark-circle-outline"
                                size={19}
                                color={colors.green}
                              />
                            </View>
                          )
                        )}
                      </View>
                    )}

                    {isAdmin && selectedElection.status === 'UPCOMING' && (
                      <View style={styles.candidateForm}>
                        <Text style={styles.formTitle}>Add candidate</Text>
                        <View style={[
                          styles.formRow,
                          narrow && styles.formRowNarrow,
                        ]}>
                          <View style={styles.formField}>
                            <Text style={styles.fieldLabel}>Candidate name</Text>
                            <TextInput
                              value={candidateName}
                              onChangeText={setCandidateName}
                              placeholder="Full candidate name"
                              placeholderTextColor="#8A9AB0"
                              style={styles.input}
                              maxLength={100}
                            />
                          </View>
                          <View style={styles.formField}>
                            <Text style={styles.fieldLabel}>Party</Text>
                            <TextInput
                              value={candidateParty}
                              onChangeText={setCandidateParty}
                              placeholder="Party or Independent"
                              placeholderTextColor="#8A9AB0"
                              style={styles.input}
                              maxLength={100}
                            />
                          </View>
                        </View>
                        <Pressable
                          disabled={busyAction !== ''}
                          onPress={addCandidate}
                          style={({ pressed }) => [
                            styles.fullPrimaryButton,
                            (pressed || busyAction !== '') && styles.pressed,
                          ]}
                        >
                          {busyAction === 'add-candidate' ? (
                            <ActivityIndicator color="#FFFFFF" />
                          ) : (
                            <Ionicons
                              name="person-add-outline"
                              size={18}
                              color="#FFFFFF"
                            />
                          )}
                          <Text style={styles.primaryButtonText}>
                            Add candidate
                          </Text>
                        </Pressable>
                      </View>
                    )}

                    {selectedElection.status !== 'UPCOMING' && (
                      <View style={styles.lockedNote}>
                        <Ionicons
                          name="lock-closed-outline"
                          size={18}
                          color={colors.primary}
                        />
                        <Text style={styles.lockedText}>
                          Candidate records are locked after an election is activated.
                        </Text>
                      </View>
                    )}
                  </View>
                </>
              )}
            </View>
          </View>

          <View style={styles.integrityNote}>
            <Ionicons
              name="shield-checkmark-outline"
              size={19}
              color={colors.primary}
            />
            <Text style={styles.integrityText}>
              Election and candidate changes are role-protected and written to the permanent administrator audit chain. Existing election records are never deleted here.
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    minHeight: 60,
    paddingHorizontal: 22,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandShield: {
    width: 38,
    height: 38,
    marginRight: 10,
    borderRadius: 11,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: '900',
  },
  brandSub: {
    marginTop: 1,
    color: colors.textMuted,
    fontSize: 7,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  accountBlock: {
    maxWidth: 180,
    marginRight: 4,
    alignItems: 'flex-end',
  },
  accountName: {
    color: colors.navy,
    fontSize: 11,
    fontWeight: '900',
  },
  accountRole: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 8,
  },
  headerButton: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#BFD2F2',
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  headerButtonText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '900',
  },
  page: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingVertical: 28,
    alignItems: 'center',
  },
  content: {
    width: '100%',
    maxWidth: 1180,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 18,
  },
  titleRowNarrow: {
    flexDirection: 'column',
  },
  titleCopy: {
    flex: 1,
  },
  pageTitle: {
    color: colors.navy,
    fontSize: 28,
    fontWeight: '900',
  },
  pageSubtitle: {
    maxWidth: 650,
    marginTop: 5,
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 20,
  },
  primaryButton: {
    minHeight: 40,
    paddingHorizontal: 17,
    borderRadius: 10,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  readOnlyBanner: {
    marginTop: 18,
    padding: 15,
    borderRadius: 12,
    backgroundColor: colors.paleBlue,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  bannerCopy: {
    flex: 1,
  },
  bannerTitle: {
    color: colors.navy,
    fontSize: 13,
    fontWeight: '900',
  },
  bannerText: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 16,
  },
  errorBanner: {
    marginTop: 18,
    padding: 13,
    borderWidth: 1,
    borderColor: '#FFC7C2',
    borderRadius: 10,
    backgroundColor: colors.paleRed,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  errorText: {
    flex: 1,
    color: colors.danger,
    fontSize: 11,
    fontWeight: '700',
  },
  dismissError: {
    color: colors.danger,
    fontSize: 10,
    fontWeight: '900',
  },
  successBanner: {
    marginTop: 18,
    padding: 13,
    borderWidth: 1,
    borderColor: '#B8DFC0',
    borderRadius: 10,
    backgroundColor: colors.paleGreen,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  successText: {
    flex: 1,
    color: colors.green,
    fontSize: 11,
    fontWeight: '700',
  },
  dismissSuccess: {
    color: colors.green,
    fontSize: 10,
    fontWeight: '900',
  },
  metrics: {
    marginTop: 18,
    flexDirection: 'row',
    gap: 12,
  },
  metricsNarrow: {
    flexDirection: 'column',
  },
  metricCard: {
    flex: 1,
    minHeight: 78,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
  },
  metricIcon: {
    width: 40,
    height: 40,
    marginRight: 12,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricIconBlue: {
    backgroundColor: colors.paleBlue,
  },
  metricIconGreen: {
    backgroundColor: colors.paleGreen,
  },
  metricIconOrange: {
    backgroundColor: colors.paleOrange,
  },
  metricCopy: {
    flex: 1,
  },
  metricValue: {
    color: colors.navy,
    fontSize: 20,
    fontWeight: '900',
  },
  metricLabel: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 9,
    fontWeight: '800',
  },
  workspace: {
    marginTop: 20,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
  },
  workspaceCompact: {
    flexDirection: 'column',
  },
  leftColumn: {
    width: 350,
    gap: 16,
  },
  leftColumnCompact: {
    width: '100%',
  },
  rightColumn: {
    flex: 1,
    width: '100%',
    gap: 16,
  },
  card: {
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  cardHeadingRow: {
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardHeadingCopy: {
    flex: 1,
  },
  sectionIconBlue: {
    width: 38,
    height: 38,
    marginRight: 11,
    borderRadius: 10,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionIconGreen: {
    width: 38,
    height: 38,
    marginRight: 11,
    borderRadius: 10,
    backgroundColor: colors.paleGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: '900',
  },
  cardSubtitle: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 15,
  },
  fieldLabel: {
    marginTop: 10,
    marginBottom: 6,
    color: colors.navy,
    fontSize: 10,
    fontWeight: '900',
  },
  input: {
    minHeight: 43,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#C7D5E7',
    borderRadius: 9,
    backgroundColor: '#FBFCFE',
    color: colors.navy,
    fontSize: 12,
    outlineStyle: 'none',
  },
  fullPrimaryButton: {
    minHeight: 43,
    marginTop: 14,
    paddingHorizontal: 14,
    borderRadius: 9,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  listSection: {
    gap: 9,
  },
  listHeadingRow: {
    marginBottom: 3,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  recordCount: {
    color: colors.textMuted,
    fontSize: 9,
    fontWeight: '900',
  },
  electionItem: {
    padding: 15,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  electionItemSelected: {
    borderColor: colors.primary,
    backgroundColor: '#F7FAFF',
  },
  electionItemTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  electionItemTitle: {
    flex: 1,
    color: colors.navy,
    fontSize: 14,
    fontWeight: '900',
    lineHeight: 19,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  statusDot: {
    width: 5,
    height: 5,
    borderRadius: 999,
  },
  statusText: {
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  locationRow: {
    marginTop: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  locationText: {
    flexShrink: 1,
    color: colors.textMuted,
    fontSize: 11,
  },
  itemStats: {
    marginTop: 13,
    paddingTop: 11,
    borderTopWidth: 1,
    borderTopColor: '#E9EEF5',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  itemStat: {
    color: colors.navy,
    fontSize: 9,
    fontWeight: '800',
  },
  smallDivider: {
    width: 1,
    height: 12,
    backgroundColor: colors.border,
  },
  emptyCard: {
    minHeight: 150,
    padding: 22,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    marginTop: 8,
    color: colors.navy,
    fontSize: 13,
    fontWeight: '900',
  },
  emptyText: {
    marginTop: 5,
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 15,
    textAlign: 'center',
  },
  detailEmpty: {
    minHeight: 320,
    padding: 28,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  largeIconBlue: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailEmptyTitle: {
    marginTop: 13,
    color: colors.navy,
    fontSize: 17,
    fontWeight: '900',
  },
  detailEmptyText: {
    maxWidth: 360,
    marginTop: 6,
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
  },
  detailHeading: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 15,
  },
  detailTitleCopy: {
    flex: 1,
  },
  eyebrow: {
    color: colors.primary,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  detailTitle: {
    marginTop: 6,
    color: colors.navy,
    fontSize: 22,
    fontWeight: '900',
    lineHeight: 28,
  },
  detailStats: {
    marginTop: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
  },
  detailStatsNarrow: {
    flexWrap: 'wrap',
    gap: 12,
  },
  detailStat: {
    minWidth: 110,
    paddingHorizontal: 14,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  detailStatWide: {
    flex: 1,
    minWidth: 180,
    paddingHorizontal: 14,
  },
  detailStatValue: {
    color: colors.navy,
    fontSize: 19,
    fontWeight: '900',
  },
  detailStatDate: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '900',
  },
  detailStatLabel: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 8,
    fontWeight: '800',
  },
  transitionBox: {
    marginTop: 16,
    padding: 14,
    borderRadius: 11,
    backgroundColor: '#F8FAFC',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
  },
  transitionCopy: {
    flex: 1,
  },
  transitionTitle: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '900',
  },
  transitionText: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 9,
    lineHeight: 14,
  },
  outlineGreenButton: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#98D5A8',
    borderRadius: 8,
    backgroundColor: colors.paleGreen,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  outlineDangerButton: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#F2B8B2',
    borderRadius: 8,
    backgroundColor: colors.paleRed,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  transitionButtonText: {
    fontSize: 10,
    fontWeight: '900',
  },
  disabledButton: {
    borderColor: colors.border,
    backgroundColor: '#F1F4F7',
    opacity: 0.7,
  },
  confirmDanger: {
    marginTop: 13,
    padding: 14,
    borderWidth: 1,
    borderColor: '#F2B8B2',
    borderRadius: 10,
    backgroundColor: colors.paleRed,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  confirmGreen: {
    marginTop: 13,
    padding: 14,
    borderWidth: 1,
    borderColor: '#98D5A8',
    borderRadius: 10,
    backgroundColor: colors.paleGreen,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  confirmCopy: {
    flex: 1,
  },
  confirmTitle: {
    color: colors.navy,
    fontSize: 11,
    fontWeight: '900',
  },
  confirmText: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 9,
    lineHeight: 14,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 7,
  },
  cancelButton: {
    minHeight: 36,
    paddingHorizontal: 11,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: {
    color: colors.navy,
    fontSize: 10,
    fontWeight: '900',
  },
  confirmButton: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  confirmButtonGreen: {
    backgroundColor: colors.green,
  },
  confirmButtonDanger: {
    backgroundColor: colors.danger,
  },
  confirmButtonText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
  },
  inlineLoading: {
    minHeight: 90,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  inlineLoadingText: {
    color: colors.textMuted,
    fontSize: 11,
  },
  candidateEmpty: {
    padding: 18,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
  },
  candidateEmptyTitle: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '900',
  },
  candidateEmptyText: {
    maxWidth: 420,
    marginTop: 4,
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 15,
    textAlign: 'center',
  },
  candidateList: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  candidateRow: {
    minHeight: 62,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
  },
  candidateNumber: {
    width: 34,
    height: 34,
    marginRight: 11,
    borderRadius: 10,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  candidateNumberText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '900',
  },
  candidateCopy: {
    flex: 1,
  },
  candidateName: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '900',
  },
  candidateParty: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 10,
  },
  candidateForm: {
    marginTop: 18,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  formTitle: {
    color: colors.navy,
    fontSize: 13,
    fontWeight: '900',
  },
  formRow: {
    flexDirection: 'row',
    gap: 12,
  },
  formRowNarrow: {
    flexDirection: 'column',
    gap: 0,
  },
  formField: {
    flex: 1,
  },
  lockedNote: {
    marginTop: 15,
    padding: 12,
    borderWidth: 1,
    borderColor: '#BFD2F2',
    borderRadius: 9,
    backgroundColor: colors.paleBlue,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  lockedText: {
    flex: 1,
    color: colors.primaryDark,
    fontSize: 10,
    lineHeight: 15,
  },
  integrityNote: {
    marginTop: 18,
    padding: 14,
    borderRadius: 11,
    backgroundColor: colors.paleBlue,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  integrityText: {
    flex: 1,
    color: colors.primaryDark,
    fontSize: 10,
    lineHeight: 16,
  },
  loadingPage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingShield: {
    width: 58,
    height: 58,
    marginBottom: 16,
    borderRadius: 17,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingTitle: {
    marginTop: 13,
    color: colors.navy,
    fontSize: 17,
    fontWeight: '900',
  },
  loadingText: {
    marginTop: 5,
    color: colors.textMuted,
    fontSize: 11,
  },
  pressed: {
    opacity: 0.7,
  },
});
'@

try {
  Write-Utf8NoBom -Path $appPath -Content $appSource
  Write-Utf8NoBom -Path $dashboardPath -Content $dashboardSource
  Write-Utf8NoBom `
    -Path $managementScreenPath `
    -Content (Normalize-Lf $managementScreenSource)

  $checks = [PSCustomObject]@{
    ManagementScreenCreated =
      Test-Path -LiteralPath $managementScreenPath
    ProtectedAdminApiConnected =
      $managementScreenSource.Contains('/api/admin/elections') -and
      $managementScreenSource.Contains('adminAccessToken')
    ElectionCreationConnected =
      $managementScreenSource.Contains('createElection') -and
      $managementScreenSource.Contains("method: 'POST'")
    CandidateManagementConnected =
      $managementScreenSource.Contains('addCandidate') -and
      $managementScreenSource.Contains('/candidates')
    SafeStatusTransitions =
      $managementScreenSource.Contains('confirmStatusChange') -and
      $managementScreenSource.Contains("method: 'PATCH'")
    NavigationUpdated =
      $appSource.Contains('AdminElectionManagementScreen') -and
      $appSource.Contains('name="AdminElectionManagement"')
    DashboardConnected =
      $dashboardSource.Contains(
        "navigation.navigate('AdminElectionManagement')"
      )
  }

  $checks

  $failed = @(
    $checks.PSObject.Properties |
      Where-Object { $_.Value -ne $true }
  )

  if ($failed.Count -gt 0) {
    throw (
      'One or more Step 4 installation checks failed: ' +
      (($failed.Name) -join ', ')
    )
  }

  Write-Host ''
  Write-Host (
    'SecureVote administrator Election Management Step 4 ' +
    'installed successfully.'
  ) -ForegroundColor Green
  Write-Host "Backup created at: $backupPath"
  Write-Host (
    'Restart the Expo frontend to activate the new workspace. ' +
    'The backend does not need schema changes for this step.'
  )
} catch {
  Write-Host ''
  Write-Host (
    'Step 4 installation failed. Restoring the original files...'
  ) -ForegroundColor Red

  Copy-Item `
    -LiteralPath (Join-Path $backupPath 'App.js') `
    -Destination $appPath `
    -Force
  Copy-Item `
    -LiteralPath (
      Join-Path $backupPath 'AdminDashboardScreen.js'
    ) `
    -Destination $dashboardPath `
    -Force

  if (Test-Path -LiteralPath $managementScreenPath) {
    Remove-Item -LiteralPath $managementScreenPath -Force
  }

  throw
}
