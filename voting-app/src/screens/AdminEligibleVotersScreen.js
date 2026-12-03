import { createFaceEngine, captureFaceSamples, extractFaceImage, clearFaceSamples } from '../security/FaceCaptureV2';
// AdminEligibleVotersScreen.js
// Protected administrator workspace for the eligible-voter registry.

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  ActivityIndicator,
  Image,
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
import { API } from '../config/api';

const FACE_MODEL_ID = 'SECUREVOTE_HUMAN_FACERES_V1';
const FACE_EMBEDDING_DIMENSIONS = 1024;
const MAX_IDENTITY_PHOTO_BYTES = 8 * 1024 * 1024;

let identityHumanPromise = null;

async function loadIdentityHuman() {
  if (Platform.OS !== 'web') throw new Error('Use the web administrator console.');
  if (!identityHumanPromise) identityHumanPromise = createFaceEngine().catch(error => {
    identityHumanPromise = null; throw error;
  });
  return identityHumanPromise;
}

function loadBrowserImage(url) {
  return new Promise((resolve, reject) => {
    const image = new window.Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(
      new Error('The selected photograph could not be read.')
    );
    image.src = url;
  });
}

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

// SecureVote date and name inputs v1
function capitalizeWords(value) {
  return String(value).replace(/(^|[\s'\u2019-])(\p{L})/gu,
    (_, boundary, letter) => boundary + letter.toUpperCase());
}

function formatDateInput(value) {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  const parts = [];
  if (digits.length > 0) {
    parts.push(digits.slice(0, 2));
  }
  if (digits.length > 2) {
    parts.push(digits.slice(2, 4));
  }
  if (digits.length > 4) {
    parts.push(digits.slice(4, 8));
  }
  return parts.join('/');
}
function toIsoDate(value) {
  const digits = value.replace(/\D/g, '');
  if (digits.length !== 8) {
    return null;
  }
  const day = Number(digits.slice(0, 2));
  const month = Number(digits.slice(2, 4));
  const year = Number(digits.slice(4, 8));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  const today = new Date();
  let age = today.getUTCFullYear() - year;
  const birthdayNotReached = today.getUTCMonth() < month - 1 || today.getUTCMonth() === month - 1 && today.getUTCDate() < day;
  if (birthdayNotReached) {
    age -= 1;
  }
  if (age < 18 || age > 120) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-` + `${String(month).padStart(2, '0')}-` + `${String(day).padStart(2, '0')}`;
}

function formatDate(value) {
  if (!value) return 'Not recorded';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? match[3] + '/' + match[2] + '/' + match[1] : value;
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

function RegistryCard({ voter, onSelectReference, onReviewFace, referenceBusy }) {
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
        <View style={styles.referenceStatusBlock}>
          <Ionicons name="image-outline" size={16} color={colors.muted} />
          <Text style={styles.referenceText}>
            Identity reference: {String(voter.identity_reference_status || 'NOT_UPLOADED').replace(/_/g, ' ')}
          </Text>
        </View>
        <Pressable
          style={styles.referenceButton}
          onPress={() => onSelectReference(voter)}
          disabled={referenceBusy}
          accessibilityRole="button"
          accessibilityLabel={`Select identity photograph for ${voter.full_name}`}
        >
          <Ionicons name="camera-outline" size={16} color={colors.primary} />
          <Text style={styles.referenceButtonText}>
            {voter.identity_reference_status === 'VERIFIED'
              ? 'Replace reference'
              : 'Add ID photo'}
          </Text>
        </Pressable>
      </View>
      {claimed && voter.identity_reference_status === 'VERIFIED' ? (
        <Pressable style={styles.referenceButton} disabled={referenceBusy}
          onPress={() => onReviewFace(voter)} accessibilityRole="button">
          <Text style={styles.referenceButtonText}>Review identity / reset face enrolment</Text>
        </Pressable>
      ) : null}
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
  const [referenceBusy, setReferenceBusy] = useState(false);
  const [referenceVoter, setReferenceVoter] = useState(null);
  const [referenceFile, setReferenceFile] = useState(null);
  const [referencePreviewUrl, setReferencePreviewUrl] = useState('');
  const [referenceError, setReferenceError] = useState('');
  const [referenceNotice, setReferenceNotice] = useState('');
  const fileInputRef = useRef(null);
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

  useEffect(() => () => {
    if (referencePreviewUrl && Platform.OS === 'web') {
      URL.revokeObjectURL(referencePreviewUrl);
    }
  }, [referencePreviewUrl]);

  const updateForm = useCallback((key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
  }, []);

  const formComplete = useMemo(() => (
    /^\d[A-Z]{2}\d{2}[A-Z]{2}\d{3}$/.test(form.voter_id) &&
    form.full_name.trim().length >= 2 &&
    Boolean(toIsoDate(form.date_of_birth)) &&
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
          date_of_birth: toIsoDate(form.date_of_birth),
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

  function discardReferencePhoto({ keepVoter = false } = {}) {
    if (referencePreviewUrl && Platform.OS === 'web') {
      URL.revokeObjectURL(referencePreviewUrl);
    }
    setReferencePreviewUrl('');
    setReferenceFile(null);
    setReferenceError('');
    if (!keepVoter) setReferenceVoter(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function selectReferencePhoto(voter) {
    setReferenceError('');
    setReferenceNotice('');

    if (Platform.OS !== 'web') {
      setReferenceError(
        'Open the administrator console in a web browser to select the identity photograph.'
      );
      return;
    }

    if (
      voter.identity_reference_status === 'VERIFIED' &&
      !window.confirm(
        `Replace the encrypted identity reference for ${voter.full_name}? This action will be permanently audited.`
      )
    ) {
      return;
    }

    setReferenceVoter(voter);
    if (referencePreviewUrl) URL.revokeObjectURL(referencePreviewUrl);
    setReferencePreviewUrl('');
    setReferenceFile(null);

    const input = fileInputRef.current;
    if (input) {
      input.value = '';
      input.click();
    }
  }

  function handleReferenceFile(event) {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    setReferenceError(''); setReferenceNotice('');
    if (referencePreviewUrl) URL.revokeObjectURL(referencePreviewUrl);
    setReferencePreviewUrl(''); setReferenceFile(null);
    if (files.length > 3 || files.some(file => !file.type.startsWith('image/') || file.size > MAX_IDENTITY_PHOTO_BYTES)) {
      setReferenceError('Select one to three photographs, each 8 MB or smaller.'); return;
    }
    setReferenceFile(files);
    setReferencePreviewUrl(URL.createObjectURL(files[0]));
    setReferenceNotice(`${files.length} photograph(s) selected. Review that every photo belongs to the same voter. The first is previewed below.`);
  }

  async function storeIdentityReference() {
    if (!referenceVoter || !referenceFile || referenceBusy) return;
    if (!window.confirm('Have you independently checked this voter’s identity and confirmed that ALL selected photographs belong to them? Replacing a reference resets their face enrolment and invalidates unused voting permissions.')) return;
    setReferenceBusy(true); setReferenceError('');
    const descriptors = [];
    try {
      const human = await loadIdentityHuman();
      for (const [index,file] of referenceFile.entries()) {
        setReferenceNotice(`Checking approved photograph ${index+1} of ${referenceFile.length}…`);
        const url=URL.createObjectURL(file);
        try { descriptors.push(await extractFaceImage(human,await loadBrowserImage(url))); }
        finally { URL.revokeObjectURL(url); }
      }
      const response = await authorizedRequest(`/api/admin/eligible-voters/${referenceVoter.id}/identity-reference`, {
        method: 'POST', body: JSON.stringify({ model_id: FACE_MODEL_ID, embeddings: descriptors }),
      });
      discardReferencePhoto({ keepVoter: false });
      setReferenceNotice(response.message + ' Selected photos have been discarded by this page.');
      await loadRegistry();
    } catch (error) { setReferenceNotice(''); setReferenceError(error.message); }
    finally { clearFaceSamples(descriptors); setReferenceBusy(false); }
  }

  async function reviewFaceRecovery(voter) {
    if (Platform.OS !== 'web' || referenceBusy) return;
    if (!window.confirm(`Complete an independent identity review for ${voter.full_name} before proceeding. This resets face enrolment only; the voter must still match an approved reference. Continue after completing the review?`)) return;
    const reason=window.prompt('Record the review method and reason (15–500 characters). Do not enter ID numbers or other sensitive details.');
    if (!reason) return;
    setReferenceBusy(true); setReferenceError(''); setReferenceNotice('');
    try {
      const response=await authorizedRequest(`/api/admin/eligible-voters/${voter.id}/face-recovery`, {
        method: 'POST', body: JSON.stringify({ identity_reviewed: true, reason: reason.trim() }),
      });
      setReferenceNotice(response.message);
    } catch (error) { setReferenceError(error.message); }
    finally { setReferenceBusy(false); }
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
                  <RegistryCard
                    key={voter.id}
                    voter={voter}
                    onSelectReference={selectReferencePhoto}
                    onReviewFace={reviewFaceRecovery}
                    referenceBusy={referenceBusy}
                  />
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
            <FormField autoCapitalize="words" label="Full name" value={form.full_name} onChangeText={(value) => updateForm('full_name', capitalizeWords(value))} placeholder="Approved identity name" />
            <FormField label="Date of birth (DD/MM/YYYY)" value={form.date_of_birth} onChangeText={(value) => updateForm('date_of_birth', formatDateInput(value))} placeholder="DD/MM/YYYY" keyboardType="number-pad" maxLength={10} />
            <FormField autoCapitalize="words" label="State / UT" value={form.state} onChangeText={(value) => updateForm('state', capitalizeWords(value))} placeholder="Karnataka" />
            <FormField autoCapitalize="words" label="Constituency" value={form.constituency} onChangeText={(value) => updateForm('constituency', capitalizeWords(value))} placeholder="Mangalore" />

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

        {Platform.OS === 'web' ? (
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            onChange={handleReferenceFile}
            style={{ display: 'none' }}
          />
        ) : null}

        <View style={styles.identityPanel}>
          <View style={styles.identityPanelHeader}>
            <View style={styles.formIcon}>
              <Ionicons name="id-card-outline" size={24} color={colors.primary} />
            </View>
            <View style={styles.identityPanelTitleBlock}>
              <Text style={styles.formTitle}>Approved identity photograph</Text>
              <Text style={styles.formSubtitle}>
                Select an administrator-approved photograph containing one clear, front-facing face. Hair coverings can remain on when the face is visible. Processing stays in this browser; the raw photograph is never uploaded or stored. Document text is not automatically verified.
              </Text>
            </View>
          </View>

          {referenceError ? (
            <View style={[styles.banner, styles.errorBanner]}>
              <Ionicons name="alert-circle-outline" size={20} color={colors.danger} />
              <Text style={[styles.bannerText, { color: colors.danger }]}>
                {referenceError}
              </Text>
            </View>
          ) : null}

          {referenceNotice ? (
            <View style={[styles.banner, styles.successBanner]}>
              {referenceBusy ? (
                <ActivityIndicator size="small" color={colors.green} />
              ) : (
                <Ionicons name="checkmark-circle-outline" size={20} color={colors.green} />
              )}
              <Text style={[styles.bannerText, { color: colors.green }]}>
                {referenceNotice}
              </Text>
            </View>
          ) : null}

          {referenceVoter ? (
            <View style={styles.referenceWorkspace}>
              <View style={styles.selectedVoterBlock}>
                <Text style={styles.detailLabel}>Selected eligible voter</Text>
                <Text style={styles.selectedVoterName}>{referenceVoter.full_name}</Text>
                <Text style={styles.voterId}>{referenceVoter.voter_id}</Text>
              </View>

              {referencePreviewUrl ? (
                <Image
                  source={{ uri: referencePreviewUrl }}
                  style={styles.referencePreview}
                  resizeMode="contain"
                  accessibilityLabel="Selected identity photograph preview"
                />
              ) : (
                <View style={styles.referencePlaceholder}>
                  <Ionicons name="image-outline" size={34} color={colors.muted} />
                  <Text style={styles.emptyText}>Choose up to three approved photos of this voter, including their normal appearance.</Text>
                </View>
              )}

              <View style={styles.referenceActions}>
                <Pressable
                  style={[styles.addButton, (!referenceFile || referenceBusy) && styles.buttonDisabled]}
                  onPress={storeIdentityReference}
                  disabled={!referenceFile || referenceBusy}
                  accessibilityRole="button"
                  accessibilityLabel="Process and securely store identity reference"
                >
                  {referenceBusy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="shield-checkmark-outline" size={20} color="#FFFFFF" />
                  )}
                  <Text style={styles.addButtonText}>
                    {referenceBusy ? 'Processing locally...' : 'Save reviewed photo references'}
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.discardButton}
                  onPress={() => discardReferencePhoto()}
                  disabled={referenceBusy}
                  accessibilityRole="button"
                >
                  <Text style={styles.discardButtonText}>Cancel and discard photo</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.referencePlaceholder}>
              <Ionicons name="scan-outline" size={36} color={colors.primary} />
              <Text style={styles.emptyTitle}>No voter selected</Text>
              <Text style={styles.emptyText}>
                Use “Add ID photo” on an eligible-voter card to begin.
              </Text>
            </View>
          )}

          <View style={styles.securityNote}>
            <Ionicons name="lock-closed-outline" size={19} color={colors.green} />
            <Text style={styles.securityNoteText}>
              Only an encrypted mathematical face template is retained. It is never connected to ballot choices, and the administrator action is permanently audited.
            </Text>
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
  referenceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 9, backgroundColor: colors.background, borderRadius: 9, padding: 9, marginTop: 12 },
  referenceStatusBlock: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  referenceText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  referenceButton: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, borderRadius: 9, backgroundColor: colors.paleBlue, borderWidth: 1, borderColor: '#C7DAFA' },
  referenceButtonText: { color: colors.primary, fontSize: 11, fontWeight: '900' },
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
  identityPanel: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 20, gap: 14 },
  identityPanelHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 13 },
  identityPanelTitleBlock: { flex: 1 },
  referenceWorkspace: { gap: 13 },
  selectedVoterBlock: { padding: 13, borderRadius: 11, backgroundColor: colors.paleBlue },
  selectedVoterName: { color: colors.navy, fontSize: 16, fontWeight: '900', marginTop: 3 },
  referencePreview: { width: '100%', height: 280, borderRadius: 14, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  referencePlaceholder: { minHeight: 150, alignItems: 'center', justifyContent: 'center', padding: 20, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, backgroundColor: colors.background },
  referenceActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  discardButton: { minHeight: 48, paddingHorizontal: 18, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  discardButtonText: { color: colors.muted, fontSize: 13, fontWeight: '800' },
});
