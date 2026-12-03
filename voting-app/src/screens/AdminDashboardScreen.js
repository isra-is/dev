// AdminDashboardScreen.js - SecureVote election integrity centre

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

import { API } from '../config/api';

const colors = {
  background: '#FFFDF8',
  surface: '#FFFFFF',
  navy: '#102A43',
  primary: '#1769E8',
  primaryDark: '#0F56C6',
  textMuted: '#62748A',
  border: '#DCE4EC',
  paleBlue: '#EEF5FF',
  blueBorder: '#C9DAF5',
  green: '#16833A',
  paleGreen: '#F2FAF2',
  greenBorder: '#C9E3C8',
  saffron: '#F28C28',
  paleSaffron: '#FFF5E8',
  danger: '#B42318',
  paleRed: '#FFF0EE',
  redBorder: '#F3C7C2',
};

const navItems = [
  { label: 'Overview', icon: 'home-outline' },
  { label: 'Elections', icon: 'calendar-outline' },
  { label: 'Candidates', icon: 'people-outline' },
  { label: 'Voter Verification', icon: 'person-add-outline' },
  { label: 'Eligible Voters', icon: 'list-circle-outline' },
  {
    label: 'Security & Integrity',
    icon: 'shield-checkmark-outline',
  },
  {
    label: 'Blockchain Proofs',
    icon: 'link-outline',
  },
  {
    label: 'Results',
    icon: 'bar-chart-outline',
    locked: true,
  },
  {
    label: 'Audit & Reports',
    icon: 'document-text-outline',
  },
];

function formatDateTime(value) {
  if (!value) {
    return 'Not yet verified';
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Not yet verified';
  }

  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function AdminDashboardScreen({ navigation }) {
  const { width } = useWindowDimensions();
  const desktop = width >= 1040;
  const twoColumn = width >= 790;

  const [profile, setProfile] = useState(null);
  const [elections, setElections] = useState([]);
  const [security, setSecurity] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [activities, setActivities] = useState([]);

  const [logoutBusy, setLogoutBusy] = useState(false);
  async function submitLogout(all = false) {
    if(logoutBusy) return;
    setLogoutBusy(true); setError('');
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),15000);
    try {
      const token=await AsyncStorage.getItem('adminToken');
      if(token) {
        const response=await fetch(`${API}/api/admin/${all?'logout-all':'logout'}`,{method:'POST',signal:controller.signal,headers:{Authorization:'Bearer '+token}});
        if(!response.ok && response.status!==401) throw new Error('Logout was not confirmed. Please retry.');
      }
      await clearAdminSession();
    } catch(err) {
      setError('Logout was not confirmed by the server. Check your connection and press Sign out again.');
    } finally { clearTimeout(timeout); setLogoutBusy(false); }
  }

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
    async (path) => {
      const token =
        await AsyncStorage.getItem('adminToken');

      if (!token) {
        await clearAdminSession();
        throw new Error(
          'Administrator session not found.'
        );
      }

      const response = await fetch(API + path, {
        headers: {
          Authorization: 'Bearer ' + token,
        },
      });

      const body =
        await response.json().catch(() => ({}));

      if (
        response.status === 401 ||
        response.status === 403
      ) {
        await clearAdminSession();
        throw new Error(
          'Your administrator session has expired.'
        );
      }

      if (!response.ok) {
        throw new Error(
          body.error ||
            'Unable to load administrator data.'
        );
      }

      return body;
    },
    [clearAdminSession]
  );

  const buildActivity = useCallback(
    (securityBody, electionBody) => {
      const now = new Date().toISOString();
      const passed =
        securityBody?.all_checks_passed === true;

      return [
        {
          id: 'integrity',
          icon: passed
            ? 'shield-checkmark-outline'
            : 'warning-outline',
          tone: passed ? 'green' : 'red',
          title: passed
            ? 'Integrity check completed'
            : 'Integrity check requires attention',
          time:
            securityBody?.checked_at || now,
        },
        {
          id: 'session',
          icon: 'key-outline',
          tone: 'blue',
          title:
            'Protected administrator session active',
          time: now,
        },
        {
          id: 'records',
          icon: 'server-outline',
          tone: 'saffron',
          title:
            String(electionBody.length) +
            ' election record' +
            (electionBody.length === 1 ? '' : 's') +
            ' loaded',
          time: now,
        },
      ];
    },
    []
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
        const responses = await Promise.all([
          authorizedRequest('/api/admin/me'),
          authorizedRequest('/api/admin/elections'),
          authorizedRequest(
            '/api/admin/security/overview'
          ),
        ]);

        const profileBody = responses[0];
        const electionBody = responses[1];
        const securityBody = responses[2];
        const normalizedElections =
          Array.isArray(electionBody)
            ? electionBody
            : [];

        setProfile(profileBody);
        setElections(normalizedElections);
        setSecurity(securityBody);
        setActivities(
          buildActivity(
            securityBody,
            normalizedElections
          )
        );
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
    [authorizedRequest, buildActivity]
  );

  useEffect(() => {
    loadDashboard();
  }, []);

  async function verifyIntegrity() {
    setVerifying(true);
    setError('');
    setNotice('');

    try {
      const securityBody =
        await authorizedRequest(
          '/api/admin/security/overview'
        );

      setSecurity(securityBody);
      setActivities((current) => [
        {
          id:
            'integrity-' +
            String(securityBody.checked_at),
          icon: securityBody.all_checks_passed
            ? 'shield-checkmark-outline'
            : 'warning-outline',
          tone: securityBody.all_checks_passed
            ? 'green'
            : 'red',
          title: securityBody.all_checks_passed
            ? 'Manual integrity check passed'
            : 'Manual integrity check found a problem',
          time: securityBody.checked_at,
        },
        ...current.filter(
          (item) =>
            !String(item.id).startsWith(
              'integrity-'
            )
        ),
      ].slice(0, 3));

      setNotice(
        securityBody.all_checks_passed
          ? 'Ballot integrity and one-person-one-vote protections were verified.'
          : 'A security check needs attention. Voting and result actions should remain blocked.'
      );
    } catch (err) {
      if (!err.message.includes('session')) {
        setError(err.message);
      }
    } finally {
      setVerifying(false);
    }
  }

  function openWorkspace(label) {
    if (label === 'Elections' || label === 'Candidates') {
      navigation.navigate('AdminElectionManagement');
      return;
    }

    if (label === 'Voter Verification') {
      navigation.navigate('AdminVoterVerification');
      return;
    }

    if (label === 'Eligible Voters') {
      navigation.navigate('AdminEligibleVoters');
      return;
    }

    if (label === 'Blockchain Proofs') {
      navigation.navigate('AdminBlockchain');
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

  const activeCount = elections.filter(
    (item) => item.status === 'ACTIVE'
  ).length;

  const totalCandidates = elections.reduce(
    (sum, item) =>
      sum + Number(item.candidate_count || 0),
    0
  );

  const totalBallots = elections.reduce(
    (sum, item) =>
      sum + Number(item.ballot_count || 0),
    0
  );

  const currentElection =
    elections.find(
      (item) => item.status === 'ACTIVE'
    ) || elections[0] || null;

  const currentConsistency =
    security?.election_consistency?.find(
      (item) =>
        item.election_id === currentElection?.id
    ) || null;

  const integrityPassed =
    security?.all_checks_passed === true;

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingPage}>
        <View style={styles.loadingIcon}>
          <Ionicons
            name="shield-checkmark"
            size={30}
            color={colors.primary}
          />
        </View>

        <ActivityIndicator
          size="large"
          color={colors.primary}
        />

        <Text style={styles.loadingText}>
          Verifying administrator workspace…
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <View style={styles.brandRow}>
          <View style={styles.brandIcon}>
            <Ionicons
              name="shield-checkmark"
              size={24}
              color={colors.primary}
            />
          </View>

          <View>
            <Text style={styles.brandText}>
              SecureVote
            </Text>
            <Text style={styles.brandSubtext}>
              ELECTION ADMINISTRATION
            </Text>
          </View>
        </View>

        <View style={styles.accountRow}>
          {desktop ? (
            <SystemStatus passed={integrityPassed} />
          ) : null}

          {profile && width >= 650 ? (
            <View style={styles.accountTextWrap}>
              <Text style={styles.accountName}>
                {profile.full_name || profile.email}
              </Text>
              <Text style={styles.accountRole}>
                Election Administrator
              </Text>
            </View>
          ) : null}

          <Pressable
            style={({ pressed }) => [
              styles.logoutButton,
              pressed && styles.buttonPressed,
            ]}
            onPress={() => submitLogout(false)}
            disabled={logoutBusy}
            accessibilityLabel="Sign out of this session"
            accessibilityState={{disabled:logoutBusy,busy:logoutBusy}}
            accessibilityRole="button"
          >
            <Ionicons
              name="log-out-outline"
              size={19}
              color={colors.primary}
            />
            {width >= 520 ? (
              <Text style={styles.logoutText}>
                {logoutBusy ? 'Signing out…' : 'Sign out'}
              </Text>
            ) : null}
          </Pressable>
        </View>
      </View>
      <Pressable onPress={()=>submitLogout(true)} disabled={logoutBusy} accessibilityRole="button" accessibilityState={{disabled:logoutBusy}} style={{alignSelf:'flex-end',padding:12,minHeight:44}}>
        <Text style={styles.logoutText}>Sign out of all administrator sessions</Text>
      </Pressable>

      {!desktop ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.mobileNav}
          contentContainerStyle={
            styles.mobileNavContent
          }
        >
          {navItems.map((item) => (
            <NavigationItem
              key={item.label}
              item={item}
              compact
              active={item.label === 'Overview'}
              resultsLocked={
                item.label === 'Results' &&
                currentElection?.status === 'ACTIVE'
              }
              onPress={() =>
                item.label === 'Overview'
                  ? setNotice('')
                  : openWorkspace(item.label)
              }
            />
          ))}
        </ScrollView>
      ) : null}

      <View style={styles.appBody}>
        {desktop ? (
          <View style={styles.sidebar}>
            {navItems.map((item) => (
              <NavigationItem
                key={item.label}
                item={item}
                active={item.label === 'Overview'}
                resultsLocked={
                  item.label === 'Results' &&
                  currentElection?.status === 'ACTIVE'
                }
                onPress={() =>
                  item.label === 'Overview'
                    ? setNotice('')
                    : openWorkspace(
                        item.label
                      )
                }
              />
            ))}

            <View style={styles.sidebarSecurity}>
              <Ionicons
                name="lock-closed-outline"
                size={19}
                color={colors.green}
              />
              <Text style={styles.sidebarSecurityText}>
                Protected administrator session
              </Text>
            </View>
          </View>
        ) : null}

        <ScrollView
          style={styles.mainScroll}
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
            <View style={styles.headingRow}>
              <View style={styles.headingCopy}>
                <Text style={styles.pageTitle}>
                  Election Integrity Centre
                </Text>
                <Text style={styles.pageSubtitle}>
                  Protecting every eligible voter and every
                  anonymous ballot.
                </Text>
              </View>

              <View
                style={styles.tricolorAccent}
                accessibilityElementsHidden
              >
                <View style={styles.saffronLine} />
                <View style={styles.whiteLine} />
                <View style={styles.greenLine} />
              </View>
            </View>

            {error ? (
              <MessageBox
                tone="error"
                icon="alert-circle-outline"
                text={error}
                actionLabel="Retry"
                onAction={() => loadDashboard(true)}
              />
            ) : null}

            {notice ? (
              <MessageBox
                tone={
                  integrityPassed ? 'success' : 'info'
                }
                icon={
                  integrityPassed
                    ? 'checkmark-circle-outline'
                    : 'information-circle-outline'
                }
                text={notice}
                actionLabel="Dismiss"
                onAction={() => setNotice('')}
              />
            ) : null}

            <IntegrityBanner
              security={security}
              passed={integrityPassed}
              compact={!twoColumn}
            />

            <View style={styles.actionsRow}>
              <Pressable
                style={({ pressed }) => [
                  styles.primaryButton,
                  pressed && styles.buttonPressed,
                  verifying && styles.buttonDisabled,
                ]}
                onPress={verifyIntegrity}
                disabled={verifying}
                accessibilityRole="button"
              >
                {verifying ? (
                  <ActivityIndicator
                    size="small"
                    color="#FFFFFF"
                  />
                ) : (
                  <Ionicons
                    name="shield-checkmark-outline"
                    size={19}
                    color="#FFFFFF"
                  />
                )}
                <Text style={styles.primaryButtonText}>
                  {verifying
                    ? 'Verifying…'
                    : 'Verify ballot integrity'}
                </Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && styles.buttonPressed,
                ]}
                onPress={() =>
                  openWorkspace('Elections')
                }
                accessibilityRole="button"
              >
                <Ionicons
                  name="settings-outline"
                  size={19}
                  color={colors.primary}
                />
                <Text style={styles.secondaryButtonText}>
                  Manage election
                </Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.textButton,
                  pressed && styles.buttonPressed,
                ]}
                onPress={() =>
                  openWorkspace(
                    'Audit & Reports'
                  )
                }
                accessibilityRole="button"
              >
                <Text style={styles.textButtonText}>
                  Open audit log
                </Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.textButton,
                  pressed && styles.buttonPressed,
                ]}
                onPress={() =>
                  openWorkspace('Blockchain Proofs')
                }
                accessibilityRole="button"
              >
                <Text style={styles.textButtonText}>
                  Blockchain proofs
                </Text>
              </Pressable>
            </View>

            <View
              style={[
                styles.primaryGrid,
                twoColumn && styles.rowLayout,
              ]}
            >
              <CurrentElectionCard
                election={currentElection}
                style={
                  twoColumn
                    ? styles.leftColumn
                    : undefined
                }
              />

              <ConsistencyCard
                consistency={currentConsistency}
                duplicateProtection={
                  security?.one_person_one_vote
                    ?.duplicate_vote_constraint_active
                }
                style={
                  twoColumn
                    ? styles.rightColumn
                    : undefined
                }
              />
            </View>

            <View
              style={[
                styles.secondaryGrid,
                twoColumn && styles.rowLayout,
              ]}
            >
              <OverviewPanel
                elections={elections.length}
                active={activeCount}
                candidates={totalCandidates}
                registeredVoters={
                  security?.voters?.registered
                }
                ballots={totalBallots}
                style={
                  twoColumn
                    ? styles.leftColumn
                    : undefined
                }
              />

              <ActivityPanel
                activities={activities}
                style={
                  twoColumn
                    ? styles.rightColumn
                    : undefined
                }
              />
            </View>

            <View style={styles.privacyNote}>
              <Ionicons
                name="eye-off-outline"
                size={18}
                color={colors.primary}
              />
              <Text style={styles.privacyNoteText}>
                This page contains aggregate security data
                only. Voter identities are never connected to
                ballot choices.
              </Text>
            </View>
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

function SystemStatus({ passed }) {
  return (
    <View
      style={[
        styles.systemStatus,
        passed
          ? styles.systemStatusPassed
          : styles.systemStatusWarning,
      ]}
    >
      <View
        style={[
          styles.systemDot,
          {
            backgroundColor: passed
              ? colors.green
              : colors.saffron,
          },
        ]}
      />
      <Text
        style={[
          styles.systemStatusText,
          {
            color: passed
              ? colors.green
              : '#8A4B08',
          },
        ]}
      >
        {passed
          ? 'Integrity checks passed'
          : 'Verification needed'}
      </Text>
    </View>
  );
}

function NavigationItem({
  item,
  active,
  compact,
  resultsLocked,
  onPress,
}) {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.navItem,
        compact && styles.navItemCompact,
        active && styles.navItemActive,
        pressed && styles.buttonPressed,
      ]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <Ionicons
        name={item.icon}
        size={20}
        color={
          active ? colors.primary : colors.navy
        }
      />

      <Text
        style={[
          styles.navLabel,
          active && styles.navLabelActive,
        ]}
      >
        {item.label}
      </Text>

      {resultsLocked ? (
        <Ionicons
          name="lock-closed-outline"
          size={15}
          color={colors.textMuted}
        />
      ) : null}
    </Pressable>
  );
}

function MessageBox({
  tone,
  icon,
  text,
  actionLabel,
  onAction,
}) {
  const error = tone === 'error';
  const success = tone === 'success';
  const color = error
    ? colors.danger
    : success
      ? colors.green
      : colors.primary;

  return (
    <View
      style={[
        styles.messageBox,
        error
          ? styles.messageError
          : success
            ? styles.messageSuccess
            : styles.messageInfo,
      ]}
    >
      <Ionicons
        name={icon}
        size={20}
        color={color}
      />
      <Text
        style={[
          styles.messageText,
          { color },
        ]}
      >
        {text}
      </Text>
      <Pressable
        onPress={onAction}
        accessibilityRole="button"
      >
        <Text
          style={[
            styles.messageAction,
            { color },
          ]}
        >
          {actionLabel}
        </Text>
      </Pressable>
    </View>
  );
}

function IntegrityBanner({
  security,
  passed,
  compact,
}) {
  const checks = [
    {
      label: 'One person, one vote protected',
      valid:
        security?.one_person_one_vote
          ?.duplicate_vote_constraint_active &&
        security?.one_person_one_vote
          ?.counts_consistent,
    },
    {
      label: 'Ballot anonymity protected',
      valid:
        security?.privacy
          ?.ballot_anonymity_protected,
    },
    {
      label: 'Ballot chain verified',
      valid:
        security?.ballot_chain?.valid,
    },
  ];

  return (
    <View
      style={[
        styles.integrityBanner,
        passed
          ? styles.integrityBannerPassed
          : styles.integrityBannerWarning,
        compact && styles.integrityBannerCompact,
      ]}
    >
      <View
        style={[
          styles.integrityLead,
          compact && styles.integrityLeadCompact,
        ]}
      >
        <View
          style={[
            styles.integrityIcon,
            passed
              ? styles.integrityIconPassed
              : styles.integrityIconWarning,
          ]}
        >
          <Ionicons
            name={
              passed
                ? 'shield-checkmark-outline'
                : 'warning-outline'
            }
            size={33}
            color={
              passed
                ? colors.green
                : colors.saffron
            }
          />
        </View>

        <View style={styles.integrityLeadCopy}>
          <Text
            style={[
              styles.integrityTitle,
              {
                color: passed
                  ? colors.green
                  : '#8A4B08',
              },
            ]}
          >
            {passed
              ? 'All integrity checks passed'
              : 'Integrity verification needs attention'}
          </Text>
          <Text style={styles.integrityTime}>
            Last verified{' '}
            {formatDateTime(security?.checked_at)}
          </Text>
        </View>
      </View>

      <View
        style={[
          styles.assuranceList,
          compact && styles.assuranceListCompact,
        ]}
      >
        {checks.map((check) => (
          <View
            key={check.label}
            style={[
              styles.assuranceItem,
              compact && styles.assuranceItemCompact,
            ]}
          >
            <Ionicons
              name={
                check.valid
                  ? 'checkmark-circle-outline'
                  : 'alert-circle-outline'
              }
              size={23}
              color={
                check.valid
                  ? colors.green
                  : colors.saffron
              }
            />
            <Text style={styles.assuranceText}>
              {check.label}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function CurrentElectionCard({ election, style }) {
  if (!election) {
    return (
      <View
        style={[
          styles.panel,
          styles.primaryPanel,
          style,
        ]}
      >
        <Text style={styles.panelEyebrow}>
          CURRENT ELECTION
        </Text>
        <View style={styles.emptyState}>
          <Ionicons
            name="calendar-outline"
            size={28}
            color={colors.primary}
          />
          <Text style={styles.emptyTitle}>
            No election available
          </Text>
          <Text style={styles.emptyText}>
            Create an election from the protected
            Elections workspace.
          </Text>
        </View>
      </View>
    );
  }

  const active = election.status === 'ACTIVE';

  return (
    <View
      style={[
        styles.panel,
        styles.primaryPanel,
        style,
      ]}
    >
      <Text style={styles.panelEyebrow}>
        CURRENT ELECTION
      </Text>

      <View style={styles.electionTitleRow}>
        <Text
          style={styles.electionTitle}
          numberOfLines={2}
        >
          {election.title}
        </Text>
        <StatusBadge status={election.status} />
      </View>

      <View style={styles.metadataRow}>
        <Ionicons
          name="location-outline"
          size={18}
          color={colors.textMuted}
        />
        <Text style={styles.metadataText}>
          {election.constituency}
        </Text>
      </View>

      <View style={styles.electionStats}>
        <View style={styles.electionStat}>
          <Ionicons
            name="people-outline"
            size={19}
            color={colors.navy}
          />
          <Text style={styles.electionStatText}>
            {election.candidate_count} candidates
          </Text>
        </View>

        <View style={styles.electionStatDivider} />

        <View style={styles.electionStat}>
          <Ionicons
            name="file-tray-full-outline"
            size={19}
            color={colors.navy}
          />
          <Text style={styles.electionStatText}>
            {election.ballot_count} anonymous votes
            accepted
          </Text>
        </View>
      </View>

      <View style={styles.lockedResults}>
        <Ionicons
          name="lock-closed-outline"
          size={18}
          color={colors.navy}
        />
        <Text style={styles.lockedResultsText}>
          {active
            ? 'Candidate totals remain locked until the election closes.'
            : 'Results require a successful integrity check before publication.'}
        </Text>
      </View>
    </View>
  );
}

function ConsistencyCard({
  consistency,
  duplicateProtection,
  style,
}) {
  const participation =
    Number(consistency?.participation_records || 0);
  const ballots =
    Number(consistency?.anonymous_ballots || 0);
  const difference =
    consistency?.difference === undefined
      ? participation - ballots
      : Number(consistency.difference);
  const consistent =
    consistency?.counts_consistent === true;

  return (
    <View
      style={[
        styles.panel,
        styles.primaryPanel,
        style,
      ]}
    >
      <Text style={styles.panelTitle}>
        One person, one vote consistency
      </Text>

      <View style={styles.consistencyMetrics}>
        <ConsistencyMetric
          label="Participation records"
          value={participation}
        />
        <ConsistencyMetric
          label="Anonymous ballots"
          value={ballots}
        />
        <ConsistencyMetric
          label="Difference"
          value={difference}
        />
        <ConsistencyMetric
          label="Counts"
          value={consistent ? 'Consistent' : 'Mismatch'}
          good={consistent}
          bad={!consistent}
        />
      </View>

      <View style={styles.protectionRow}>
        <View>
          <Text style={styles.protectionLabel}>
            Duplicate-vote database protection
          </Text>
          <Text style={styles.protectionDetail}>
            Unique voter and election combination
          </Text>
        </View>

        <View
          style={[
            styles.protectionBadge,
            duplicateProtection
              ? styles.protectionBadgeActive
              : styles.protectionBadgeWarning,
          ]}
        >
          <Ionicons
            name={
              duplicateProtection
                ? 'checkmark-circle-outline'
                : 'warning-outline'
            }
            size={17}
            color={
              duplicateProtection
                ? colors.green
                : colors.saffron
            }
          />
          <Text
            style={[
              styles.protectionBadgeText,
              {
                color: duplicateProtection
                  ? colors.green
                  : '#8A4B08',
              },
            ]}
          >
            {duplicateProtection
              ? 'Active'
              : 'Check required'}
          </Text>
        </View>
      </View>
    </View>
  );
}

function ConsistencyMetric({
  label,
  value,
  good,
  bad,
}) {
  return (
    <View style={styles.consistencyMetric}>
      <Text style={styles.consistencyLabel}>
        {label}
      </Text>
      <Text
        style={[
          styles.consistencyValue,
          good && styles.goodValue,
          bad && styles.badValue,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

function OverviewPanel({
  elections,
  active,
  candidates,
  registeredVoters,
  ballots,
  style,
}) {
  const metrics = [
    {
      icon: 'file-tray-full-outline',
      label: 'Total elections',
      value: elections,
      tone: 'blue',
    },
    {
      icon: 'radio-button-on-outline',
      label: 'Active elections',
      value: active,
      tone: 'green',
    },
    {
      icon: 'people-outline',
      label: 'Candidates',
      value: candidates,
      tone: 'saffron',
    },
    {
      icon: 'person-outline',
      label: 'Registered voters',
      value:
        registeredVoters === undefined
          ? '—'
          : registeredVoters,
      tone: 'blue',
    },
    {
      icon: 'shield-checkmark-outline',
      label: 'Anonymous ballots',
      value: ballots,
      tone: 'green',
    },
  ];

  return (
    <View style={[styles.panel, style]}>
      <Text style={styles.panelTitle}>Overview</Text>

      <View style={styles.overviewGrid}>
        {metrics.map((metric) => (
          <View
            key={metric.label}
            style={styles.overviewMetric}
          >
            <View
              style={[
                styles.overviewIcon,
                metric.tone === 'green'
                  ? styles.toneGreen
                  : metric.tone === 'saffron'
                    ? styles.toneSaffron
                    : styles.toneBlue,
              ]}
            >
              <Ionicons
                name={metric.icon}
                size={20}
                color={
                  metric.tone === 'green'
                    ? colors.green
                    : metric.tone === 'saffron'
                      ? colors.saffron
                      : colors.primary
                }
              />
            </View>
            <View>
              <Text style={styles.overviewValue}>
                {metric.value}
              </Text>
              <Text style={styles.overviewLabel}>
                {metric.label}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function ActivityPanel({ activities, style }) {
  return (
    <View style={[styles.panel, style]}>
      <View style={styles.activityHeader}>
        <Text style={styles.panelTitle}>
          Current session activity
        </Text>
        <Text style={styles.sessionOnly}>
          SESSION ONLY
        </Text>
      </View>

      {activities.map((activity, index) => {
        const iconColor =
          activity.tone === 'green'
            ? colors.green
            : activity.tone === 'red'
              ? colors.danger
              : activity.tone === 'saffron'
                ? colors.saffron
                : colors.primary;

        return (
          <View
            key={activity.id}
            style={[
              styles.activityRow,
              index === activities.length - 1 &&
                styles.lastActivityRow,
            ]}
          >
            <View style={styles.activityIcon}>
              <Ionicons
                name={activity.icon}
                size={19}
                color={iconColor}
              />
            </View>
            <View style={styles.activityCopy}>
              <Text style={styles.activityTitle}>
                {activity.title}
              </Text>
              <Text style={styles.activityTime}>
                {formatDateTime(activity.time)}
              </Text>
            </View>
          </View>
        );
      })}

      <Text style={styles.activityFootnote}>
        Permanent administrator actions are preserved in
        the protected Audit & Reports workspace.
      </Text>
    </View>
  );
}

function StatusBadge({ status }) {
  const active = status === 'ACTIVE';
  const upcoming = status === 'UPCOMING';
  const badgeStyle = active
    ? styles.statusActive
    : upcoming
      ? styles.statusUpcoming
      : styles.statusClosed;
  const textColor = active
    ? colors.green
    : upcoming
      ? '#8A4B08'
      : colors.danger;

  return (
    <View style={[styles.statusBadge, badgeStyle]}>
      <View
        style={[
          styles.statusDot,
          { backgroundColor: textColor },
        ]}
      />
      <Text
        style={[
          styles.statusText,
          { color: textColor },
        ]}
      >
        {status}
      </Text>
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
    width: 60,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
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
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 28,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E2DA',
    backgroundColor: colors.surface,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandIcon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: colors.paleBlue,
  },
  brandText: {
    marginLeft: 11,
    color: colors.navy,
    fontSize: 20,
    fontWeight: '900',
  },
  brandSubtext: {
    marginLeft: 11,
    marginTop: 1,
    color: colors.textMuted,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.15,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  systemStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 38,
    marginRight: 24,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderRadius: 10,
  },
  systemStatusPassed: {
    borderColor: colors.greenBorder,
    backgroundColor: colors.paleGreen,
  },
  systemStatusWarning: {
    borderColor: '#F2D1A4',
    backgroundColor: colors.paleSaffron,
  },
  systemDot: {
    width: 8,
    height: 8,
    marginRight: 8,
    borderRadius: 4,
  },
  systemStatusText: {
    fontSize: 12,
    fontWeight: '800',
  },
  accountTextWrap: {
    alignItems: 'flex-end',
    marginRight: 16,
  },
  accountName: {
    color: colors.navy,
    fontSize: 13,
    fontWeight: '800',
  },
  accountRole: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 10,
  },
  logoutButton: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.blueBorder,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  logoutText: {
    marginLeft: 7,
    color: colors.primary,
    fontSize: 12,
    fontWeight: '800',
  },
  appBody: {
    flex: 1,
    flexDirection: 'row',
  },
  sidebar: {
    width: 245,
    paddingHorizontal: 14,
    paddingTop: 34,
    paddingBottom: 24,
    borderRightWidth: 1,
    borderRightColor: '#E5E2DA',
    backgroundColor: '#FFFEFB',
  },
  navItem: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 7,
    paddingHorizontal: 16,
    borderRadius: 11,
  },
  navItemCompact: {
    minHeight: 42,
    marginRight: 8,
    marginBottom: 0,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  navItemActive: {
    backgroundColor: colors.paleBlue,
  },
  navLabel: {
    flex: 1,
    marginLeft: 12,
    color: colors.navy,
    fontSize: 13,
    fontWeight: '700',
  },
  navLabelActive: {
    color: colors.primary,
    fontWeight: '800',
  },
  sidebarSecurity: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 'auto',
    padding: 14,
    borderWidth: 1,
    borderColor: colors.greenBorder,
    borderRadius: 12,
    backgroundColor: colors.paleGreen,
  },
  sidebarSecurityText: {
    flex: 1,
    marginLeft: 9,
    color: colors.green,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '750',
  },
  mobileNav: {
    flexGrow: 0,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: '#FFFEFB',
  },
  mobileNavContent: {
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  mainScroll: {
    flex: 1,
  },
  pageContent: {
    paddingHorizontal: 28,
    paddingTop: 34,
    paddingBottom: 50,
  },
  contentInner: {
    width: '100%',
    maxWidth: 1180,
    alignSelf: 'center',
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 26,
  },
  headingCopy: {
    flex: 1,
    marginRight: 24,
  },
  pageTitle: {
    color: colors.navy,
    fontSize: 34,
    lineHeight: 41,
    fontWeight: '900',
  },
  pageSubtitle: {
    marginTop: 7,
    color: colors.textMuted,
    fontSize: 15,
    lineHeight: 22,
  },
  tricolorAccent: {
    width: 250,
  },
  saffronLine: {
    height: 5,
    marginLeft: 50,
    borderRadius: 4,
    backgroundColor: colors.saffron,
  },
  whiteLine: {
    height: 5,
    marginHorizontal: 25,
    borderRadius: 4,
    backgroundColor: '#F3F0E8',
  },
  greenLine: {
    height: 5,
    marginRight: 50,
    borderRadius: 4,
    backgroundColor: colors.green,
  },
  messageBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderRadius: 11,
  },
  messageError: {
    borderColor: colors.redBorder,
    backgroundColor: colors.paleRed,
  },
  messageSuccess: {
    borderColor: colors.greenBorder,
    backgroundColor: colors.paleGreen,
  },
  messageInfo: {
    borderColor: colors.blueBorder,
    backgroundColor: colors.paleBlue,
  },
  messageText: {
    flex: 1,
    marginHorizontal: 9,
    fontSize: 12,
    lineHeight: 18,
  },
  messageAction: {
    fontSize: 12,
    fontWeight: '900',
  },
  integrityBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingVertical: 20,
    borderWidth: 1,
    borderRadius: 15,
  },
  integrityBannerPassed: {
    borderColor: colors.greenBorder,
    backgroundColor: colors.paleGreen,
  },
  integrityBannerWarning: {
    borderColor: '#F2D1A4',
    backgroundColor: colors.paleSaffron,
  },
  integrityBannerCompact: {
    alignItems: 'stretch',
    flexDirection: 'column',
  },
  integrityLead: {
    minWidth: 340,
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 24,
    borderRightWidth: 1,
    borderRightColor: '#D9E3D5',
  },
  integrityIcon: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 16,
    borderRadius: 32,
  },
  integrityIconPassed: {
    backgroundColor: '#E1F3DF',
  },
  integrityIconWarning: {
    backgroundColor: '#FFE9CA',
  },
  integrityLeadCopy: {
    flex: 1,
  },
  integrityLeadCompact: {
    minWidth: 0,
    paddingRight: 0,
    paddingBottom: 16,
    borderRightWidth: 0,
    borderBottomWidth: 1,
    borderBottomColor: '#D9E3D5',
  },
  integrityTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '900',
  },
  integrityTime: {
    marginTop: 5,
    color: colors.navy,
    fontSize: 11,
    fontWeight: '700',
  },
  assuranceList: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingLeft: 20,
  },
  assuranceListCompact: {
    flexDirection: 'column',
    paddingTop: 10,
    paddingLeft: 0,
  },
  assuranceItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 8,
  },
  assuranceItemCompact: {
    marginHorizontal: 0,
    paddingVertical: 7,
  },
  assuranceText: {
    flex: 1,
    marginLeft: 9,
    color: colors.navy,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '700',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: 16,
    marginBottom: 20,
  },
  primaryButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    marginBottom: 8,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: colors.primary,
  },
  primaryButtonText: {
    marginLeft: 8,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  secondaryButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    marginBottom: 8,
    paddingHorizontal: 18,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  secondaryButtonText: {
    marginLeft: 8,
    color: colors.primary,
    fontSize: 13,
    fontWeight: '800',
  },
  textButton: {
    minHeight: 42,
    justifyContent: 'center',
    marginBottom: 8,
    paddingHorizontal: 8,
  },
  textButtonText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
  buttonPressed: {
    opacity: 0.62,
  },
  buttonDisabled: {
    opacity: 0.68,
  },
  primaryGrid: {
    marginBottom: 18,
  },
  secondaryGrid: {
    marginBottom: 18,
  },
  rowLayout: {
    flexDirection: 'row',
    alignItems: 'stretch',
    marginHorizontal: -9,
  },
  leftColumn: {
    flex: 1,
    marginHorizontal: 9,
  },
  rightColumn: {
    flex: 1,
    marginHorizontal: 9,
  },
  panel: {
    marginBottom: 16,
    padding: 22,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    backgroundColor: colors.surface,
    shadowColor: '#102A43',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.035,
    shadowRadius: 7,
    elevation: 1,
  },
  primaryPanel: {
    minHeight: 265,
  },
  panelEyebrow: {
    color: colors.primary,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  panelTitle: {
    color: colors.navy,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '900',
  },
  electionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 18,
  },
  electionTitle: {
    flex: 1,
    marginRight: 12,
    color: colors.navy,
    fontSize: 23,
    lineHeight: 30,
    fontWeight: '900',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
  },
  statusActive: {
    backgroundColor: colors.paleGreen,
  },
  statusUpcoming: {
    backgroundColor: colors.paleSaffron,
  },
  statusClosed: {
    backgroundColor: colors.paleRed,
  },
  statusDot: {
    width: 6,
    height: 6,
    marginRight: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  metadataRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 13,
  },
  metadataText: {
    marginLeft: 7,
    color: colors.textMuted,
    fontSize: 13,
  },
  electionStats: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: 21,
  },
  electionStat: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 4,
  },
  electionStatText: {
    marginLeft: 7,
    color: colors.navy,
    fontSize: 12,
    fontWeight: '700',
  },
  electionStatDivider: {
    width: 1,
    height: 25,
    marginHorizontal: 18,
    backgroundColor: colors.border,
  },
  lockedResults: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 'auto',
    padding: 12,
    borderWidth: 1,
    borderColor: colors.blueBorder,
    borderRadius: 9,
    backgroundColor: '#F8FBFF',
  },
  lockedResultsText: {
    flex: 1,
    marginLeft: 8,
    color: colors.navy,
    fontSize: 11,
    lineHeight: 17,
  },
  consistencyMetrics: {
    flexDirection: 'row',
    marginTop: 26,
    paddingBottom: 22,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  consistencyMetric: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 76,
    paddingHorizontal: 7,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  consistencyLabel: {
    minHeight: 32,
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 15,
    textAlign: 'center',
  },
  consistencyValue: {
    marginTop: 8,
    color: colors.navy,
    fontSize: 24,
    fontWeight: '900',
  },
  goodValue: {
    color: colors.green,
    fontSize: 12,
  },
  badValue: {
    color: colors.danger,
    fontSize: 12,
  },
  protectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 19,
  },
  protectionLabel: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '800',
  },
  protectionDetail: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 10,
  },
  protectionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderRadius: 8,
  },
  protectionBadgeActive: {
    borderColor: colors.greenBorder,
    backgroundColor: colors.paleGreen,
  },
  protectionBadgeWarning: {
    borderColor: '#F2D1A4',
    backgroundColor: colors.paleSaffron,
  },
  protectionBadgeText: {
    marginLeft: 5,
    fontSize: 10,
    fontWeight: '900',
  },
  overviewGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 14,
  },
  overviewMetric: {
    width: '50%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  overviewIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    borderRadius: 11,
  },
  toneBlue: {
    backgroundColor: colors.paleBlue,
  },
  toneGreen: {
    backgroundColor: colors.paleGreen,
  },
  toneSaffron: {
    backgroundColor: colors.paleSaffron,
  },
  overviewValue: {
    color: colors.navy,
    fontSize: 17,
    fontWeight: '900',
  },
  overviewLabel: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '700',
  },
  activityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 7,
  },
  sessionOnly: {
    color: colors.textMuted,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  lastActivityRow: {
    borderBottomWidth: 0,
  },
  activityIcon: {
    width: 37,
    height: 37,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
    borderRadius: 10,
    backgroundColor: '#F7F9FB',
  },
  activityCopy: {
    flex: 1,
  },
  activityTitle: {
    color: colors.navy,
    fontSize: 11,
    fontWeight: '800',
  },
  activityTime: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 9,
  },
  activityFootnote: {
    marginTop: 9,
    color: colors.textMuted,
    fontSize: 9,
    lineHeight: 14,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 180,
  },
  emptyTitle: {
    marginTop: 11,
    color: colors.navy,
    fontSize: 14,
    fontWeight: '800',
  },
  emptyText: {
    maxWidth: 280,
    marginTop: 5,
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
  },
  privacyNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 13,
    borderRadius: 10,
    backgroundColor: colors.paleBlue,
  },
  privacyNoteText: {
    flex: 1,
    marginLeft: 8,
    color: '#3D5F85',
    fontSize: 11,
    lineHeight: 17,
  },
});

