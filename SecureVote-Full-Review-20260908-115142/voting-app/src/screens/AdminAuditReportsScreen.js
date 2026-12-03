// AdminAuditReportsScreen.js - protected administrator audit trail

import React, { useCallback, useEffect, useMemo, useState } from 'react';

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
    : 'http://10.145.149.87:4000';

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

const filters = [
  { key: 'ALL', label: 'All activity' },
  { key: 'AUTHENTICATION', label: 'Authentication' },
  { key: 'SECURITY', label: 'Integrity checks' },
  { key: 'ELECTION', label: 'Election changes' },
  { key: 'VERIFICATION', label: 'Voter verification' },
  { key: 'BLOCKCHAIN', label: 'Blockchain proofs' },
];

function formatDateTime(value) {
  if (!value) {
    return 'Time unavailable';
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Time unavailable';
  }

  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function shortHash(value) {
  if (!value) {
    return 'Genesis entry';
  }

  return value.slice(0, 12) + '...';
}

function humanizeKey(value) {
  return String(value || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function displayValue(value) {
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }

  if (value === null || value === undefined) {
    return 'Not recorded';
  }

  return String(value);
}

function actionPresentation(action) {
  const presentations = {
    ADMIN_LOGIN_SUCCEEDED: {
      label: 'Administrator signed in',
      icon: 'key-outline',
      color: colors.primary,
      background: colors.paleBlue,
    },
    ADMIN_LOGIN_FAILED: {
      label: 'Administrator sign-in denied',
      icon: 'alert-circle-outline',
      color: colors.danger,
      background: colors.paleRed,
    },
    INTEGRITY_CHECK_COMPLETED: {
      label: 'Integrity verification completed',
      icon: 'shield-checkmark-outline',
      color: colors.green,
      background: colors.paleGreen,
    },
    ELECTION_CREATED: {
      label: 'Election created',
      icon: 'calendar-outline',
      color: colors.saffron,
      background: colors.paleSaffron,
    },
    CANDIDATE_CREATED: {
      label: 'Candidate added',
      icon: 'people-outline',
      color: colors.saffron,
      background: colors.paleSaffron,
    },
    ELECTION_STATUS_CHANGED: {
      label: 'Election status changed',
      icon: 'swap-horizontal-outline',
      color: colors.primary,
      background: colors.paleBlue,
    },
    VOTER_VERIFICATION_CHANGED: {
      label: 'Voter verification decision recorded',
      icon: 'person-add-outline',
      color: colors.green,
      background: colors.paleGreen,
    },
    BALLOT_PROOF_ANCHORED: {
      label: 'Anonymous ballot proof anchored',
      icon: 'link-outline',
      color: colors.green,
      background: colors.paleGreen,
    },
  };

  return presentations[action] || {
    label: humanizeKey(action),
    icon: 'document-text-outline',
    color: colors.primary,
    background: colors.paleBlue,
  };
}

function entryCategory(entry) {
  if (entry.resource_type === 'CANDIDATE') {
    return 'ELECTION';
  }

  if (entry.resource_type === 'VERIFICATION') {
    return 'VERIFICATION';
  }

  return entry.resource_type;
}

function safeDetails(details) {
  const forbidden = [
    'password',
    'otp',
    'token',
    'secret',
    'voter',
    'phone',
    'email',
    'choice',
  ];

  return Object.entries(details || {})
    .filter(([key]) =>
      forbidden.every(
        (word) => !key.toLowerCase().includes(word)
      )
    )
    .slice(0, 6);
}

export default function AdminAuditReportsScreen({ navigation }) {
  const { width } = useWindowDimensions();
  const compact = width < 760;

  const [profile, setProfile] = useState(null);
  const [audit, setAudit] = useState(null);
  const [filter, setFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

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
            'Unable to load administrator audit data.'
        );
      }

      return body;
    },
    [clearAdminSession]
  );

  const loadAudit = useCallback(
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
          authorizedRequest('/api/admin/audit?limit=100'),
        ]);

        setProfile(responses[0]);
        setAudit(responses[1]);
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
    [authorizedRequest]
  );

  useEffect(() => {
    loadAudit();
  }, []);

  const filteredEntries = useMemo(() => {
    const entries = Array.isArray(audit?.entries)
      ? audit.entries
      : [];

    if (filter === 'ALL') {
      return entries;
    }

    return entries.filter(
      (entry) => entryCategory(entry) === filter
    );
  }, [audit, filter]);

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingPage}>
        <View style={styles.loadingIcon}>
          <Ionicons
            name="document-text-outline"
            size={30}
            color={colors.primary}
          />
        </View>
        <ActivityIndicator
          size="large"
          color={colors.primary}
        />
        <Text style={styles.loadingText}>
          Verifying the administrator audit trail...
        </Text>
      </SafeAreaView>
    );
  }

  const integrityPassed =
    audit?.integrity?.valid === true;
  const latestEntry = audit?.entries?.[0] || null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <View style={styles.brandRow}>
          <View style={styles.brandIcon}>
            <Ionicons
              name="shield-checkmark"
              size={23}
              color={colors.primary}
            />
          </View>
          <View>
            <Text style={styles.brandText}>
              SecureVote
            </Text>
            <Text style={styles.brandSubtext}>
              AUDIT & REPORTS
            </Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          {!compact && profile ? (
            <View style={styles.accountCopy}>
              <Text style={styles.accountName}>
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
            style={({ pressed }) => [
              styles.headerButton,
              pressed && styles.buttonPressed,
            ]}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Return to administrator overview"
          >
            <Ionicons
              name="arrow-back-outline"
              size={19}
              color={colors.primary}
            />
            {!compact ? (
              <Text style={styles.headerButtonText}>
                Overview
              </Text>
            ) : null}
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.headerButton,
              pressed && styles.buttonPressed,
            ]}
            onPress={clearAdminSession}
            accessibilityRole="button"
            accessibilityLabel="Sign out of administrator account"
          >
            <Ionicons
              name="log-out-outline"
              size={19}
              color={colors.primary}
            />
            {!compact ? (
              <Text style={styles.headerButtonText}>
                Sign out
              </Text>
            ) : null}
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.page}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadAudit(true)}
            tintColor={colors.primary}
          />
        }
      >
        <View style={styles.content}>
          <View style={styles.headingRow}>
            <View style={styles.headingCopy}>
              <Text style={styles.title}>
                Administrator Audit & Reports
              </Text>
              <Text style={styles.subtitle}>
                A permanent record of protected administrator
                and election-management activity.
              </Text>
            </View>

            <Pressable
              style={({ pressed }) => [
                styles.refreshButton,
                pressed && styles.buttonPressed,
              ]}
              onPress={() => loadAudit(true)}
              disabled={refreshing}
              accessibilityRole="button"
              accessibilityLabel="Refresh administrator audit log"
            >
              <Ionicons
                name="refresh-outline"
                size={20}
                color="#FFFFFF"
              />
              <Text style={styles.refreshButtonText}>
                Refresh
              </Text>
            </Pressable>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Ionicons
                name="alert-circle-outline"
                size={21}
                color={colors.danger}
              />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <View
            style={[
              styles.integrityBanner,
              integrityPassed
                ? styles.integrityPassed
                : styles.integrityWarning,
            ]}
          >
            <View style={styles.integrityCopyRow}>
              <View
                style={[
                  styles.integrityIcon,
                  integrityPassed
                    ? styles.integrityIconPassed
                    : styles.integrityIconWarning,
                ]}
              >
                <Ionicons
                  name={
                    integrityPassed
                      ? 'shield-checkmark-outline'
                      : 'warning-outline'
                  }
                  size={27}
                  color={
                    integrityPassed
                      ? colors.green
                      : colors.danger
                  }
                />
              </View>
              <View style={styles.integrityTextWrap}>
                <Text style={styles.integrityTitle}>
                  {integrityPassed
                    ? 'Audit chain verified'
                    : 'Audit chain requires attention'}
                </Text>
                <Text style={styles.integrityText}>
                  {Number(
                    audit?.integrity?.entries_checked || 0
                  )}{' '}
                  append-only entries were cryptographically
                  checked.
                </Text>
              </View>
            </View>

            <View style={styles.hashBadge}>
              <Text style={styles.hashLabel}>
                LATEST HASH
              </Text>
              <Text style={styles.hashValue}>
                {shortHash(
                  audit?.integrity?.latest_hash
                )}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.summaryGrid,
              !compact && styles.summaryGridWide,
            ]}
          >
            <SummaryCard
              icon="document-text-outline"
              label="Permanent entries"
              value={String(audit?.total_entries || 0)}
              tone="blue"
              wide={!compact}
            />
            <SummaryCard
              icon="shield-checkmark-outline"
              label="Chain status"
              value={integrityPassed ? 'Verified' : 'Attention'}
              tone={integrityPassed ? 'green' : 'red'}
              wide={!compact}
            />
            <SummaryCard
              icon="time-outline"
              label="Latest recorded event"
              value={
                latestEntry
                  ? formatDateTime(latestEntry.created_at)
                  : 'No entries yet'
              }
              tone="saffron"
              wide={!compact}
            />
          </View>

          <View style={styles.sectionHeadingRow}>
            <View>
              <Text style={styles.sectionTitle}>
                Recorded activity
              </Text>
              <Text style={styles.sectionSubtitle}>
                Newest permanent entries are shown first.
              </Text>
            </View>
            <Text style={styles.resultCount}>
              {filteredEntries.length} shown
            </Text>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {filters.map((item) => {
              const active = filter === item.key;

              return (
                <Pressable
                  key={item.key}
                  style={({ pressed }) => [
                    styles.filterChip,
                    active && styles.filterChipActive,
                    pressed && styles.buttonPressed,
                  ]}
                  onPress={() => setFilter(item.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text
                    style={[
                      styles.filterText,
                      active && styles.filterTextActive,
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {filteredEntries.length === 0 ? (
            <View style={styles.emptyState}>
              <Ionicons
                name="document-text-outline"
                size={34}
                color={colors.textMuted}
              />
              <Text style={styles.emptyTitle}>
                No matching audit entries
              </Text>
              <Text style={styles.emptyText}>
                Administrator actions will appear here as
                they are securely recorded.
              </Text>
            </View>
          ) : (
            <View style={styles.entriesList}>
              {filteredEntries.map((entry) => (
                <AuditEntry
                  key={entry.id}
                  entry={entry}
                  compact={compact}
                />
              ))}
            </View>
          )}

          {audit?.has_more ? (
            <Text style={styles.moreText}>
              Showing the newest 100 entries. Older records
              remain preserved in the database.
            </Text>
          ) : null}

          <View style={styles.privacyNote}>
            <Ionicons
              name="eye-off-outline"
              size={19}
              color={colors.primary}
            />
            <Text style={styles.privacyText}>
              This log never stores passwords, OTPs, access
              tokens, voter identities or ballot choices.
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function SummaryCard({ icon, label, value, tone, wide }) {
  const toneStyle =
    tone === 'green'
      ? styles.toneGreen
      : tone === 'saffron'
        ? styles.toneSaffron
        : tone === 'red'
          ? styles.toneRed
          : styles.toneBlue;

  const iconColor =
    tone === 'green'
      ? colors.green
      : tone === 'saffron'
        ? colors.saffron
        : tone === 'red'
          ? colors.danger
          : colors.primary;

  return (
    <View style={[styles.summaryCard, wide && styles.summaryCardWide]}>
      <View style={[styles.summaryIcon, toneStyle]}>
        <Ionicons name={icon} size={22} color={iconColor} />
      </View>
      <View style={styles.summaryCopy}>
        <Text style={styles.summaryValue}>{value}</Text>
        <Text style={styles.summaryLabel}>{label}</Text>
      </View>
    </View>
  );
}

function AuditEntry({ entry, compact }) {
  const presentation = actionPresentation(entry.action);
  const details = safeDetails(entry.details);
  const successful = entry.outcome === 'SUCCESS';

  return (
    <View style={styles.entryCard}>
      <View
        style={[
          styles.entryTop,
          compact && styles.entryTopCompact,
        ]}
      >
        <View style={styles.entryIdentity}>
          <View
            style={[
              styles.entryIcon,
              { backgroundColor: presentation.background },
            ]}
          >
            <Ionicons
              name={presentation.icon}
              size={21}
              color={presentation.color}
            />
          </View>
          <View style={styles.entryTitleWrap}>
            <Text style={styles.entryTitle}>
              {presentation.label}
            </Text>
            <Text style={styles.entryMeta}>
              {entry.actor_name} -{' '}
              {entry.administrator_role || 'No authenticated role'}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.outcomeBadge,
            successful
              ? styles.outcomeSuccess
              : styles.outcomeWarning,
          ]}
        >
          <Text
            style={[
              styles.outcomeText,
              successful
                ? styles.outcomeTextSuccess
                : styles.outcomeTextWarning,
            ]}
          >
            {entry.outcome}
          </Text>
        </View>
      </View>

      <Text style={styles.entryTime}>
        {formatDateTime(entry.created_at)}
      </Text>

      {details.length > 0 ? (
        <View style={styles.detailsGrid}>
          {details.map(([key, value]) => (
            <View key={key} style={styles.detailItem}>
              <Text style={styles.detailLabel}>
                {humanizeKey(key)}
              </Text>
              <Text style={styles.detailValue}>
                {displayValue(value)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.entryFooter}>
        <Text style={styles.footerMeta}>
          {humanizeKey(entry.resource_type)}
          {entry.resource_id
            ? ' #' + entry.resource_id
            : ''}
        </Text>
        <Text style={styles.footerHash}>
          Hash {shortHash(entry.entry_hash)}
        </Text>
      </View>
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
    gap: 14,
  },
  loadingIcon: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '600',
  },
  topBar: {
    minHeight: 62,
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    marginRight: 10,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: {
    color: colors.navy,
    fontSize: 18,
    fontWeight: '900',
  },
  brandSubtext: {
    marginTop: 1,
    color: colors.textMuted,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  accountCopy: {
    alignItems: 'flex-end',
    marginRight: 8,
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
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: colors.blueBorder,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: colors.surface,
  },
  headerButtonText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '800',
  },
  buttonPressed: {
    opacity: 0.72,
  },
  scroll: {
    flex: 1,
  },
  page: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 34,
    paddingBottom: 40,
  },
  content: {
    width: '100%',
    maxWidth: 1180,
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 20,
    marginBottom: 22,
  },
  headingCopy: {
    flex: 1,
  },
  title: {
    color: colors.navy,
    fontSize: 30,
    fontWeight: '900',
  },
  subtitle: {
    maxWidth: 680,
    marginTop: 7,
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 21,
  },
  refreshButton: {
    minHeight: 44,
    paddingHorizontal: 17,
    borderRadius: 11,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  refreshButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  errorBox: {
    marginBottom: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.redBorder,
    borderRadius: 12,
    backgroundColor: colors.paleRed,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  errorText: {
    flex: 1,
    color: colors.danger,
    fontSize: 13,
    fontWeight: '700',
  },
  integrityBanner: {
    padding: 20,
    borderWidth: 1,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 18,
  },
  integrityPassed: {
    backgroundColor: colors.paleGreen,
    borderColor: colors.greenBorder,
  },
  integrityWarning: {
    backgroundColor: colors.paleRed,
    borderColor: colors.redBorder,
  },
  integrityCopyRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  integrityIcon: {
    width: 52,
    height: 52,
    marginRight: 14,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  integrityIconPassed: {
    backgroundColor: '#E1F4E4',
  },
  integrityIconWarning: {
    backgroundColor: '#FFE2DE',
  },
  integrityTextWrap: {
    flex: 1,
  },
  integrityTitle: {
    color: colors.navy,
    fontSize: 18,
    fontWeight: '900',
  },
  integrityText: {
    marginTop: 4,
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },
  hashBadge: {
    minWidth: 130,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.75)',
  },
  hashLabel: {
    color: colors.textMuted,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  hashValue: {
    marginTop: 3,
    color: colors.navy,
    fontSize: 11,
    fontWeight: '800',
  },
  summaryGrid: {
    marginTop: 18,
    gap: 12,
  },
  summaryGridWide: {
    flexDirection: 'row',
  },
  summaryCard: {
    minHeight: 92,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryCardWide: {
    flex: 1,
  },
  summaryIcon: {
    width: 44,
    height: 44,
    marginRight: 13,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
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
  toneRed: {
    backgroundColor: colors.paleRed,
  },
  summaryCopy: {
    flex: 1,
  },
  summaryValue: {
    color: colors.navy,
    fontSize: 17,
    fontWeight: '900',
  },
  summaryLabel: {
    marginTop: 4,
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },
  sectionHeadingRow: {
    marginTop: 30,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    color: colors.navy,
    fontSize: 20,
    fontWeight: '900',
  },
  sectionSubtitle: {
    marginTop: 4,
    color: colors.textMuted,
    fontSize: 12,
  },
  resultCount: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
  },
  filterRow: {
    paddingVertical: 16,
    gap: 9,
  },
  filterChip: {
    minHeight: 38,
    paddingHorizontal: 15,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 19,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  filterText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '800',
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
  entriesList: {
    gap: 12,
  },
  entryCard: {
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  entryTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 14,
  },
  entryTopCompact: {
    flexWrap: 'wrap',
  },
  entryIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  entryIcon: {
    width: 42,
    height: 42,
    marginRight: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryTitleWrap: {
    flex: 1,
  },
  entryTitle: {
    color: colors.navy,
    fontSize: 14,
    fontWeight: '900',
  },
  entryMeta: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 11,
  },
  outcomeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
  },
  outcomeSuccess: {
    backgroundColor: colors.paleGreen,
  },
  outcomeWarning: {
    backgroundColor: colors.paleRed,
  },
  outcomeText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  outcomeTextSuccess: {
    color: colors.green,
  },
  outcomeTextWarning: {
    color: colors.danger,
  },
  entryTime: {
    marginTop: 10,
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  detailsGrid: {
    marginTop: 13,
    paddingTop: 13,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  detailItem: {
    minWidth: 150,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 9,
    backgroundColor: '#F8FAFC',
  },
  detailLabel: {
    color: colors.textMuted,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  detailValue: {
    marginTop: 3,
    color: colors.navy,
    fontSize: 11,
    fontWeight: '700',
  },
  entryFooter: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  footerMeta: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '800',
  },
  footerHash: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: '800',
  },
  emptyState: {
    minHeight: 220,
    padding: 28,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    marginTop: 12,
    color: colors.navy,
    fontSize: 16,
    fontWeight: '900',
  },
  emptyText: {
    maxWidth: 420,
    marginTop: 6,
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  moreText: {
    marginTop: 12,
    color: colors.textMuted,
    fontSize: 11,
    textAlign: 'center',
  },
  privacyNote: {
    marginTop: 18,
    padding: 14,
    borderRadius: 11,
    backgroundColor: colors.paleBlue,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  privacyText: {
    flex: 1,
    color: colors.primaryDark,
    fontSize: 11,
    lineHeight: 17,
  },
});
