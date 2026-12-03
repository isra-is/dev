[CmdletBinding()]
param(
  [string]$ProjectRoot = 'C:\dev\voting-app',
  [string]$BackupBase = 'C:\dev\securevote-backups',
  [string]$ReportBase = 'C:\dev\securevote-reports'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function Write-Step {
  param([string]$Message)
  Write-Host "`n$Message" -ForegroundColor Cyan
}

$appPath = Join-Path $ProjectRoot 'App.js'
$dashboardPath = Join-Path $ProjectRoot 'src\screens\AdminDashboardScreen.js'
$screenPath = Join-Path $ProjectRoot 'src\screens\AdminEligibleVotersScreen.js'
$apiPath = Join-Path $ProjectRoot 'src\config\api.js'

foreach ($requiredPath in @(
  $appPath,
  $dashboardPath,
  $apiPath,
  (Join-Path $ProjectRoot 'package.json'),
  (Join-Path $ProjectRoot 'node_modules')
)) {
  if (-not (Test-Path -LiteralPath $requiredPath)) {
    throw "Required SecureVote frontend item is missing: $requiredPath"
  }
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupRoot = Join-Path $BackupBase "admin-eligible-ui-step3d2-$timestamp"
$reportRoot = Join-Path $ReportBase "admin-eligible-ui-step3d2-$timestamp"
$webExport = Join-Path $reportRoot 'web-export'
$screenExisted = Test-Path -LiteralPath $screenPath -PathType Leaf

New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
New-Item -ItemType Directory -Path $reportRoot -Force | Out-Null
Copy-Item -LiteralPath $appPath -Destination (Join-Path $backupRoot 'App.js') -Force
Copy-Item -LiteralPath $dashboardPath -Destination (Join-Path $backupRoot 'AdminDashboardScreen.js') -Force
if ($screenExisted) {
  Copy-Item -LiteralPath $screenPath -Destination (Join-Path $backupRoot 'AdminEligibleVotersScreen.js') -Force
}

$utf8Strict = New-Object System.Text.UTF8Encoding($false, $true)
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$screenSource = @'
// AdminEligibleVotersScreen.js
// Protected administrator workspace for the eligible-voter registry.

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
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API } from '../config/api';

const colors = {
  background: '#F5F8FC',
  surface: '#FFFFFF',
  navy: '#102A43',
  muted: '#62748A',
  border: '#D7E1EE',
  primary: '#1769E8',
  primaryDark: '#0F56C6',
  paleBlue: '#EAF2FF',
  green: '#168847',
  paleGreen: '#EFF9F0',
  orange: '#C96B12',
  paleOrange: '#FFF4E8',
  danger: '#B42318',
  paleRed: '#FFF0EE',
};

const filters = [
  { key: 'ALL', label: 'All' },
  { key: 'ELIGIBLE', label: 'Eligible' },
  { key: 'SUSPENDED', label: 'Suspended' },
  { key: 'REVOKED', label: 'Revoked' },
];

const voterIdPositionRules = [
  /^\d$/,
  /^[A-Z]$/,
  /^[A-Z]$/,
  /^\d$/,
  /^\d$/,
  /^[A-Z]$/,
  /^[A-Z]$/,
  /^\d$/,
  /^\d$/,
  /^\d$/,
];

function formatVoterIdInput(value) {
  const characters = String(value)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  let formatted = '';

  for (const character of characters) {
    const rule = voterIdPositionRules[formatted.length];
    if (!rule) break;
    if (rule.test(character)) formatted += character;
  }

  return formatted;
}

function formatDate(value) {
  if (!value) return 'Not recorded';
  const date = new Date(value + 'T00:00:00');
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function MetricCard({ icon, label, value, tone = 'blue' }) {
  const palette = tone === 'green'
    ? { foreground: colors.green, background: colors.paleGreen }
    : tone === 'orange'
      ? { foreground: colors.orange, background: colors.paleOrange }
      : { foreground: colors.primary, background: colors.paleBlue };

  return (
    <View style={styles.metricCard}>
      <View style={[styles.metricIcon, { backgroundColor: palette.background }]}>
        <Ionicons name={icon} size={20} color={palette.foreground} />
      </View>
      <View>
        <Text style={styles.metricValue}>{value}</Text>
        <Text style={styles.metricLabel}>{label}</Text>
      </View>
    </View>
  );
}

function FormField({ label, value, onChangeText, placeholder, ...props }) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#8A9AAF"
        {...props}
      />
    </View>
  );
}

function RegistryCard({ voter }) {
  const claimed = Boolean(voter.claimed_by_voter_id);
  const statusColor = voter.eligibility_status === 'ELIGIBLE'
    ? colors.green
    : voter.eligibility_status === 'SUSPENDED'
      ? colors.orange
      : colors.danger;

  return (
    <View style={styles.registryCard}>
      <View style={styles.registryTopRow}>
        <View style={styles.voterIdentity}>
          <View style={styles.personIcon}>
            <Ionicons name="person-outline" size={20} color={colors.primary} />
          </View>
          <View style={styles.identityText}>
            <Text style={styles.voterName}>{voter.full_name}</Text>
            <Text style={styles.voterId}>{voter.voter_id}</Text>
          </View>
        </View>

        <View style={[styles.statusBadge, { backgroundColor: statusColor + '14' }]}>
          <Text style={[styles.statusBadgeText, { color: statusColor }]}>
            {voter.eligibility_status}
          </Text>
        </View>
      </View>

      <View style={styles.detailGrid}>
        <View style={styles.detailCell}>
          <Text style={styles.detailLabel}>Date of birth</Text>
          <Text style={styles.detailValue}>{formatDate(voter.date_of_birth)}</Text>
        </View>
        <View style={styles.detailCell}>
          <Text style={styles.detailLabel}>State</Text>
          <Text style={styles.detailValue}>{voter.state}</Text>
        </View>
        <View style={styles.detailCell}>
          <Text style={styles.detailLabel}>Constituency</Text>
          <Text style={styles.detailValue}>{voter.constituency}</Text>
        </View>
        <View style={styles.detailCell}>
          <Text style={styles.detailLabel}>Account status</Text>
          <Text style={[styles.detailValue, { color: claimed ? colors.green : colors.orange }]}>
            {claimed ? 'Claimed' : 'Not registered'}
          </Text>
        </View>
      </View>

      <View style={styles.referenceRow}>
        <Ionicons name="image-outline" size={16} color={colors.muted} />
        <Text style={styles.referenceText}>
          Identity reference: {String(voter.identity_reference_status || 'NOT_UPLOADED').replace(/_/g, ' ')}
        </Text>
      </View>
    </View>
  );
}

export default function AdminEligibleVotersScreen({ navigation }) {
  const { width } = useWindowDimensions();
  const wide = width >= 980;
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [data, setData] = useState({
    overview: {
      total: 0,
      eligible: 0,
      suspended: 0,
      revoked: 0,
      claimed: 0,
      unclaimed: 0,
    },
    eligible_voters: [],
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState({
    voter_id: '',
    full_name: '',
    date_of_birth: '',
    state: '',
    constituency: '',
  });

  const clearSession = useCallback(async () => {
    await AsyncStorage.multiRemove(['adminToken', 'adminProfile']);
    navigation.reset({ index: 0, routes: [{ name: 'AdminLogin' }] });
  }, [navigation]);

  const authorizedRequest = useCallback(async (path, options = {}) => {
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
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    });
    const body = await response.json().catch(() => ({}));

    if (response.status === 401) {
      await clearSession();
      throw new Error('Your administrator session has expired.');
    }
    if (!response.ok) {
      const detail = Array.isArray(body.details)
        ? body.details.map((item) => item.message).join(' ')
        : '';
      throw new Error(detail || body.error || 'The protected request failed.');
    }
    return body;
  }, [clearSession]);

  const loadRegistry = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const query =
        'status=' + encodeURIComponent(filter) +
        '&q=' + encodeURIComponent(submittedSearch.trim());
      const body = await authorizedRequest('/api/admin/eligible-voters?' + query);
      setData(body);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [authorizedRequest, filter, submittedSearch]);

  useEffect(() => {
    loadRegistry();
  }, [loadRegistry]);

  const updateForm = useCallback((key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
  }, []);

  const formComplete = useMemo(() => (
    /^\d[A-Z]{2}\d{2}[A-Z]{2}\d{3}$/.test(form.voter_id) &&
    form.full_name.trim().length >= 2 &&
    /^\d{4}-\d{2}-\d{2}$/.test(form.date_of_birth) &&
    form.state.trim().length >= 2 &&
    form.constituency.trim().length >= 2
  ), [form]);

  async function addEligibleVoter() {
    if (!formComplete || saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await authorizedRequest('/api/admin/eligible-voters', {
        method: 'POST',
        body: JSON.stringify({
          voter_id: form.voter_id,
          full_name: form.full_name.trim(),
          date_of_birth: form.date_of_birth,
          state: form.state.trim(),
          constituency: form.constituency.trim(),
        }),
      });
      setNotice(result.message || 'Eligible voter added successfully.');
      setForm({
        voter_id: '',
        full_name: '',
        date_of_birth: '',
        state: '',
        constituency: '',
      });
      setFilter('ALL');
      setSearch('');
      setSubmittedSearch('');
      await loadRegistry();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Pressable
            style={styles.backButton}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Back to administrator dashboard"
          >
            <Ionicons name="arrow-back" size={23} color={colors.navy} />
          </Pressable>
          <View style={styles.headerTitleBlock}>
            <Text style={styles.eyebrow}>PROTECTED ADMIN WORKSPACE</Text>
            <Text style={styles.title}>Eligible-voter registry</Text>
            <Text style={styles.subtitle}>
              Only identities listed here can create a SecureVote voter account.
            </Text>
          </View>
          <Pressable style={styles.refreshButton} onPress={loadRegistry} accessibilityRole="button">
            <Ionicons name="refresh" size={20} color={colors.primary} />
            <Text style={styles.refreshText}>Refresh</Text>
          </Pressable>
        </View>

        {error ? (
          <View style={[styles.banner, styles.errorBanner]}>
            <Ionicons name="alert-circle-outline" size={20} color={colors.danger} />
            <Text style={[styles.bannerText, { color: colors.danger }]}>{error}</Text>
          </View>
        ) : null}
        {notice ? (
          <View style={[styles.banner, styles.successBanner]}>
            <Ionicons name="checkmark-circle-outline" size={20} color={colors.green} />
            <Text style={[styles.bannerText, { color: colors.green }]}>{notice}</Text>
          </View>
        ) : null}

        <View style={styles.metricsRow}>
          <MetricCard icon="people-outline" label="Total identities" value={data.overview.total} />
          <MetricCard icon="checkmark-circle-outline" label="Eligible" value={data.overview.eligible} tone="green" />
          <MetricCard icon="person-add-outline" label="Not registered" value={data.overview.unclaimed} tone="orange" />
          <MetricCard icon="person-outline" label="Claimed accounts" value={data.overview.claimed} />
        </View>

        <View style={[styles.workspace, wide && styles.workspaceWide]}>
          <View style={[styles.listPanel, wide && styles.listPanelWide]}>
            <View style={styles.panelHeading}>
              <View>
                <Text style={styles.panelTitle}>Registered eligible identities</Text>
                <Text style={styles.panelSubtitle}>Search and review administrator-approved voters.</Text>
              </View>
            </View>

            <View style={styles.searchRow}>
              <View style={styles.searchBox}>
                <Ionicons name="search" size={19} color={colors.muted} />
                <TextInput
                  style={styles.searchInput}
                  value={search}
                  onChangeText={setSearch}
                  onSubmitEditing={() => setSubmittedSearch(search)}
                  placeholder="Search Voter ID, name or constituency"
                  placeholderTextColor="#8A9AAF"
                />
              </View>
              <Pressable style={styles.searchButton} onPress={() => setSubmittedSearch(search)}>
                <Text style={styles.searchButtonText}>Search</Text>
              </Pressable>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
              {filters.map((item) => (
                <Pressable
                  key={item.key}
                  style={[styles.filterChip, filter === item.key && styles.filterChipActive]}
                  onPress={() => setFilter(item.key)}
                >
                  <Text style={[styles.filterText, filter === item.key && styles.filterTextActive]}>
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            {loading ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.loadingText}>Loading protected registry...</Text>
              </View>
            ) : data.eligible_voters.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons name="file-tray-outline" size={34} color={colors.muted} />
                <Text style={styles.emptyTitle}>No eligible voters found</Text>
                <Text style={styles.emptyText}>Change the search or add an approved identity.</Text>
              </View>
            ) : (
              <View style={styles.registryList}>
                {data.eligible_voters.map((voter) => (
                  <RegistryCard key={voter.id} voter={voter} />
                ))}
              </View>
            )}
          </View>

          <View style={[styles.formPanel, wide && styles.formPanelWide]}>
            <View style={styles.formIcon}>
              <Ionicons name="person-add-outline" size={24} color={colors.primary} />
            </View>
            <Text style={styles.formTitle}>Add eligible voter</Text>
            <Text style={styles.formSubtitle}>
              Add only an approved identity. This does not create a voter account or cast a vote.
            </Text>

            <FormField
              label="Voter ID"
              value={form.voter_id}
              onChangeText={(value) => updateForm('voter_id', formatVoterIdInput(value))}
              placeholder="Example: 4DM23IC024"
              autoCapitalize="characters"
              maxLength={10}
            />
            <Text style={styles.formatHint}>Format: number, 2 letters, 2 numbers, 2 letters, 3 numbers</Text>
            <FormField label="Full name" value={form.full_name} onChangeText={(value) => updateForm('full_name', value)} placeholder="Approved identity name" />
            <FormField label="Date of birth" value={form.date_of_birth} onChangeText={(value) => updateForm('date_of_birth', value.replace(/[^0-9-]/g, '').slice(0, 10))} placeholder="YYYY-MM-DD" maxLength={10} />
            <FormField label="State / UT" value={form.state} onChangeText={(value) => updateForm('state', value)} placeholder="Karnataka" />
            <FormField label="Constituency" value={form.constituency} onChangeText={(value) => updateForm('constituency', value)} placeholder="Mangalore" />

            <Pressable
              style={[styles.addButton, (!formComplete || saving) && styles.buttonDisabled]}
              onPress={addEligibleVoter}
              disabled={!formComplete || saving}
              accessibilityRole="button"
              accessibilityLabel="Add eligible voter"
            >
              {saving ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="add-circle-outline" size={20} color="#FFFFFF" />}
              <Text style={styles.addButtonText}>{saving ? 'Adding...' : 'Add to eligible registry'}</Text>
            </Pressable>

            <View style={styles.securityNote}>
              <Ionicons name="shield-checkmark-outline" size={19} color={colors.green} />
              <Text style={styles.securityNoteText}>
                This administrator action is recorded in the tamper-evident audit log.
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  page: { width: '100%', maxWidth: 1380, alignSelf: 'center', padding: 24, gap: 18 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  backButton: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  headerTitleBlock: { flex: 1 },
  eyebrow: { color: colors.primary, fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  title: { color: colors.navy, fontSize: 30, fontWeight: '900', marginTop: 3 },
  subtitle: { color: colors.muted, fontSize: 14, marginTop: 4 },
  refreshButton: { minHeight: 42, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12 },
  refreshText: { color: colors.primary, fontWeight: '800' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 14, borderRadius: 12, borderWidth: 1 },
  errorBanner: { backgroundColor: colors.paleRed, borderColor: '#F3C7C2' },
  successBanner: { backgroundColor: colors.paleGreen, borderColor: '#BFE1C8' },
  bannerText: { flex: 1, fontSize: 14, fontWeight: '700' },
  metricsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metricCard: { flex: 1, minWidth: 190, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14 },
  metricIcon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  metricValue: { color: colors.navy, fontSize: 22, fontWeight: '900' },
  metricLabel: { color: colors.muted, fontSize: 12, marginTop: 1 },
  workspace: { gap: 18 },
  workspaceWide: { flexDirection: 'row', alignItems: 'flex-start' },
  listPanel: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 18 },
  listPanelWide: { flex: 1 },
  formPanel: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 20 },
  formPanelWide: { width: 390 },
  panelHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  panelTitle: { color: colors.navy, fontSize: 18, fontWeight: '900' },
  panelSubtitle: { color: colors.muted, fontSize: 12, marginTop: 3 },
  searchRow: { flexDirection: 'row', gap: 10 },
  searchBox: { flex: 1, minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 9, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 13 },
  searchInput: { flex: 1, color: colors.navy, fontSize: 14, outlineStyle: 'none' },
  searchButton: { paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.primary },
  searchButtonText: { color: '#FFFFFF', fontWeight: '800' },
  filterRow: { gap: 8, paddingVertical: 14 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  filterChipActive: { backgroundColor: colors.paleBlue, borderColor: colors.primary },
  filterText: { color: colors.muted, fontSize: 12, fontWeight: '800' },
  filterTextActive: { color: colors.primary },
  loadingBox: { minHeight: 220, alignItems: 'center', justifyContent: 'center', gap: 10 },
  loadingText: { color: colors.muted },
  emptyBox: { minHeight: 220, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { color: colors.navy, fontSize: 17, fontWeight: '900', marginTop: 10 },
  emptyText: { color: colors.muted, fontSize: 13, marginTop: 4 },
  registryList: { gap: 12 },
  registryCard: { borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 15 },
  registryTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  voterIdentity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  personIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.paleBlue, alignItems: 'center', justifyContent: 'center' },
  identityText: { flex: 1 },
  voterName: { color: colors.navy, fontSize: 15, fontWeight: '900' },
  voterId: { color: colors.primary, fontSize: 12, fontWeight: '800', marginTop: 3, letterSpacing: 0.5 },
  statusBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  statusBadgeText: { fontSize: 10, fontWeight: '900' },
  detailGrid: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, borderTopColor: colors.border, marginTop: 13, paddingTop: 12, rowGap: 10 },
  detailCell: { width: '50%', paddingRight: 8 },
  detailLabel: { color: colors.muted, fontSize: 10 },
  detailValue: { color: colors.navy, fontSize: 12, fontWeight: '700', marginTop: 3 },
  referenceRow: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: colors.background, borderRadius: 9, padding: 9, marginTop: 12 },
  referenceText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  formIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: colors.paleBlue, alignItems: 'center', justifyContent: 'center' },
  formTitle: { color: colors.navy, fontSize: 20, fontWeight: '900', marginTop: 13 },
  formSubtitle: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 5, marginBottom: 16 },
  fieldGroup: { marginBottom: 12 },
  fieldLabel: { color: colors.navy, fontSize: 12, fontWeight: '800', marginBottom: 6 },
  input: { minHeight: 46, borderWidth: 1, borderColor: colors.border, borderRadius: 11, paddingHorizontal: 13, color: colors.navy, backgroundColor: '#FFFFFF', outlineStyle: 'none' },
  formatHint: { color: colors.muted, fontSize: 10, lineHeight: 15, marginTop: -6, marginBottom: 12 },
  addButton: { minHeight: 48, borderRadius: 12, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 3 },
  buttonDisabled: { opacity: 0.48 },
  addButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  securityNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 15, padding: 12, borderRadius: 11, backgroundColor: colors.paleGreen },
  securityNoteText: { flex: 1, color: colors.green, fontSize: 11, lineHeight: 17, fontWeight: '700' },
});
'@

$appImportMarker = @'
import AdminVoterVerificationScreen from
  './src/screens/AdminVoterVerificationScreen';
'@

$appImportReplacement = @'
import AdminVoterVerificationScreen from
  './src/screens/AdminVoterVerificationScreen';

import AdminEligibleVotersScreen from
  './src/screens/AdminEligibleVotersScreen';
'@

$appRouteMarker = @'
        <Stack.Screen
          name="AdminBlockchain"
'@

$appRouteReplacement = @'
        <Stack.Screen
          name="AdminEligibleVoters"
          component={AdminEligibleVotersScreen}
          options={{
            headerShown: false,
          }}
        />

        <Stack.Screen
          name="AdminBlockchain"
'@

$dashboardNavMarker = "  { label: 'Voter Verification', icon: 'person-add-outline' },"
$dashboardNavReplacement = @'
  { label: 'Voter Verification', icon: 'person-add-outline' },
  { label: 'Eligible Voters', icon: 'list-circle-outline' },
'@

$dashboardActionMarker = @'
    if (label === 'Blockchain Proofs') {
'@

$dashboardActionReplacement = @'
    if (label === 'Eligible Voters') {
      navigation.navigate('AdminEligibleVoters');
      return;
    }

    if (label === 'Blockchain Proofs') {
'@

function Restore-Step3D2 {
  Copy-Item -LiteralPath (Join-Path $backupRoot 'App.js') -Destination $appPath -Force
  Copy-Item -LiteralPath (Join-Path $backupRoot 'AdminDashboardScreen.js') -Destination $dashboardPath -Force
  if ($screenExisted) {
    Copy-Item -LiteralPath (Join-Path $backupRoot 'AdminEligibleVotersScreen.js') -Destination $screenPath -Force
  } elseif (Test-Path -LiteralPath $screenPath) {
    Remove-Item -LiteralPath $screenPath -Force
  }
}

try {
  Write-Step 'Installing the protected eligible-voter registry screen...'
  if ($screenExisted) {
    throw 'AdminEligibleVotersScreen.js already exists. This installer must not be run twice.'
  }
  [System.IO.File]::WriteAllText($screenPath, $screenSource + "`n", $utf8NoBom)

  Write-Step 'Connecting the screen to SecureVote navigation...'
  $appSource = [System.IO.File]::ReadAllText($appPath, $utf8Strict)
  foreach ($marker in @($appImportMarker, $appRouteMarker)) {
    if (([regex]::Matches($appSource, [regex]::Escape($marker))).Count -ne 1) {
      throw 'An expected App.js navigation marker was not found exactly once.'
    }
  }
  $appSource = $appSource.Replace($appImportMarker, $appImportReplacement)
  $appSource = $appSource.Replace($appRouteMarker, $appRouteReplacement)
  [System.IO.File]::WriteAllText($appPath, $appSource, $utf8NoBom)

  Write-Step 'Adding Eligible Voters to the administrator dashboard...'
  $dashboardSource = [System.IO.File]::ReadAllText($dashboardPath, $utf8Strict)
  foreach ($marker in @($dashboardNavMarker, $dashboardActionMarker)) {
    if (([regex]::Matches($dashboardSource, [regex]::Escape($marker))).Count -ne 1) {
      throw 'An expected AdminDashboardScreen.js marker was not found exactly once.'
    }
  }
  $dashboardSource = $dashboardSource.Replace($dashboardNavMarker, $dashboardNavReplacement)
  $dashboardSource = $dashboardSource.Replace($dashboardActionMarker, $dashboardActionReplacement)
  [System.IO.File]::WriteAllText($dashboardPath, $dashboardSource, $utf8NoBom)

  Write-Step 'Checking JavaScript syntax and integration markers...'
  foreach ($path in @($appPath, $dashboardPath, $screenPath, $apiPath)) {
    & node --check $path
    if ($LASTEXITCODE -ne 0) { throw "JavaScript syntax check failed: $path" }
  }

  $installedApp = [System.IO.File]::ReadAllText($appPath, $utf8Strict)
  $installedDashboard = [System.IO.File]::ReadAllText($dashboardPath, $utf8Strict)
  $installedScreen = [System.IO.File]::ReadAllText($screenPath, $utf8Strict)
  foreach ($marker in @(
    "name=\"AdminEligibleVoters\"",
    'component={AdminEligibleVotersScreen}',
    "'./src/screens/AdminEligibleVotersScreen'"
  )) {
    if (-not $installedApp.Contains($marker)) { throw "App navigation marker missing: $marker" }
  }
  foreach ($marker in @(
    "{ label: 'Eligible Voters'",
    "navigation.navigate('AdminEligibleVoters')"
  )) {
    if (-not $installedDashboard.Contains($marker)) { throw "Dashboard marker missing: $marker" }
  }
  foreach ($marker in @(
    "import { API } from '../config/api'",
    "AsyncStorage.getItem('adminToken')",
    "authorizedRequest('/api/admin/eligible-voters?'",
    "authorizedRequest('/api/admin/eligible-voters'",
    '4DM23IC024',
    'ELIGIBLE',
    'SUSPENDED',
    'REVOKED'
  )) {
    if (-not $installedScreen.Contains($marker)) { throw "Registry screen marker missing: $marker" }
  }

  Push-Location $ProjectRoot
  try {
    Write-Step 'Running Expo Doctor...'
    & npx.cmd expo-doctor
    if ($LASTEXITCODE -ne 0) { throw 'Expo Doctor failed.' }

    Write-Step 'Compiling the SecureVote web frontend...'
    & npx.cmd expo export --platform web --output-dir $webExport
    if ($LASTEXITCODE -ne 0) { throw 'Expo web export failed.' }
  } finally {
    Pop-Location
  }

  $result = [ordered]@{
    completed_at = (Get-Date).ToString('o')
    screen_created = $true
    protected_admin_token_used = $true
    list_and_search_connected = $true
    status_filters = @('ALL', 'ELIGIBLE', 'SUSPENDED', 'REVOKED')
    add_form_connected = $true
    voter_id_format = '9AA99AA999'
    duplicate_errors_displayed = $true
    backend_database_blockchain_changed = $false
    backup_root = $backupRoot
    report_root = $reportRoot
    web_export = $webExport
  }
  $result | ConvertTo-Json -Depth 5 |
    Set-Content -LiteralPath (Join-Path $reportRoot 'admin-eligible-ui-result.json') -Encoding UTF8

  Write-Host "`nSECUREVOTE ADMIN ELIGIBLE-VOTER REGISTRY UI PASSED." -ForegroundColor Green
  Write-Host 'Protected registry screen created: True'
  Write-Host 'Administrator dashboard connected: True'
  Write-Host 'List and search connected: True'
  Write-Host 'Eligibility filters connected: True'
  Write-Host 'Add eligible voter form connected: True'
  Write-Host 'Voter ID format: 9AA99AA999'
  Write-Host 'Automatic uppercase and position filtering: True'
  Write-Host 'Backend / database / blockchain changed: False'
  Write-Host "Exported: $webExport"
  Write-Host "Recoverable backup: $backupRoot"
  Write-Host "Verification report: $reportRoot"
} catch {
  Write-Host "`nStep 3D2 failed. Restoring the previous frontend files..." -ForegroundColor Yellow
  try {
    Restore-Step3D2
    Write-Host 'Previous frontend files restored.' -ForegroundColor Yellow
  } catch {
    Write-Host "Automatic restoration needs attention: $($_.Exception.Message)" -ForegroundColor Red
  }
  Write-Host "Backup: $backupRoot" -ForegroundColor Red
  throw
}
