// AdminBlockchainScreen.js - protected blockchain ballot-proof workspace

import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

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

import { API } from '../config/api';

const colors = {
  background: '#FFFDF8',
  surface: '#FFFFFF',
  navy: '#102A43',
  primary: '#1769E8',
  primaryDark: '#0F56C6',
  textMuted: '#62748A',
  border: '#D7E1EE',
  paleBlue: '#EAF2FF',
  blueBorder: '#C9DAF5',
  green: '#168847',
  paleGreen: '#EFF9F0',
  greenBorder: '#C8E3C9',
  orange: '#F58A2A',
  paleOrange: '#FFF4E8',
  danger: '#B42318',
  paleRed: '#FFF0EE',
  redBorder: '#F3C7C2',
  code: '#F5F8FC',
};

function formatDateTime(value) {
  if (!value) {
    return 'Not recorded';
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Not recorded';
  }

  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function shortHash(value, start = 12, end = 8) {
  if (!value) {
    return 'Not recorded';
  }

  const text = String(value);

  if (text.length <= start + end + 3) {
    return text;
  }

  return text.slice(0, start) + '...' + text.slice(-end);
}

function MetricCard({ icon, label, value, tone = 'blue', wide }) {
  const palette = tone === 'green'
    ? {
        background: colors.paleGreen,
        foreground: colors.green,
      }
    : tone === 'orange'
      ? {
          background: colors.paleOrange,
          foreground: colors.orange,
        }
      : tone === 'red'
        ? {
            background: colors.paleRed,
            foreground: colors.danger,
          }
        : {
            background: colors.paleBlue,
            foreground: colors.primary,
          };

  return (
    <View style={[styles.metricCard, wide && styles.metricCardWide]}>
      <View
        style={[
          styles.metricIcon,
          { backgroundColor: palette.background },
        ]}
      >
        <Ionicons
          name={icon}
          size={21}
          color={palette.foreground}
        />
      </View>
      <View style={styles.metricCopy}>
        <Text style={styles.metricValue} numberOfLines={1}>
          {value}
        </Text>
        <Text style={styles.metricLabel}>{label}</Text>
      </View>
    </View>
  );
}

function StateBadge({ verified, recorded, connected }) {
  const state = !connected
    ? {
        label: 'CHAIN OFFLINE',
        color: colors.danger,
        background: colors.paleRed,
        icon: 'cloud-offline-outline',
      }
    : verified
      ? {
          label: 'FULLY VERIFIED',
          color: colors.green,
          background: colors.paleGreen,
          icon: 'checkmark-circle-outline',
        }
      : recorded
        ? {
            label: 'RECHECK REQUIRED',
            color: '#B54708',
            background: colors.paleOrange,
            icon: 'warning-outline',
          }
        : {
            label: 'NOT YET ANCHORED',
            color: colors.primary,
            background: colors.paleBlue,
            icon: 'link-outline',
          };

  return (
    <View
      style={[
        styles.stateBadge,
        { backgroundColor: state.background },
      ]}
    >
      <Ionicons
        name={state.icon}
        size={14}
        color={state.color}
      />
      <Text style={[styles.stateBadgeText, { color: state.color }]}>
        {state.label}
      </Text>
    </View>
  );
}

function ElectionCard({ election, selected, connected, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.electionCard,
        selected && styles.electionCardSelected,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={
        'View blockchain proof for ' + election.title
      }
    >
      <View style={styles.electionCardTop}>
        <View style={styles.electionTitleWrap}>
          <Text style={styles.electionTitle} numberOfLines={2}>
            {election.title}
          </Text>
          <Text style={styles.electionMeta}>
            Election #{election.election_id} · {election.status}
          </Text>
        </View>
        <StateBadge
          connected={connected}
          recorded={election.current_snapshot_recorded}
          verified={election.current_snapshot_protected}
        />
      </View>

      <View style={styles.electionStats}>
        <View style={styles.electionStat}>
          <Text style={styles.electionStatValue}>
            {election.anonymous_ballots}
          </Text>
          <Text style={styles.electionStatLabel}>
            Anonymous ballots
          </Text>
        </View>
        <View style={styles.electionStatDivider} />
        <View style={styles.electionStat}>
          <Text
            style={[
              styles.electionStatValue,
              {
                color: election.counts_consistent
                  ? colors.green
                  : colors.danger,
              },
            ]}
          >
            {election.counts_consistent ? 'MATCH' : 'MISMATCH'}
          </Text>
          <Text style={styles.electionStatLabel}>
            Database counts
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

function DetailRow({ label, value, code, tone }) {
  const valueColor = tone === 'green'
    ? colors.green
    : tone === 'red'
      ? colors.danger
      : colors.navy;

  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text
        selectable={code}
        style={[
          styles.detailValue,
          code && styles.codeText,
          { color: valueColor },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

function VerificationCheckRow({ label, passed }) {
  return (
    <View style={styles.verificationCheckRow}>
      <Ionicons
        name={passed ? 'checkmark-circle' : 'close-circle'}
        size={18}
        color={passed ? colors.green : colors.danger}
      />
      <Text style={styles.verificationCheckLabel}>{label}</Text>
      <Text
        style={[
          styles.verificationCheckValue,
          { color: passed ? colors.green : colors.danger },
        ]}
      >
        {passed ? 'PASS' : 'FAIL'}
      </Text>
    </View>
  );
}

export default function AdminBlockchainScreen({ navigation }) {
  const { width } = useWindowDimensions();
  const compact = width < 900;
  const narrow = width < 620;

  const [profile, setProfile] = useState(null);
  const [overview, setOverview] = useState(null);
  const [selectedElectionId, setSelectedElectionId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [confirmingElectionId, setConfirmingElectionId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [verificationResult, setVerificationResult] = useState(null);

  const clearAdminSession = useCallback(async () => {
    await AsyncStorage.multiRemove([
      'adminToken',
      'adminProfile',
    ]);

    navigation.reset({
      index: 0,
      routes: [{ name: 'AdminLogin' }],
    });
  }, [navigation]);

  const authorizedRequest = useCallback(
    async (path, options = {}) => {
      const token = await AsyncStorage.getItem('adminToken');

      if (!token) {
        await clearAdminSession();
        throw new Error('Administrator session not found.');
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

      if (response.status === 401) {
        await clearAdminSession();
        throw new Error('Your administrator session has expired.');
      }

      if (response.status === 403) {
        throw new Error(
          body.error ||
            'Your administrator role cannot perform this action.'
        );
      }

      if (!response.ok) {
        throw new Error(
          body.error || 'Unable to complete the blockchain request.'
        );
      }

      return body;
    },
    [clearAdminSession]
  );

  const loadWorkspace = useCallback(
    async ({ refresh = false, preferredElectionId = null } = {}) => {
      if (refresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError('');

      try {
        const responses = await Promise.all([
          authorizedRequest('/api/admin/me'),
          authorizedRequest('/api/admin/blockchain/overview'),
        ]);

        const profileBody = responses[0];
        const overviewBody = responses[1];
        const elections = Array.isArray(overviewBody.elections)
          ? overviewBody.elections
          : [];

        setProfile(profileBody);
        setOverview(overviewBody);
        setSelectedElectionId((current) => {
          const preferred = preferredElectionId ?? current;
          const preferredExists = elections.some(
            (election) => election.election_id === preferred
          );

          return preferredExists
            ? preferred
            : elections[0]?.election_id ?? null;
        });
      } catch (requestError) {
        if (!requestError.message.includes('session')) {
          setError(
            requestError.message === 'Network request failed'
              ? 'Cannot reach the SecureVote backend. Keep the backend and local blockchain running.'
              : requestError.message
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authorizedRequest]
  );

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const elections = useMemo(
    () => overview?.elections || [],
    [overview]
  );

  const selectedElection = useMemo(
    () => elections.find(
      (election) =>
        election.election_id === selectedElectionId
    ) || null,
    [elections, selectedElectionId]
  );

  const connected = overview?.connection?.connected === true;
  const isAdmin = profile?.role === 'ELECTION_ADMIN';
  const anchor = selectedElection?.latest_matching_anchor || null;
  const selectedProtected = Boolean(
    selectedElection?.current_snapshot_protected
  );

  const canAnchor = Boolean(
    isAdmin &&
    connected &&
    selectedElection &&
    selectedElection.ballot_chain_valid &&
    selectedElection.counts_consistent &&
    Number(selectedElection.anonymous_ballots) > 0 &&
    !selectedElection.current_snapshot_verified_on_chain &&
    busyAction === ''
  );

  async function verifySelectedProof() {
    if (!selectedElection) {
      return;
    }

    setBusyAction('verify');
    setError('');
    setNotice('');
    setConfirmingElectionId(null);

    try {
      const result = await authorizedRequest(
        '/api/admin/blockchain/elections/' +
          selectedElection.election_id +
          '/verify'
      );

      setVerificationResult(result);
      const verificationMessage = result.message || (
        result.current_snapshot_protected
          ? 'Combined integrity verification passed.'
          : 'Combined integrity verification requires attention.'
      );

      await loadWorkspace({
        refresh: true,
        preferredElectionId: selectedElection.election_id,
      });

      if (result.current_snapshot_protected) {
        setNotice(verificationMessage);
      } else {
        setError(verificationMessage);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction('');
    }
  }

  function requestAnchorConfirmation() {
    if (!canAnchor || !selectedElection) {
      return;
    }

    setError('');
    setNotice('');
    setVerificationResult(null);
    setConfirmingElectionId(selectedElection.election_id);
  }

  async function confirmAnchor() {
    if (
      !selectedElection ||
      confirmingElectionId !== selectedElection.election_id
    ) {
      return;
    }

    setBusyAction('anchor');
    setError('');
    setNotice('');

    try {
      const result = await authorizedRequest(
        '/api/admin/blockchain/elections/' +
          selectedElection.election_id +
          '/anchor',
        { method: 'POST' }
      );

      setNotice(
        result.already_anchored
          ? 'This anonymous ballot snapshot was already protected on-chain.'
          : 'Anonymous ballot proof anchored successfully. No voter identity or candidate choice was written.'
      );
      setConfirmingElectionId(null);

      await loadWorkspace({
        refresh: true,
        preferredElectionId: selectedElection.election_id,
      });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction('');
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingPage}>
          <View style={styles.loadingIcon}>
            <Ionicons
              name="link-outline"
              size={29}
              color={colors.primary}
            />
          </View>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingTitle}>
            Checking blockchain proofs
          </Text>
          <Text style={styles.loadingText}>
            Verifying the protected administrator session and local chain.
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
            <Text style={styles.brandSub}>BLOCKCHAIN PROOFS</Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          {!narrow && profile ? (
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
          ) : null}

          <Pressable
            onPress={() => navigation.navigate('AdminDashboard')}
            style={({ pressed }) => [
              styles.headerButton,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Return to administrator overview"
          >
            <Ionicons
              name="arrow-back-outline"
              size={18}
              color={colors.primary}
            />
            {!narrow ? (
              <Text style={styles.headerButtonText}>Overview</Text>
            ) : null}
          </Pressable>

          <Pressable
            onPress={clearAdminSession}
            style={({ pressed }) => [
              styles.headerButton,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Sign out of administrator account"
          >
            <Ionicons
              name="log-out-outline"
              size={18}
              color={colors.primary}
            />
            {!narrow ? (
              <Text style={styles.headerButtonText}>Sign out</Text>
            ) : null}
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.page}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadWorkspace({ refresh: true })}
            tintColor={colors.primary}
          />
        }
      >
        <View style={styles.content}>
          <View
            style={[
              styles.headingRow,
              narrow && styles.headingRowNarrow,
            ]}
          >
            <View style={styles.headingCopy}>
              <Text style={styles.pageTitle}>
                Blockchain Ballot Proofs
              </Text>
              <Text style={styles.pageSubtitle}>
                Verify anonymous ballot batches without exposing voter identities or candidate choices.
              </Text>
            </View>

            <Pressable
              disabled={refreshing}
              onPress={() => loadWorkspace({ refresh: true })}
              style={({ pressed }) => [
                styles.primaryButton,
                (pressed || refreshing) && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Refresh blockchain proof status"
            >
              {refreshing ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Ionicons
                  name="refresh-outline"
                  size={19}
                  color="#FFFFFF"
                />
              )}
              <Text style={styles.primaryButtonText}>Refresh</Text>
            </Pressable>
          </View>

          {error ? (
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
          ) : null}

          {notice ? (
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
          ) : null}

          <View
            style={[
              styles.connectionBanner,
              connected
                ? styles.connectionConnected
                : styles.connectionOffline,
            ]}
          >
            <View
              style={[
                styles.connectionIcon,
                connected
                  ? styles.connectionIconConnected
                  : styles.connectionIconOffline,
              ]}
            >
              <Ionicons
                name={connected ? 'cube-outline' : 'cloud-offline-outline'}
                size={27}
                color={connected ? colors.green : colors.danger}
              />
            </View>
            <View style={styles.connectionCopy}>
              <Text style={styles.connectionTitle}>
                {connected
                  ? 'Local blockchain connected'
                  : 'Local blockchain unavailable'}
              </Text>
              <Text style={styles.connectionText}>
                {connected
                  ? 'Contract deployment, authority and chain identity were verified.'
                  : overview?.connection?.error?.message ||
                    'Keep the Hardhat blockchain terminal running and refresh.'}
              </Text>
            </View>
            <View
              style={[
                styles.connectionStatus,
                connected
                  ? styles.connectionStatusOn
                  : styles.connectionStatusOff,
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor: connected
                      ? colors.green
                      : colors.danger,
                  },
                ]}
              />
              <Text
                style={[
                  styles.connectionStatusText,
                  {
                    color: connected
                      ? colors.green
                      : colors.danger,
                  },
                ]}
              >
                {connected ? 'CONNECTED' : 'OFFLINE'}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.metrics,
              !compact && styles.metricsWide,
            ]}
          >
            <MetricCard
              icon="git-network-outline"
              label="Local chain ID"
              value={String(
                overview?.connection?.chainId ||
                  overview?.connection?.expected_chain_id ||
                  31337
              )}
              tone={connected ? 'green' : 'red'}
              wide={!compact}
            />
            <MetricCard
              icon="layers-outline"
              label="Recorded anchor history"
              value={String(overview?.permanent_anchor_records || 0)}
              wide={!compact}
            />
            <MetricCard
              icon="document-lock-outline"
              label="Contract deployment"
              value={connected ? 'Verified' : 'Unavailable'}
              tone={connected ? 'green' : 'red'}
              wide={!compact}
            />
            <MetricCard
              icon="eye-off-outline"
              label="Identity data on-chain"
              value="None"
              tone="green"
              wide={!compact}
            />
          </View>

          {!isAdmin ? (
            <View style={styles.readOnlyBanner}>
              <Ionicons
                name="eye-outline"
                size={21}
                color={colors.primary}
              />
              <View style={styles.readOnlyCopy}>
                <Text style={styles.readOnlyTitle}>
                  Auditor read-only access
                </Text>
                <Text style={styles.readOnlyText}>
                  You can verify every proof, but only an election administrator can anchor a new snapshot.
                </Text>
              </View>
            </View>
          ) : null}

          <View
            style={[
              styles.workspace,
              compact && styles.workspaceCompact,
            ]}
          >
            <View
              style={[
                styles.leftColumn,
                compact && styles.leftColumnCompact,
              ]}
            >
              <View style={styles.sectionHeading}>
                <View>
                  <Text style={styles.sectionTitle}>Election proofs</Text>
                  <Text style={styles.sectionSubtitle}>
                    Select an election to inspect its current ballot snapshot.
                  </Text>
                </View>
                <Text style={styles.resultCount}>
                  {elections.length} shown
                </Text>
              </View>

              {elections.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons
                    name="file-tray-outline"
                    size={31}
                    color={colors.textMuted}
                  />
                  <Text style={styles.emptyTitle}>No elections found</Text>
                  <Text style={styles.emptyText}>
                    Election records will appear here when available.
                  </Text>
                </View>
              ) : (
                <View style={styles.electionList}>
                  {elections.map((election) => (
                    <ElectionCard
                      key={election.election_id}
                      election={election}
                      connected={connected}
                      selected={
                        election.election_id === selectedElectionId
                      }
                      onPress={() => {
                        setSelectedElectionId(election.election_id);
                        setConfirmingElectionId(null);
                        setVerificationResult(null);
                        setError('');
                        setNotice('');
                      }}
                    />
                  ))}
                </View>
              )}
            </View>

            <View style={styles.rightColumn}>
              {selectedElection ? (
                <View style={styles.proofCard}>
                  <View style={styles.proofHeader}>
                    <View style={styles.proofTitleWrap}>
                      <Text style={styles.eyebrow}>CURRENT SNAPSHOT</Text>
                      <Text style={styles.proofTitle}>
                        {selectedElection.title}
                      </Text>
                      <Text style={styles.proofSubtitle}>
                        {selectedElection.merkle_algorithm}
                      </Text>
                    </View>
                    <StateBadge
                      connected={connected}
                      recorded={
                        selectedElection.current_snapshot_recorded
                      }
                      verified={
                        selectedElection.current_snapshot_protected
                      }
                    />
                  </View>

                  <View style={styles.countGrid}>
                    <View style={styles.countCard}>
                      <Ionicons
                        name="people-outline"
                        size={19}
                        color={colors.primary}
                      />
                      <Text style={styles.countValue}>
                        {selectedElection.participation_records}
                      </Text>
                      <Text style={styles.countLabel}>
                        Participation records
                      </Text>
                    </View>
                    <View style={styles.countCard}>
                      <Ionicons
                        name="shield-checkmark-outline"
                        size={19}
                        color={colors.green}
                      />
                      <Text style={styles.countValue}>
                        {selectedElection.anonymous_ballots}
                      </Text>
                      <Text style={styles.countLabel}>
                        Anonymous ballots
                      </Text>
                    </View>
                    <View style={styles.countCard}>
                      <Ionicons
                        name={
                          selectedElection.counts_consistent
                            ? 'checkmark-circle-outline'
                            : 'alert-circle-outline'
                        }
                        size={19}
                        color={
                          selectedElection.counts_consistent
                            ? colors.green
                            : colors.danger
                        }
                      />
                      <Text
                        style={[
                          styles.countValue,
                          {
                            color: selectedElection.counts_consistent
                              ? colors.green
                              : colors.danger,
                          },
                        ]}
                      >
                        {selectedElection.counts_consistent
                          ? 'MATCH'
                          : 'BLOCKED'}
                      </Text>
                      <Text style={styles.countLabel}>Count integrity</Text>
                    </View>
                  </View>

                  <View style={styles.rootBox}>
                    <View style={styles.rootHeading}>
                      <Ionicons
                        name="finger-print-outline"
                        size={20}
                        color={colors.primary}
                      />
                      <Text style={styles.rootLabel}>MERKLE ROOT</Text>
                    </View>
                    <Text selectable style={styles.rootValue}>
                      {selectedElection.current_merkle_root ||
                        'No anonymous ballots are available for this snapshot.'}
                    </Text>
                    <Text style={styles.rootHelp}>
                      This fingerprint changes if the anonymous ballot set changes.
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.verificationBox,
                      verificationResult &&
                        (verificationResult.current_snapshot_protected
                          ? styles.verificationBoxPassed
                          : styles.verificationBoxFailed),
                    ]}
                  >
                    <View style={styles.verificationHeading}>
                      <Ionicons
                        name="shield-checkmark-outline"
                        size={21}
                        color={
                          verificationResult?.current_snapshot_protected
                            ? colors.green
                            : colors.primary
                        }
                      />
                      <View style={styles.verificationHeadingCopy}>
                        <Text style={styles.verificationTitle}>
                          Combined integrity verification
                        </Text>
                        <Text style={styles.verificationSubtitle}>
                          All safeguards must pass for this exact snapshot.
                        </Text>
                      </View>
                    </View>

                    {verificationResult?.checks ? (
                      <View style={styles.verificationChecks}>
                        <VerificationCheckRow
                          label="Ballot hash chain"
                          passed={verificationResult.checks.ballot_chain_valid}
                        />
                        <VerificationCheckRow
                          label="Participation and ballot counts"
                          passed={verificationResult.checks.counts_consistent}
                        />
                        <VerificationCheckRow
                          label="Exact root and count receipt"
                          passed={
                            verificationResult.checks.exact_anchor_recorded &&
                            verificationResult.checks.anchor_count_matches
                          }
                        />
                        <VerificationCheckRow
                          label="Blockchain Merkle root"
                          passed={verificationResult.checks.blockchain_root_verified}
                        />
                        <VerificationCheckRow
                          label="Snapshot unchanged during check"
                          passed={verificationResult.checks.snapshot_stable}
                        />
                      </View>
                    ) : (
                      <Text style={styles.verificationPrompt}>
                        Select “Verify combined integrity” to run the complete check.
                      </Text>
                    )}
                  </View>

                  {anchor ? (
                    <View style={styles.receiptBox}>
                      <View style={styles.receiptHeading}>
                        <View style={styles.receiptIcon}>
                          <Ionicons
                            name="receipt-outline"
                            size={21}
                            color={colors.green}
                          />
                        </View>
                        <View>
                          <Text style={styles.receiptTitle}>
                            Blockchain receipt
                          </Text>
                          <Text style={styles.receiptSubtitle}>
                            Append-only local evidence for this exact snapshot.
                          </Text>
                        </View>
                      </View>
                      <DetailRow
                        label="Transaction"
                        value={anchor.transaction_hash}
                        code
                      />
                      <DetailRow
                        label="Block number"
                        value={String(anchor.block_number)}
                      />
                      <DetailRow
                        label="Anchored"
                        value={formatDateTime(anchor.anchored_at)}
                      />
                      <DetailRow
                        label="Contract"
                        value={anchor.contract_address}
                        code
                      />
                    </View>
                  ) : (
                    <View style={styles.noReceiptBox}>
                      <Ionicons
                        name="information-circle-outline"
                        size={20}
                        color={colors.primary}
                      />
                      <Text style={styles.noReceiptText}>
                        No blockchain receipt exists for this exact anonymous ballot snapshot.
                      </Text>
                    </View>
                  )}

                  {!selectedElection.counts_consistent ? (
                    <View style={styles.blockedBanner}>
                      <Ionicons
                        name="alert-circle-outline"
                        size={20}
                        color={colors.danger}
                      />
                      <Text style={styles.blockedText}>
                        Anchoring is blocked because participation and anonymous ballot counts differ.
                      </Text>
                    </View>
                  ) : null}

                  {confirmingElectionId ===
                  selectedElection.election_id ? (
                    <View style={styles.confirmBox}>
                      <View style={styles.confirmCopyRow}>
                        <Ionicons
                          name="lock-closed-outline"
                          size={22}
                          color="#B54708"
                        />
                        <View style={styles.confirmCopy}>
                          <Text style={styles.confirmTitle}>
                            Confirm permanent anchor
                          </Text>
                          <Text style={styles.confirmText}>
                            Write this Merkle root and ballot count to the local development blockchain? The on-chain entry cannot be edited.
                          </Text>
                        </View>
                      </View>
                      <View style={styles.confirmActions}>
                        <Pressable
                          disabled={busyAction !== ''}
                          onPress={() => setConfirmingElectionId(null)}
                          style={({ pressed }) => [
                            styles.cancelButton,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Text style={styles.cancelButtonText}>Cancel</Text>
                        </Pressable>
                        <Pressable
                          disabled={busyAction !== ''}
                          onPress={confirmAnchor}
                          style={({ pressed }) => [
                            styles.confirmButton,
                            (pressed || busyAction !== '') && styles.pressed,
                          ]}
                        >
                          {busyAction === 'anchor' ? (
                            <ActivityIndicator color="#FFFFFF" />
                          ) : (
                            <Ionicons
                              name="link-outline"
                              size={18}
                              color="#FFFFFF"
                            />
                          )}
                          <Text style={styles.confirmButtonText}>
                            Confirm protected anchor
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <View
                      style={[
                        styles.actionRow,
                        narrow && styles.actionRowNarrow,
                      ]}
                    >
                      <Pressable
                        disabled={busyAction !== '' || !connected}
                        onPress={verifySelectedProof}
                        style={({ pressed }) => [
                          styles.secondaryButton,
                          (pressed || busyAction !== '' || !connected) &&
                            styles.buttonDisabled,
                        ]}
                      >
                        {busyAction === 'verify' ? (
                          <ActivityIndicator color={colors.primary} />
                        ) : (
                          <Ionicons
                            name="shield-checkmark-outline"
                            size={19}
                            color={colors.primary}
                          />
                        )}
                        <Text style={styles.secondaryButtonText}>
                          Verify combined integrity
                        </Text>
                      </Pressable>

                      {isAdmin ? (
                        <Pressable
                          disabled={!canAnchor}
                          onPress={requestAnchorConfirmation}
                          style={({ pressed }) => [
                            styles.anchorButton,
                            (!canAnchor || pressed) && styles.buttonDisabled,
                          ]}
                        >
                          <Ionicons
                            name={
                              selectedProtected
                                ? 'checkmark-circle-outline'
                                : selectedElection.current_snapshot_verified_on_chain
                                  ? 'warning-outline'
                                : 'link-outline'
                            }
                            size={19}
                            color="#FFFFFF"
                          />
                          <Text style={styles.anchorButtonText}>
                            {selectedProtected
                              ? 'Snapshot protected'
                              : selectedElection.current_snapshot_verified_on_chain
                                ? 'Integrity attention'
                              : 'Anchor current snapshot'}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  )}
                </View>
              ) : (
                <View style={styles.emptyCard}>
                  <Ionicons
                    name="link-outline"
                    size={32}
                    color={colors.textMuted}
                  />
                  <Text style={styles.emptyTitle}>Select an election</Text>
                  <Text style={styles.emptyText}>
                    Its current Merkle proof and blockchain receipt will appear here.
                  </Text>
                </View>
              )}
            </View>
          </View>

          <View style={styles.contractCard}>
            <View style={styles.contractHeading}>
              <View style={styles.contractIcon}>
                <Ionicons
                  name="code-slash-outline"
                  size={21}
                  color={colors.primary}
                />
              </View>
              <View style={styles.contractHeadingCopy}>
                <Text style={styles.contractTitle}>
                  Verified proof contract
                </Text>
                <Text style={styles.contractSubtitle}>
                  Local development network only · no real cryptocurrency is used.
                </Text>
              </View>
            </View>
            <View style={styles.contractDetails}>
              <DetailRow
                label="Contract"
                value={overview?.contract?.name || 'SecureVoteBallotAnchor'}
              />
              <DetailRow
                label="Address"
                value={overview?.contract?.address || 'Unavailable'}
                code
              />
              <DetailRow
                label="Authority"
                value={overview?.contract?.authority || 'Unavailable'}
                code
              />
              <DetailRow
                label="Latest block"
                value={String(
                  overview?.connection?.latestBlock ?? 'Unavailable'
                )}
              />
            </View>
          </View>

          <View style={styles.privacyBanner}>
            <Ionicons
              name="eye-off-outline"
              size={21}
              color={colors.primary}
            />
            <Text style={styles.privacyText}>
              Blockchain stores only an election ID, Merkle root, ballot count and timestamp. Voter identities, candidate choices and individual ballots remain outside the blockchain.
            </Text>
            <Pressable
              onPress={() => navigation.navigate('AdminAuditReports')}
              accessibilityRole="button"
            >
              <Text style={styles.auditLink}>Open audit log</Text>
            </Pressable>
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
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandShield: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    borderRadius: 11,
    backgroundColor: colors.paleBlue,
  },
  brandName: {
    color: colors.navy,
    fontSize: 17,
    fontWeight: '900',
  },
  brandSub: {
    marginTop: 2,
    color: '#31506F',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  accountBlock: {
    maxWidth: 190,
    alignItems: 'flex-end',
    marginRight: 12,
  },
  accountName: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '800',
  },
  accountRole: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 9,
  },
  headerButton: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: colors.blueBorder,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  headerButtonText: {
    marginLeft: 7,
    color: colors.primary,
    fontSize: 11,
    fontWeight: '800',
  },
  scroll: {
    flex: 1,
  },
  page: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingVertical: 30,
  },
  content: {
    width: '100%',
    maxWidth: 1180,
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  headingRowNarrow: {
    alignItems: 'flex-start',
    flexDirection: 'column',
  },
  headingCopy: {
    flex: 1,
    paddingRight: 18,
  },
  pageTitle: {
    color: colors.navy,
    fontSize: 29,
    fontWeight: '900',
    letterSpacing: -0.7,
  },
  pageSubtitle: {
    maxWidth: 710,
    marginTop: 5,
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 20,
  },
  primaryButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: colors.primary,
  },
  primaryButtonText: {
    marginLeft: 8,
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.redBorder,
    borderRadius: 10,
    backgroundColor: colors.paleRed,
  },
  errorText: {
    flex: 1,
    marginHorizontal: 9,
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
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.greenBorder,
    borderRadius: 10,
    backgroundColor: colors.paleGreen,
  },
  successText: {
    flex: 1,
    marginHorizontal: 9,
    color: colors.green,
    fontSize: 11,
    fontWeight: '700',
  },
  dismissSuccess: {
    color: colors.green,
    fontSize: 10,
    fontWeight: '900',
  },
  connectionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    padding: 18,
    borderWidth: 1,
    borderRadius: 14,
  },
  connectionConnected: {
    borderColor: colors.greenBorder,
    backgroundColor: colors.paleGreen,
  },
  connectionOffline: {
    borderColor: colors.redBorder,
    backgroundColor: colors.paleRed,
  },
  connectionIcon: {
    width: 49,
    height: 49,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 13,
    borderRadius: 25,
  },
  connectionIconConnected: {
    backgroundColor: '#DFF2E1',
  },
  connectionIconOffline: {
    backgroundColor: '#FADFDA',
  },
  connectionCopy: {
    flex: 1,
  },
  connectionTitle: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: '900',
  },
  connectionText: {
    marginTop: 4,
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 15,
  },
  connectionStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 12,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 20,
  },
  connectionStatusOn: {
    backgroundColor: '#FFFFFFB8',
  },
  connectionStatusOff: {
    backgroundColor: '#FFFFFFB8',
  },
  statusDot: {
    width: 7,
    height: 7,
    marginRight: 6,
    borderRadius: 4,
  },
  connectionStatusText: {
    fontSize: 9,
    fontWeight: '900',
  },
  metrics: {
    marginBottom: 17,
  },
  metricsWide: {
    flexDirection: 'row',
    marginHorizontal: -6,
  },
  metricCard: {
    minHeight: 80,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  metricCardWide: {
    flex: 1,
    marginHorizontal: 6,
  },
  metricIcon: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
    borderRadius: 11,
  },
  metricCopy: {
    flex: 1,
  },
  metricValue: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: '900',
  },
  metricLabel: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 9,
    fontWeight: '700',
  },
  readOnlyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.blueBorder,
    borderRadius: 11,
    backgroundColor: colors.paleBlue,
  },
  readOnlyCopy: {
    flex: 1,
    marginLeft: 10,
  },
  readOnlyTitle: {
    color: colors.navy,
    fontSize: 11,
    fontWeight: '900',
  },
  readOnlyText: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 15,
  },
  workspace: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 18,
  },
  workspaceCompact: {
    flexDirection: 'column',
  },
  leftColumn: {
    width: 360,
    marginRight: 16,
  },
  leftColumnCompact: {
    width: '100%',
    marginRight: 0,
    marginBottom: 16,
  },
  rightColumn: {
    flex: 1,
    width: '100%',
  },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionTitle: {
    color: colors.navy,
    fontSize: 15,
    fontWeight: '900',
  },
  sectionSubtitle: {
    maxWidth: 265,
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 9,
    lineHeight: 14,
  },
  resultCount: {
    color: colors.textMuted,
    fontSize: 9,
    fontWeight: '800',
  },
  electionList: {
    width: '100%',
  },
  electionCard: {
    marginBottom: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  electionCardSelected: {
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: '#F8FBFF',
  },
  electionCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  electionTitleWrap: {
    flex: 1,
    paddingRight: 8,
  },
  electionTitle: {
    color: colors.navy,
    fontSize: 13,
    fontWeight: '900',
  },
  electionMeta: {
    marginTop: 4,
    color: colors.textMuted,
    fontSize: 9,
  },
  stateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 15,
  },
  stateBadgeText: {
    marginLeft: 5,
    fontSize: 7.5,
    fontWeight: '900',
  },
  electionStats: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 13,
    paddingTop: 11,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  electionStat: {
    flex: 1,
  },
  electionStatDivider: {
    width: 1,
    height: 28,
    marginHorizontal: 11,
    backgroundColor: colors.border,
  },
  electionStatValue: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '900',
  },
  electionStatLabel: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 8,
  },
  proofCard: {
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  proofHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingBottom: 15,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  proofTitleWrap: {
    flex: 1,
    paddingRight: 10,
  },
  eyebrow: {
    color: colors.primary,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1,
  },
  proofTitle: {
    marginTop: 6,
    color: colors.navy,
    fontSize: 21,
    fontWeight: '900',
  },
  proofSubtitle: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 9,
    fontWeight: '700',
  },
  countGrid: {
    flexDirection: 'row',
    marginHorizontal: -5,
    marginTop: 15,
  },
  countCard: {
    flex: 1,
    minHeight: 92,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 5,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#F7F9FC',
  },
  countValue: {
    marginTop: 5,
    color: colors.navy,
    fontSize: 17,
    fontWeight: '900',
  },
  countLabel: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 8,
    textAlign: 'center',
  },
  rootBox: {
    marginTop: 15,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.blueBorder,
    borderRadius: 11,
    backgroundColor: colors.paleBlue,
  },
  rootHeading: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rootLabel: {
    marginLeft: 7,
    color: colors.primary,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  rootValue: {
    marginTop: 10,
    color: colors.navy,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 16,
  },
  rootHelp: {
    marginTop: 8,
    color: colors.textMuted,
    fontSize: 8,
  },
  verificationBox: {
    marginTop: 15,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.blueBorder,
    borderRadius: 11,
    backgroundColor: '#F8FBFF',
  },
  verificationBoxPassed: {
    borderColor: colors.greenBorder,
    backgroundColor: colors.paleGreen,
  },
  verificationBoxFailed: {
    borderColor: colors.redBorder,
    backgroundColor: colors.paleRed,
  },
  verificationHeading: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  verificationHeadingCopy: {
    flex: 1,
    marginLeft: 9,
  },
  verificationTitle: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '900',
  },
  verificationSubtitle: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 8.5,
  },
  verificationPrompt: {
    marginTop: 11,
    color: colors.textMuted,
    fontSize: 9.5,
    lineHeight: 15,
  },
  verificationChecks: {
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  verificationCheckRow: {
    minHeight: 35,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  verificationCheckLabel: {
    flex: 1,
    marginLeft: 8,
    color: colors.navy,
    fontSize: 9.5,
    fontWeight: '700',
  },
  verificationCheckValue: {
    marginLeft: 8,
    fontSize: 8.5,
    fontWeight: '900',
  },
  receiptBox: {
    marginTop: 15,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.greenBorder,
    borderRadius: 11,
    backgroundColor: colors.paleGreen,
  },
  receiptHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  receiptIcon: {
    width: 39,
    height: 39,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    borderRadius: 10,
    backgroundColor: '#DFF2E1',
  },
  receiptTitle: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '900',
  },
  receiptSubtitle: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 8.5,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#DCE9DC',
  },
  detailLabel: {
    width: 105,
    color: colors.textMuted,
    fontSize: 9,
    fontWeight: '700',
  },
  detailValue: {
    flex: 1,
    color: colors.navy,
    fontSize: 9,
    fontWeight: '800',
    textAlign: 'right',
  },
  codeText: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    lineHeight: 14,
  },
  noReceiptBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 15,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.blueBorder,
    borderRadius: 10,
    backgroundColor: colors.paleBlue,
  },
  noReceiptText: {
    flex: 1,
    marginLeft: 8,
    color: colors.navy,
    fontSize: 9.5,
    lineHeight: 15,
  },
  blockedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.redBorder,
    borderRadius: 10,
    backgroundColor: colors.paleRed,
  },
  blockedText: {
    flex: 1,
    marginLeft: 8,
    color: colors.danger,
    fontSize: 9.5,
    fontWeight: '700',
    lineHeight: 15,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 16,
  },
  actionRowNarrow: {
    flexDirection: 'column',
  },
  secondaryButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    paddingHorizontal: 16,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  secondaryButtonText: {
    marginLeft: 8,
    color: colors.primary,
    fontSize: 11,
    fontWeight: '900',
  },
  anchorButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 17,
    borderRadius: 10,
    backgroundColor: colors.green,
  },
  anchorButtonText: {
    marginLeft: 8,
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
  },
  buttonDisabled: {
    opacity: 0.48,
  },
  confirmBox: {
    marginTop: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: '#F2C891',
    borderRadius: 11,
    backgroundColor: colors.paleOrange,
  },
  confirmCopyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  confirmCopy: {
    flex: 1,
    marginLeft: 9,
  },
  confirmTitle: {
    color: colors.navy,
    fontSize: 11,
    fontWeight: '900',
  },
  confirmText: {
    marginTop: 4,
    color: '#6F4A1D',
    fontSize: 9.5,
    lineHeight: 15,
  },
  confirmActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 12,
  },
  cancelButton: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 9,
    paddingHorizontal: 15,
    borderWidth: 1,
    borderColor: '#D9B27F',
    borderRadius: 9,
    backgroundColor: colors.surface,
  },
  cancelButtonText: {
    color: '#805019',
    fontSize: 10,
    fontWeight: '900',
  },
  confirmButton: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 15,
    borderRadius: 9,
    backgroundColor: colors.green,
  },
  confirmButtonText: {
    marginLeft: 7,
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
  },
  emptyCard: {
    minHeight: 180,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    backgroundColor: colors.surface,
  },
  emptyTitle: {
    marginTop: 10,
    color: colors.navy,
    fontSize: 13,
    fontWeight: '900',
  },
  emptyText: {
    maxWidth: 310,
    marginTop: 5,
    color: colors.textMuted,
    fontSize: 9.5,
    lineHeight: 15,
    textAlign: 'center',
  },
  contractCard: {
    marginBottom: 17,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    backgroundColor: colors.surface,
  },
  contractHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 9,
  },
  contractIcon: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
    borderRadius: 11,
    backgroundColor: colors.paleBlue,
  },
  contractHeadingCopy: {
    flex: 1,
  },
  contractTitle: {
    color: colors.navy,
    fontSize: 13,
    fontWeight: '900',
  },
  contractSubtitle: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 9,
  },
  contractDetails: {
    marginTop: 4,
  },
  privacyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 10,
    backgroundColor: colors.paleBlue,
  },
  privacyText: {
    flex: 1,
    marginHorizontal: 9,
    color: colors.primaryDark,
    fontSize: 9,
    lineHeight: 15,
  },
  auditLink: {
    color: colors.primary,
    fontSize: 9,
    fontWeight: '900',
    textDecorationLine: 'underline',
  },
  loadingPage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingIcon: {
    width: 57,
    height: 57,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 13,
    borderRadius: 29,
    backgroundColor: colors.paleBlue,
  },
  loadingTitle: {
    marginTop: 13,
    color: colors.navy,
    fontSize: 17,
    fontWeight: '900',
  },
  loadingText: {
    maxWidth: 430,
    marginTop: 5,
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 16,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.68,
  },
});

