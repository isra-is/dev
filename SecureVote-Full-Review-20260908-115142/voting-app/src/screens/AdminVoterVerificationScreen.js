// AdminVoterVerificationScreen.js - protected voter verification workspace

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
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

const API = Platform.OS === 'web'
  ? 'http://localhost:4000'
  : 'http://10.145.149.87:4000';

const colors = {
  background: '#FFFDF8',
  surface: '#FFFFFF',
  navy: '#102A43',
  muted: '#62748A',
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

const filters = [
  { key: 'ALL', label: 'All voters' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'VERIFIED', label: 'Verified' },
  { key: 'REJECTED', label: 'Rejected' },
];

const rejectionReasons = [
  { key: 'IDENTITY_MISMATCH', label: 'Identity mismatch' },
  { key: 'DUPLICATE_REGISTRATION', label: 'Duplicate registration' },
  { key: 'INELIGIBLE_CONSTITUENCY', label: 'Wrong constituency' },
  { key: 'DOCUMENTS_INCOMPLETE', label: 'Details incomplete' },
];

const statusPresentation = {
  PENDING: {
    label: 'PENDING REVIEW',
    color: '#B54708',
    background: colors.paleOrange,
    icon: 'time-outline',
  },
  VERIFIED: {
    label: 'VERIFIED',
    color: colors.green,
    background: colors.paleGreen,
    icon: 'checkmark-circle-outline',
  },
  REJECTED: {
    label: 'REJECTED',
    color: colors.danger,
    background: colors.paleRed,
    icon: 'close-circle-outline',
  },
};

function formatDate(value, includeTime = false) {
  if (!value) {
    return 'Not recorded';
  }

  const normalized = value.includes('T')
    ? value
    : value.replace(' ', 'T') + 'Z';
  const date = new Date(normalized);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(includeTime
      ? { hour: 'numeric', minute: '2-digit' }
      : {}),
  });
}

function calculateAge(dateOfBirth) {
  if (!dateOfBirth) {
    return null;
  }

  const birthDate = new Date(dateOfBirth + 'T00:00:00Z');

  if (Number.isNaN(birthDate.getTime())) {
    return null;
  }

  const today = new Date();
  let age = today.getUTCFullYear() - birthDate.getUTCFullYear();
  const monthDifference = today.getUTCMonth() - birthDate.getUTCMonth();

  if (
    monthDifference < 0 ||
    (
      monthDifference === 0 &&
      today.getUTCDate() < birthDate.getUTCDate()
    )
  ) {
    age -= 1;
  }

  return age;
}

function StatusBadge({ status }) {
  const presentation = statusPresentation[status]
    || statusPresentation.PENDING;

  return (
    <View
      style={[
        styles.statusBadge,
        { backgroundColor: presentation.background },
      ]}
    >
      <Ionicons
        name={presentation.icon}
        size={13}
        color={presentation.color}
      />
      <Text
        style={[
          styles.statusBadgeText,
          { color: presentation.color },
        ]}
      >
        {presentation.label}
      </Text>
    </View>
  );
}

function MetricCard({ icon, label, value, tone }) {
  const palette = tone === 'green'
    ? { color: colors.green, background: colors.paleGreen }
    : tone === 'orange'
      ? { color: colors.orange, background: colors.paleOrange }
      : tone === 'red'
        ? { color: colors.danger, background: colors.paleRed }
        : { color: colors.primary, background: colors.paleBlue };

  return (
    <View style={styles.metricCard}>
      <View
        style={[
          styles.metricIcon,
          { backgroundColor: palette.background },
        ]}
      >
        <Ionicons name={icon} size={19} color={palette.color} />
      </View>
      <View>
        <Text style={styles.metricValue}>{value}</Text>
        <Text style={styles.metricLabel}>{label}</Text>
      </View>
    </View>
  );
}

function DetailItem({ icon, label, value, wide }) {
  return (
    <View style={[styles.detailItem, wide && styles.detailItemWide]}>
      <View style={styles.detailIcon}>
        <Ionicons name={icon} size={17} color={colors.primary} />
      </View>
      <View style={styles.detailCopy}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue}>{value || 'Not recorded'}</Text>
      </View>
    </View>
  );
}

export default function AdminVoterVerificationScreen({ navigation }) {
  const { width } = useWindowDimensions();
  const compact = width < 900;
  const narrow = width < 620;

  const [profile, setProfile] = useState(null);
  const [data, setData] = useState({
    overview: {
      total: 0,
      pending: 0,
      verified: 0,
      rejected: 0,
    },
    voters: [],
  });
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedVoterId, setSelectedVoterId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingDecision, setPendingDecision] = useState('');
  const [rejectionReason, setRejectionReason] = useState(
    'IDENTITY_MISMATCH'
  );

  const selectedVoter = useMemo(
    () => data.voters.find(
      (voter) => voter.id === selectedVoterId
    ) || null,
    [data.voters, selectedVoterId]
  );

  const clearSession = useCallback(async () => {
    await AsyncStorage.multiRemove([
      'adminToken',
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
    const token = await AsyncStorage.getItem('adminToken');

    if (!token) {
      await clearSession();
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
      await clearSession();
      throw new Error('Your administrator session has expired.');
    }

    if (!response.ok) {
      throw new Error(
        body.error || 'The protected request could not be completed.'
      );
    }

    return body;
  }, [clearSession]);

  const loadVerification = useCallback(async (showRefresh = false) => {
    if (showRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError('');

    try {
      const query =
        'status=' + encodeURIComponent(filter) +
        '&q=' + encodeURIComponent(search.trim());

      const responses = await Promise.all([
        authorizedRequest('/api/admin/me'),
        authorizedRequest('/api/admin/voters/verification?' + query),
      ]);

      setProfile(responses[0]);
      setData({
        overview: responses[1].overview,
        voters: Array.isArray(responses[1].voters)
          ? responses[1].voters
          : [],
      });

      setSelectedVoterId((currentId) => {
        const exists = responses[1].voters?.some(
          (voter) => voter.id === currentId
        );

        return exists
          ? currentId
          : responses[1].voters?.[0]?.id || null;
      });
    } catch (err) {
      setError(
        err.message === 'Network request failed'
          ? 'Cannot reach the SecureVote backend.'
          : err.message
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [authorizedRequest, filter, search]);

  useEffect(() => {
    const delay = search.trim() ? 350 : 0;
    const timer = setTimeout(() => {
      loadVerification();
    }, delay);

    return () => clearTimeout(timer);
  }, [loadVerification]);

  async function confirmDecision() {
    if (!selectedVoter || !pendingDecision) {
      return;
    }

    const status = pendingDecision;
    const reasonCode = status === 'VERIFIED'
      ? 'ELIGIBILITY_CONFIRMED'
      : rejectionReason;

    setSaving(true);
    setError('');
    setNotice('');

    try {
      await authorizedRequest(
        '/api/admin/voters/' + selectedVoter.id + '/verification',
        {
          method: 'PATCH',
          body: JSON.stringify({
            status,
            reason_code: reasonCode,
          }),
        }
      );

      setPendingDecision('');
      setNotice(
        status === 'VERIFIED'
          ? 'Voter eligibility verified successfully.'
          : 'Voter registration rejected and voting access blocked.'
      );
      await loadVerification(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function startDecision(status) {
    setPendingDecision(status);
    setError('');
    setNotice('');
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingPage}>
          <View style={styles.loadingIcon}>
            <Ionicons
              name="person-add-outline"
              size={28}
              color={colors.primary}
            />
          </View>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingTitle}>
            Loading voter verification
          </Text>
          <Text style={styles.loadingText}>
            Opening the protected identity-review workspace.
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
            <Text style={styles.brandSub}>VOTER VERIFICATION</Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          {!narrow && profile && (
            <View style={styles.accountBlock}>
              <Text style={styles.accountName} numberOfLines={1}>
                {profile.full_name || profile.email}
              </Text>
              <Text style={styles.accountRole}>Election Administrator</Text>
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
              <Text style={styles.pageTitle}>Voter Verification</Text>
              <Text style={styles.pageSubtitle}>
                Review voter eligibility before voting access is granted. Ballot choices never appear in this workspace.
              </Text>
            </View>

            <Pressable
              disabled={refreshing}
              onPress={() => loadVerification(true)}
              style={({ pressed }) => [
                styles.primaryButton,
                (pressed || refreshing) && styles.pressed,
              ]}
            >
              {refreshing ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Ionicons name="refresh-outline" size={18} color="#FFFFFF" />
              )}
              <Text style={styles.primaryButtonText}>Refresh</Text>
            </Pressable>
          </View>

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
            <MetricCard
              icon="people-outline"
              label="Registered voters"
              value={data.overview.total}
            />
            <MetricCard
              icon="time-outline"
              label="Pending review"
              value={data.overview.pending}
              tone="orange"
            />
            <MetricCard
              icon="checkmark-circle-outline"
              label="Verified"
              value={data.overview.verified}
              tone="green"
            />
            <MetricCard
              icon="close-circle-outline"
              label="Rejected"
              value={data.overview.rejected}
              tone="red"
            />
          </View>

          <View style={styles.toolbar}>
            <View style={styles.filters}>
              {filters.map((item) => (
                <Pressable
                  key={item.key}
                  onPress={() => setFilter(item.key)}
                  style={({ pressed }) => [
                    styles.filterButton,
                    filter === item.key && styles.filterButtonActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[
                    styles.filterText,
                    filter === item.key && styles.filterTextActive,
                  ]}>
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.searchBox}>
              <Ionicons
                name="search-outline"
                size={17}
                color={colors.muted}
              />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search name, voter ID, constituency"
                placeholderTextColor="#8A9AB0"
                style={styles.searchInput}
                maxLength={100}
              />
            </View>
          </View>

          <View style={[
            styles.workspace,
            compact && styles.workspaceCompact,
          ]}>
            <View style={[
              styles.voterList,
              compact && styles.voterListCompact,
            ]}>
              <View style={styles.listHeading}>
                <View>
                  <Text style={styles.sectionTitle}>Voter records</Text>
                  <Text style={styles.sectionSubtitle}>
                    Identity details only. No ballot selections.
                  </Text>
                </View>
                <Text style={styles.shownText}>
                  {data.voters.length} shown
                </Text>
              </View>

              {data.voters.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons
                    name="search-outline"
                    size={26}
                    color={colors.muted}
                  />
                  <Text style={styles.emptyTitle}>No matching voters</Text>
                  <Text style={styles.emptyText}>
                    Change the status filter or search terms.
                  </Text>
                </View>
              ) : data.voters.map((voter) => {
                const selected = voter.id === selectedVoterId;

                return (
                  <Pressable
                    key={voter.id}
                    onPress={() => {
                      setSelectedVoterId(voter.id);
                      setPendingDecision('');
                    }}
                    style={({ pressed }) => [
                      styles.voterRow,
                      selected && styles.voterRowSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.voterAvatar}>
                      <Text style={styles.voterAvatarText}>
                        {(voter.full_name || 'V').slice(0, 1).toUpperCase()}
                      </Text>
                    </View>
                    <View style={styles.voterRowCopy}>
                      <Text style={styles.voterName} numberOfLines={1}>
                        {voter.full_name}
                      </Text>
                      <Text style={styles.voterMeta} numberOfLines={1}>
                        {voter.voter_id} - {voter.constituency}
                      </Text>
                    </View>
                    <StatusBadge status={voter.verification_status} />
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.detailColumn}>
              {!selectedVoter ? (
                <View style={styles.detailEmpty}>
                  <View style={styles.detailEmptyIcon}>
                    <Ionicons
                      name="person-outline"
                      size={29}
                      color={colors.primary}
                    />
                  </View>
                  <Text style={styles.detailEmptyTitle}>Select a voter</Text>
                  <Text style={styles.detailEmptyText}>
                    The protected eligibility record will appear here.
                  </Text>
                </View>
              ) : (
                <View style={styles.detailCard}>
                  <View style={styles.detailHeading}>
                    <View style={styles.detailHeadingCopy}>
                      <Text style={styles.eyebrow}>ELIGIBILITY RECORD</Text>
                      <Text style={styles.detailTitle}>
                        {selectedVoter.full_name}
                      </Text>
                      <Text style={styles.detailSubtitle}>
                        Registered {formatDate(selectedVoter.created_at)}
                      </Text>
                    </View>
                    <StatusBadge status={selectedVoter.verification_status} />
                  </View>

                  <View style={[
                    styles.detailsGrid,
                    narrow && styles.detailsGridNarrow,
                  ]}>
                    <DetailItem
                      icon="card-outline"
                      label="Voter / EPIC ID"
                      value={selectedVoter.voter_id}
                    />
                    <DetailItem
                      icon="calendar-outline"
                      label="Date of birth"
                      value={
                        formatDate(selectedVoter.date_of_birth) +
                        (calculateAge(selectedVoter.date_of_birth) !== null
                          ? ' (' + calculateAge(selectedVoter.date_of_birth) + ' years)'
                          : '')
                      }
                    />
                    <DetailItem
                      icon="map-outline"
                      label="State"
                      value={selectedVoter.state}
                    />
                    <DetailItem
                      icon="location-outline"
                      label="Constituency"
                      value={selectedVoter.constituency}
                    />
                    <DetailItem
                      icon="call-outline"
                      label="Registered mobile"
                      value={selectedVoter.masked_phone}
                    />
                    <DetailItem
                      icon="mail-outline"
                      label="Registered email"
                      value={selectedVoter.masked_email}
                    />
                  </View>

                  {selectedVoter.reviewed_at && (
                    <View style={styles.reviewHistory}>
                      <Ionicons
                        name="document-text-outline"
                        size={18}
                        color={colors.primary}
                      />
                      <View style={styles.reviewHistoryCopy}>
                        <Text style={styles.reviewHistoryTitle}>
                          Last reviewed {formatDate(
                            selectedVoter.reviewed_at,
                            true
                          )}
                        </Text>
                        <Text style={styles.reviewHistoryText}>
                          Reviewer: {selectedVoter.reviewer_name || 'SecureVote migration'}
                          {selectedVoter.decision_reason
                            ? ' - ' + selectedVoter.decision_reason.replace(/_/g, ' ')
                            : ''}
                        </Text>
                      </View>
                    </View>
                  )}

                  <View style={styles.decisionSection}>
                    <Text style={styles.decisionTitle}>Verification decision</Text>
                    <Text style={styles.decisionText}>
                      Verify only after confirming the voter ID, age, state, and constituency. The decision is permanently audited.
                    </Text>

                    <View style={styles.decisionButtons}>
                      {selectedVoter.verification_status !== 'VERIFIED' && (
                        <Pressable
                          disabled={saving}
                          onPress={() => startDecision('VERIFIED')}
                          style={({ pressed }) => [
                            styles.verifyButton,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Ionicons
                            name="checkmark-circle-outline"
                            size={18}
                            color="#FFFFFF"
                          />
                          <Text style={styles.decisionButtonText}>
                            Verify voter
                          </Text>
                        </Pressable>
                      )}

                      {selectedVoter.verification_status !== 'REJECTED' && (
                        <Pressable
                          disabled={saving}
                          onPress={() => startDecision('REJECTED')}
                          style={({ pressed }) => [
                            styles.rejectButton,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Ionicons
                            name="close-circle-outline"
                            size={18}
                            color={colors.danger}
                          />
                          <Text style={styles.rejectButtonText}>
                            Reject registration
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  </View>

                  {pendingDecision === 'REJECTED' && (
                    <View style={styles.reasonSection}>
                      <Text style={styles.reasonTitle}>Select rejection reason</Text>
                      <View style={styles.reasonOptions}>
                        {rejectionReasons.map((reason) => (
                          <Pressable
                            key={reason.key}
                            onPress={() => setRejectionReason(reason.key)}
                            style={({ pressed }) => [
                              styles.reasonButton,
                              rejectionReason === reason.key &&
                                styles.reasonButtonActive,
                              pressed && styles.pressed,
                            ]}
                          >
                            <Ionicons
                              name={
                                rejectionReason === reason.key
                                  ? 'radio-button-on'
                                  : 'radio-button-off'
                              }
                              size={16}
                              color={
                                rejectionReason === reason.key
                                  ? colors.danger
                                  : colors.muted
                              }
                            />
                            <Text style={[
                              styles.reasonButtonText,
                              rejectionReason === reason.key &&
                                styles.reasonButtonTextActive,
                            ]}>
                              {reason.label}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  )}

                  {!!pendingDecision && (
                    <View style={
                      pendingDecision === 'VERIFIED'
                        ? styles.confirmGreen
                        : styles.confirmRed
                    }>
                      <View style={styles.confirmCopy}>
                        <Text style={styles.confirmTitle}>
                          Confirm {pendingDecision === 'VERIFIED'
                            ? 'voter verification'
                            : 'registration rejection'}
                        </Text>
                        <Text style={styles.confirmText}>
                          {pendingDecision === 'VERIFIED'
                            ? 'This grants voting access for eligible constituency elections.'
                            : 'This blocks voting access. A voter who already participated cannot be rejected.'}
                        </Text>
                      </View>
                      <View style={styles.confirmActions}>
                        <Pressable
                          disabled={saving}
                          onPress={() => setPendingDecision('')}
                          style={styles.cancelButton}
                        >
                          <Text style={styles.cancelText}>Cancel</Text>
                        </Pressable>
                        <Pressable
                          disabled={saving}
                          onPress={confirmDecision}
                          style={({ pressed }) => [
                            styles.confirmButton,
                            pendingDecision === 'VERIFIED'
                              ? styles.confirmButtonGreen
                              : styles.confirmButtonRed,
                            pressed && styles.pressed,
                          ]}
                        >
                          {saving && (
                            <ActivityIndicator color="#FFFFFF" />
                          )}
                          <Text style={styles.confirmButtonText}>
                            Confirm decision
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  )}
                </View>
              )}
            </View>
          </View>

          <View style={styles.privacyNote}>
            <Ionicons
              name="eye-off-outline"
              size={19}
              color={colors.primary}
            />
            <Text style={styles.privacyText}>
              This workspace reads voter identity and eligibility records only. It never queries candidate choices or connects a voter to an anonymous ballot.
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
    color: colors.muted,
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
    color: colors.muted,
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
    maxWidth: 680,
    marginTop: 5,
    color: colors.muted,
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
    gap: 11,
  },
  metricsNarrow: {
    flexDirection: 'column',
  },
  metricCard: {
    flex: 1,
    minHeight: 76,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  metricIcon: {
    width: 39,
    height: 39,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricValue: {
    color: colors.navy,
    fontSize: 19,
    fontWeight: '900',
  },
  metricLabel: {
    marginTop: 2,
    color: colors.muted,
    fontSize: 8,
    fontWeight: '800',
  },
  toolbar: {
    marginTop: 18,
    gap: 11,
  },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterButton: {
    minHeight: 34,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterButtonActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  filterText: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '900',
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
  searchBox: {
    minHeight: 42,
    maxWidth: 470,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    minHeight: 40,
    color: colors.navy,
    fontSize: 11,
    outlineStyle: 'none',
  },
  workspace: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
  },
  workspaceCompact: {
    flexDirection: 'column',
  },
  voterList: {
    width: 430,
    gap: 8,
  },
  voterListCompact: {
    width: '100%',
  },
  listHeading: {
    marginBottom: 4,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  sectionTitle: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: '900',
  },
  sectionSubtitle: {
    marginTop: 3,
    color: colors.muted,
    fontSize: 9,
  },
  shownText: {
    color: colors.muted,
    fontSize: 9,
    fontWeight: '900',
  },
  voterRow: {
    minHeight: 67,
    padding: 11,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  voterRowSelected: {
    borderColor: colors.primary,
    backgroundColor: '#F7FAFF',
  },
  voterAvatar: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voterAvatarText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '900',
  },
  voterRowCopy: {
    flex: 1,
  },
  voterName: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '900',
  },
  voterMeta: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 9,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusBadgeText: {
    fontSize: 7,
    fontWeight: '900',
    letterSpacing: 0.35,
  },
  detailColumn: {
    flex: 1,
    width: '100%',
  },
  detailCard: {
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  detailHeading: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 14,
  },
  detailHeadingCopy: {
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
  },
  detailSubtitle: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 9,
  },
  detailsGrid: {
    marginTop: 17,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  detailsGridNarrow: {
    flexDirection: 'column',
  },
  detailItem: {
    width: '48%',
    minHeight: 62,
    padding: 11,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  detailItemWide: {
    width: '100%',
  },
  detailIcon: {
    width: 31,
    height: 31,
    borderRadius: 9,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailCopy: {
    flex: 1,
  },
  detailLabel: {
    color: colors.muted,
    fontSize: 8,
    fontWeight: '800',
  },
  detailValue: {
    marginTop: 3,
    color: colors.navy,
    fontSize: 10,
    fontWeight: '900',
  },
  reviewHistory: {
    marginTop: 15,
    padding: 12,
    borderWidth: 1,
    borderColor: '#BFD2F2',
    borderRadius: 10,
    backgroundColor: colors.paleBlue,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  reviewHistoryCopy: {
    flex: 1,
  },
  reviewHistoryTitle: {
    color: colors.navy,
    fontSize: 10,
    fontWeight: '900',
  },
  reviewHistoryText: {
    marginTop: 3,
    color: colors.muted,
    fontSize: 8,
  },
  decisionSection: {
    marginTop: 17,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  decisionTitle: {
    color: colors.navy,
    fontSize: 13,
    fontWeight: '900',
  },
  decisionText: {
    maxWidth: 590,
    marginTop: 4,
    color: colors.muted,
    fontSize: 9,
    lineHeight: 14,
  },
  decisionButtons: {
    marginTop: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  verifyButton: {
    minHeight: 39,
    paddingHorizontal: 14,
    borderRadius: 9,
    backgroundColor: colors.green,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  decisionButtonText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
  },
  rejectButton: {
    minHeight: 39,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#F2B8B2',
    borderRadius: 9,
    backgroundColor: colors.paleRed,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  rejectButtonText: {
    color: colors.danger,
    fontSize: 10,
    fontWeight: '900',
  },
  reasonSection: {
    marginTop: 14,
    padding: 13,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
  },
  reasonTitle: {
    color: colors.navy,
    fontSize: 10,
    fontWeight: '900',
  },
  reasonOptions: {
    marginTop: 9,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  reasonButton: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  reasonButtonActive: {
    borderColor: '#F2B8B2',
    backgroundColor: colors.paleRed,
  },
  reasonButtonText: {
    color: colors.muted,
    fontSize: 9,
    fontWeight: '800',
  },
  reasonButtonTextActive: {
    color: colors.danger,
  },
  confirmGreen: {
    marginTop: 13,
    padding: 13,
    borderWidth: 1,
    borderColor: '#98D5A8',
    borderRadius: 10,
    backgroundColor: colors.paleGreen,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  confirmRed: {
    marginTop: 13,
    padding: 13,
    borderWidth: 1,
    borderColor: '#F2B8B2',
    borderRadius: 10,
    backgroundColor: colors.paleRed,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  confirmCopy: {
    flex: 1,
  },
  confirmTitle: {
    color: colors.navy,
    fontSize: 10,
    fontWeight: '900',
  },
  confirmText: {
    marginTop: 3,
    color: colors.muted,
    fontSize: 8,
    lineHeight: 13,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 7,
  },
  cancelButton: {
    minHeight: 35,
    paddingHorizontal: 11,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    color: colors.navy,
    fontSize: 9,
    fontWeight: '900',
  },
  confirmButton: {
    minHeight: 35,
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
  confirmButtonRed: {
    backgroundColor: colors.danger,
  },
  confirmButtonText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
  },
  emptyCard: {
    minHeight: 160,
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
    marginTop: 4,
    color: colors.muted,
    fontSize: 9,
  },
  detailEmpty: {
    minHeight: 340,
    padding: 28,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailEmptyIcon: {
    width: 58,
    height: 58,
    borderRadius: 17,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailEmptyTitle: {
    marginTop: 12,
    color: colors.navy,
    fontSize: 16,
    fontWeight: '900',
  },
  detailEmptyText: {
    marginTop: 5,
    color: colors.muted,
    fontSize: 10,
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
    fontSize: 10,
    lineHeight: 16,
  },
  loadingPage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingIcon: {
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
    color: colors.muted,
    fontSize: 10,
  },
  pressed: {
    opacity: 0.7,
  },
});
