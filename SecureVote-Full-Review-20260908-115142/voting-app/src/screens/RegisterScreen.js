// RegisterScreen.js - secure voter registration and review flow

import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

const API =
  Platform.OS === 'web'
    ? 'http://localhost:4000'
    : 'http://10.145.149.87:4000';

const colors = {
  background: '#F7FAFF',
  surface: '#FFFFFF',
  primary: '#1769E8',
  primaryDark: '#0F56C6',
  text: '#102A43',
  muted: '#62748A',
  border: '#D8E2EF',
  paleBlue: '#EEF5FF',
  paleGreen: '#ECFDF3',
  green: '#16834B',
  paleRed: '#FFF1F0',
  red: '#B42318',
};

const progressSteps = [
  {
    key: 'identity',
    label: 'Identity',
    icon: 'person-outline',
  },
  {
    key: 'location',
    label: 'Location',
    icon: 'location-outline',
  },
  {
    key: 'security',
    label: 'Security',
    icon: 'lock-closed-outline',
  },
  {
    key: 'review',
    label: 'Review',
    icon: 'document-text-outline',
  },
];

function formatDateInput(value) {
  const digits = value
    .replace(/\D/g, '')
    .slice(0, 8);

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

  return parts.join(' / ');
}

function toIsoDate(value) {
  const digits = value.replace(/\D/g, '');

  if (digits.length !== 8) {
    return null;
  }

  const day = Number(digits.slice(0, 2));
  const month = Number(digits.slice(2, 4));
  const year = Number(digits.slice(4, 8));

  const date = new Date(
    Date.UTC(year, month - 1, day)
  );

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  const today = new Date();

  let age =
    today.getUTCFullYear() - year;

  const birthdayNotReached =
    today.getUTCMonth() < month - 1 ||
    (
      today.getUTCMonth() === month - 1 &&
      today.getUTCDate() < day
    );

  if (birthdayNotReached) {
    age -= 1;
  }

  if (age < 18 || age > 120) {
    return null;
  }

  return (
    `${String(year).padStart(4, '0')}-` +
    `${String(month).padStart(2, '0')}-` +
    `${String(day).padStart(2, '0')}`
  );
}

function normalizeMobileInput(value) {
  let digits = value.replace(/\D/g, '');

  if (
    digits.length > 10 &&
    digits.startsWith('91')
  ) {
    digits = digits.slice(2);
  }

  return digits.slice(0, 10);
}

export default function RegisterScreen({
  navigation,
}) {
  const scrollRef = useRef(null);

  const [fullName, setFullName] =
    useState('');

  const [
    dateOfBirth,
    setDateOfBirth,
  ] = useState('');

  const [voterId, setVoterId] =
    useState('');

  const [
    mobileNumber,
    setMobileNumber,
  ] = useState('');

  const [email, setEmail] =
    useState('');

  const [state, setState] =
    useState('');

  const [
    constituency,
    setConstituency,
  ] = useState('');

  const [password, setPassword] =
    useState('');

  const [
    confirmPassword,
    setConfirmPassword,
  ] = useState('');

  const [
    showPassword,
    setShowPassword,
  ] = useState(false);

  const [
    showConfirmPassword,
    setShowConfirmPassword,
  ] = useState(false);

  const [consent, setConsent] =
    useState(false);

  const [reviewing, setReviewing] =
    useState(false);

  const [submitting, setSubmitting] =
    useState(false);

  const [error, setError] =
    useState('');

  const [success, setSuccess] =
    useState('');

  function scrollToTop() {
    setTimeout(() => {
      scrollRef.current?.scrollTo({
        y: 0,
        animated: true,
      });
    }, 0);
  }

  function validateForm() {
    if (fullName.trim().length < 2) {
      return (
        'Enter your full name as shown ' +
        'on your voter record.'
      );
    }

    if (!toIsoDate(dateOfBirth)) {
      return (
        'Enter a valid date of birth. ' +
        'You must be between 18 and 120 ' +
        'years old.'
      );
    }

    if (
      !/^[A-Za-z0-9-]{6,20}$/.test(
        voterId.trim()
      )
    ) {
      return (
        'Enter a valid 6â€“20 character ' +
        'Voter / EPIC ID.'
      );
    }

    if (
      !/^[6-9]\d{9}$/.test(
        mobileNumber
      )
    ) {
      return (
        'Enter a valid 10-digit Indian ' +
        'mobile number.'
      );
    }

    if (
      email.trim() &&
      !/^\S+@\S+\.\S+$/.test(
        email.trim()
      )
    ) {
      return (
        'Enter a valid email address or ' +
        'leave the optional field blank.'
      );
    }

    if (state.trim().length < 2) {
      return (
        'Enter your State or ' +
        'Union Territory.'
      );
    }

    if (
      constituency.trim().length < 2
    ) {
      return 'Enter your constituency.';
    }

    if (
      password.length < 12 ||
      !/[a-z]/.test(password) ||
      !/[A-Z]/.test(password) ||
      !/\d/.test(password) ||
      !/[^A-Za-z0-9]/.test(password)
    ) {
      return (
        'Create a password with 12+ ' +
        'characters, uppercase, lowercase, ' +
        'a number, and a symbol.'
      );
    }

    if (password !== confirmPassword) {
      return (
        'The two passwords do not match.'
      );
    }

    if (!consent) {
      return (
        'Please confirm that you understand ' +
        'how your voter details will be used.'
      );
    }

    return '';
  }

  function reviewRegistration() {
    const validationError =
      validateForm();

    setSuccess('');
    setError(validationError);

    if (validationError) {
      scrollToTop();
      return;
    }

    setReviewing(true);
    scrollToTop();
  }

  function editRegistration() {
    setError('');
    setSuccess('');
    setReviewing(false);
    scrollToTop();
  }

  async function submitRegistration() {
    const validationError =
      validateForm();

    if (validationError) {
      setError(validationError);
      setReviewing(false);
      scrollToTop();
      return;
    }

    setError('');
    setSuccess('');
    setSubmitting(true);

    try {
      const response = await fetch(
        `${API}/api/register`,
        {
          method: 'POST',

          headers: {
            'Content-Type':
              'application/json',
          },

          body: JSON.stringify({
            full_name:
              fullName.trim(),

            date_of_birth:
              toIsoDate(dateOfBirth),

            voter_id:
              voterId
                .trim()
                .toUpperCase(),

            phone_e164:
              `+91${mobileNumber}`,

            email:
              email.trim() ||
              undefined,

            state:
              state.trim(),

            constituency:
              constituency.trim(),

            password,
          }),
        }
      );

      const responseText =
        await response.text();

      let body = {};

      try {
        body = responseText
          ? JSON.parse(responseText)
          : {};
      } catch {
        body = {};
      }

      if (response.status !== 201) {
        setError(
          body.error ||
            'Registration could not be completed.'
        );

        scrollToTop();
        return;
      }

      setSuccess(
        'Registration complete. ' +
          'Taking you to secure loginâ€¦'
      );

      scrollToTop();

      setTimeout(() => {
        navigation.replace('Login');
      }, 1200);
    } catch {
      setError(
        'Could not reach SecureVote. ' +
          'Check that the backend is running ' +
          'and try again.'
      );

      scrollToTop();
    } finally {
      setSubmitting(false);
    }
  }

  function showLanguages() {
    Alert.alert(
      'Choose language',
      'English is currently active. ' +
        'More languages will be ' +
        'connected later.'
    );
  }

  function showAccessibility() {
    Alert.alert(
      'Accessibility',
      'Screen-reader labels and ' +
        'larger-text support are enabled ' +
        'for this form.'
    );
  }

  return (
    <SafeAreaView
      style={styles.safeArea}
    >
      <KeyboardAvoidingView
        behavior={
          Platform.OS === 'ios'
            ? 'padding'
            : undefined
        }
        style={styles.keyboardView}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={
            styles.page
          }
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={
            false
          }
        >
          <View style={styles.content}>
            <Header
              navigation={navigation}
              onLanguagePress={
                showLanguages
              }
              onAccessibilityPress={
                showAccessibility
              }
            />

            <Text style={styles.title}>
              {reviewing
                ? 'Review registration'
                : 'New voter registration'}
            </Text>

            <Text
              style={styles.subtitle}
            >
              {reviewing
                ? (
                    'Check each detail before ' +
                    'creating your SecureVote ' +
                    'account.'
                  )
                : (
                    'Complete all sections below. ' +
                    'Your information is protected.'
                  )}
            </Text>

            <ProgressSteps
              reviewing={reviewing}
            />

            {error ? (
              <StatusMessage
                icon="alert-circle-outline"
                text={error}
                tone="error"
              />
            ) : null}

            {success ? (
              <StatusMessage
                icon="checkmark-circle-outline"
                text={success}
                tone="success"
              />
            ) : null}

            {reviewing ? (
              <ReviewForm
                fullName={
                  fullName.trim()
                }
                dateOfBirth={
                  dateOfBirth
                }
                voterId={
                  voterId
                    .trim()
                    .toUpperCase()
                }
                mobileNumber={
                  mobileNumber
                }
                email={email.trim()}
                state={state.trim()}
                constituency={
                  constituency.trim()
                }
                submitting={
                  submitting
                }
                onEdit={
                  editRegistration
                }
                onSubmit={
                  submitRegistration
                }
              />
            ) : (
              <>
                <SectionHeader
                  icon="person-outline"
                  title="Identity"
                />

                <Field
                  label="Full name"
                  icon="person-outline"
                  value={fullName}
                  onChangeText={
                    setFullName
                  }
                  placeholder={
                    'Enter your full name'
                  }
                  autoComplete="name"
                  textContentType="name"
                />

                <Field
                  label="Date of birth"
                  icon="calendar-outline"
                  value={dateOfBirth}
                  onChangeText={(
                    value
                  ) =>
                    setDateOfBirth(
                      formatDateInput(
                        value
                      )
                    )
                  }
                  placeholder={
                    'DD / MM / YYYY'
                  }
                  keyboardType="number-pad"
                  maxLength={14}
                />

                <Field
                  label="Voter / EPIC ID"
                  icon="card-outline"
                  value={voterId}
                  onChangeText={(
                    value
                  ) =>
                    setVoterId(
                      value.toUpperCase()
                    )
                  }
                  placeholder={
                    'Enter your Voter / EPIC ID'
                  }
                  autoCapitalize="characters"
                  maxLength={20}
                />

                <InfoNote
                  text={
                    'Used only to confirm ' +
                    'eligibility and prevent ' +
                    'duplicate registration.'
                  }
                />

                <SectionHeader
                  icon="call-outline"
                  title="Contact"
                />

                <Field
                  label="Mobile number"
                  icon="call-outline"
                  prefix="+91"
                  value={mobileNumber}
                  onChangeText={(
                    value
                  ) =>
                    setMobileNumber(
                      normalizeMobileInput(
                        value
                      )
                    )
                  }
                  placeholder={
                    '10-digit mobile number'
                  }
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  textContentType={
                    'telephoneNumber'
                  }
                  maxLength={10}
                />

                <Field
                  label={
                    'Email address (optional)'
                  }
                  icon="mail-outline"
                  value={email}
                  onChangeText={setEmail}
                  placeholder={
                    'you@example.com'
                  }
                  keyboardType={
                    'email-address'
                  }
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  textContentType={
                    'emailAddress'
                  }
                />

                <InfoNote
                  text={
                    'Your phone receives login ' +
                    'OTPs. Email is optional and ' +
                    'can also be used to sign in.'
                  }
                />

                <SectionHeader
                  icon="location-outline"
                  title="Location"
                />

                <Field
                  label={
                    'State or Union Territory'
                  }
                  icon="map-outline"
                  value={state}
                  onChangeText={setState}
                  placeholder={
                    'Enter your State or UT'
                  }
                  autoCapitalize="words"
                />

                <Field
                  label="Constituency"
                  icon="location-outline"
                  value={constituency}
                  onChangeText={
                    setConstituency
                  }
                  placeholder={
                    'Enter your constituency'
                  }
                  autoCapitalize="words"
                />

                <InfoNote
                  text={
                    'These two details match you ' +
                    'to the correct election. ' +
                    'We do not collect your ' +
                    'residential address.'
                  }
                />

                <SectionHeader
                  icon="lock-closed-outline"
                  title="Security"
                />

                <Field
                  label="Create password"
                  icon="lock-closed-outline"
                  value={password}
                  onChangeText={
                    setPassword
                  }
                  placeholder={
                    'Enter a strong password'
                  }
                  secureTextEntry={
                    !showPassword
                  }
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete={
                    'new-password'
                  }
                  textContentType={
                    'newPassword'
                  }
                  rightIcon={
                    showPassword
                      ? 'eye-off-outline'
                      : 'eye-outline'
                  }
                  onRightIconPress={() =>
                    setShowPassword(
                      (value) => !value
                    )
                  }
                  rightIconLabel={
                    showPassword
                      ? 'Hide password'
                      : 'Show password'
                  }
                />

                <Text
                  style={
                    styles.passwordHelp
                  }
                >
                  12+ characters â€¢ uppercase
                  {' â€¢ '}lowercase â€¢ number
                  {' â€¢ '}symbol
                </Text>

                <Field
                  label="Confirm password"
                  icon="lock-closed-outline"
                  value={confirmPassword}
                  onChangeText={
                    setConfirmPassword
                  }
                  placeholder={
                    'Re-enter your password'
                  }
                  secureTextEntry={
                    !showConfirmPassword
                  }
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete={
                    'new-password'
                  }
                  textContentType={
                    'newPassword'
                  }
                  rightIcon={
                    showConfirmPassword
                      ? 'eye-off-outline'
                      : 'eye-outline'
                  }
                  onRightIconPress={() =>
                    setShowConfirmPassword(
                      (value) => !value
                    )
                  }
                  rightIconLabel={
                    showConfirmPassword
                      ? 'Hide password'
                      : 'Show password'
                  }
                />

                <Pressable
                  style={
                    styles.consentRow
                  }
                  onPress={() =>
                    setConsent(
                      (value) => !value
                    )
                  }
                  accessibilityRole={
                    'checkbox'
                  }
                  accessibilityState={{
                    checked: consent,
                  }}
                  accessibilityLabel={
                    'I understand how my ' +
                    'voter details will be used'
                  }
                >
                  <Ionicons
                    name={
                      consent
                        ? 'checkbox'
                        : 'square-outline'
                    }
                    size={23}
                    color={
                      consent
                        ? colors.primary
                        : colors.muted
                    }
                  />

                  <Text
                    style={
                      styles.consentText
                    }
                  >
                    I understand how my voter
                    details will be used.
                  </Text>
                </Pressable>

                <PrimaryButton
                  icon="arrow-forward"
                  label={
                    'Review registration'
                  }
                  onPress={
                    reviewRegistration
                  }
                />

                <Text
                  style={
                    styles.bottomNote
                  }
                >
                  After registration, sign in
                  with your email or mobile
                  number. Login is protected
                  by an OTP sent to your
                  registered phone.
                </Text>

                <Pressable
                  onPress={() =>
                    navigation.navigate(
                      'Login'
                    )
                  }
                  style={
                    styles.loginLink
                  }
                  accessibilityRole={
                    'button'
                  }
                >
                  <Text
                    style={
                      styles.loginLinkText
                    }
                  >
                    Already registered? Log in
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Header({
  navigation,
  onLanguagePress,
  onAccessibilityPress,
}) {
  return (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        <Pressable
          style={styles.backButton}
          onPress={() =>
            navigation.goBack()
          }
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons
            name="arrow-back"
            size={23}
            color={colors.text}
          />
        </Pressable>

        <View
          style={styles.brandShield}
        >
          <Ionicons
            name="shield-checkmark"
            size={17}
            color="#FFFFFF"
          />
        </View>

        <Text
          style={styles.brandName}
        >
          SecureVote
        </Text>
      </View>

      <View
        style={styles.headerActions}
      >
        <Pressable
          style={
            styles.languageButton
          }
          onPress={onLanguagePress}
          accessibilityRole="button"
          accessibilityLabel={
            'Select language'
          }
        >
          <Ionicons
            name="globe-outline"
            size={15}
            color={colors.text}
          />

          <Text
            style={
              styles.languageText
            }
          >
            English
          </Text>

          <Ionicons
            name="chevron-down"
            size={12}
            color={colors.muted}
          />
        </Pressable>

        <Pressable
          style={
            styles.accessibilityButton
          }
          onPress={
            onAccessibilityPress
          }
          accessibilityRole="button"
          accessibilityLabel={
            'Accessibility options'
          }
        >
          <Ionicons
            name="accessibility-outline"
            size={20}
            color={colors.text}
          />
        </Pressable>
      </View>
    </View>
  );
}

function ProgressSteps({ reviewing }) {
  return (
    <View style={styles.progressCard}>
      {progressSteps.map(
        (step, index) => {
          const active = reviewing
            ? step.key === 'review'
            : step.key === 'identity';

          const completed =
            reviewing &&
            step.key !== 'review';

          return (
            <React.Fragment
              key={step.key}
            >
              <View
                style={
                  styles.progressStep
                }
              >
                <Ionicons
                  name={
                    completed
                      ? 'checkmark-circle'
                      : step.icon
                  }
                  size={16}
                  color={
                    active || completed
                      ? colors.primary
                      : colors.muted
                  }
                />

                <Text
                  style={[
                    styles.progressText,
                    (
                      active ||
                      completed
                    ) &&
                      styles.progressTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {step.label}
                </Text>
              </View>

              {index <
              progressSteps.length - 1 ? (
                <View
                  style={[
                    styles.progressLine,
                    completed &&
                      styles.progressLineActive,
                  ]}
                />
              ) : null}
            </React.Fragment>
          );
        }
      )}
    </View>
  );
}

function SectionHeader({
  icon,
  title,
}) {
  return (
    <View
      style={styles.sectionHeader}
    >
      <Ionicons
        name={icon}
        size={18}
        color={colors.primary}
      />

      <Text
        style={styles.sectionTitle}
      >
        {title}
      </Text>

      <View
        style={styles.sectionLine}
      />
    </View>
  );
}

function Field({
  label,
  icon,
  prefix,
  rightIcon,
  onRightIconPress,
  rightIconLabel,
  ...inputProps
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>
        {label}
      </Text>

      <View
        style={styles.inputShell}
      >
        <Ionicons
          name={icon}
          size={18}
          color={colors.muted}
        />

        {prefix ? (
          <Text
            style={styles.inputPrefix}
          >
            {prefix}
          </Text>
        ) : null}

        <TextInput
          {...inputProps}
          style={styles.input}
          placeholderTextColor={
            '#91A0B3'
          }
          accessibilityLabel={label}
        />

        {rightIcon ? (
          <Pressable
            onPress={
              onRightIconPress
            }
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={
              rightIconLabel
            }
          >
            <Ionicons
              name={rightIcon}
              size={20}
              color={colors.muted}
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function InfoNote({ text }) {
  return (
    <View style={styles.infoNote}>
      <Ionicons
        name={
          'information-circle-outline'
        }
        size={18}
        color={colors.primary}
      />

      <Text
        style={styles.infoNoteText}
      >
        {text}
      </Text>
    </View>
  );
}

function StatusMessage({
  icon,
  text,
  tone,
}) {
  const isSuccess =
    tone === 'success';

  return (
    <View
      style={[
        styles.statusMessage,
        isSuccess
          ? styles.successMessage
          : styles.errorMessage,
      ]}
      accessibilityRole="alert"
    >
      <Ionicons
        name={icon}
        size={20}
        color={
          isSuccess
            ? colors.green
            : colors.red
        }
      />

      <Text
        style={[
          styles.statusText,
          {
            color: isSuccess
              ? colors.green
              : colors.red,
          },
        ]}
      >
        {text}
      </Text>
    </View>
  );
}

function ReviewForm({
  fullName,
  dateOfBirth,
  voterId,
  mobileNumber,
  email,
  state,
  constituency,
  submitting,
  onEdit,
  onSubmit,
}) {
  return (
    <>
      <ReviewSection
        icon="person-outline"
        title="Identity"
      >
        <ReviewRow
          label="Full name"
          value={fullName}
        />

        <ReviewRow
          label="Date of birth"
          value={dateOfBirth}
        />

        <ReviewRow
          label="Voter / EPIC ID"
          value={voterId}
          isLast
        />
      </ReviewSection>

      <ReviewSection
        icon="call-outline"
        title="Contact"
      >
        <ReviewRow
          label="Mobile number"
          value={
            `+91 ${mobileNumber}`
          }
        />

        <ReviewRow
          label="Email"
          value={
            email || 'Not provided'
          }
          isLast
        />
      </ReviewSection>

      <ReviewSection
        icon="location-outline"
        title={
          'Location confirmation'
        }
      >
        <ReviewRow
          label="State / UT"
          value={state}
        />

        <ReviewRow
          label="Constituency"
          value={constituency}
          isLast
        />
      </ReviewSection>

      <ReviewSection
        icon="lock-closed-outline"
        title="Security"
      >
        <ReviewRow
          label="Password"
          value="â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢"
          isLast
        />
      </ReviewSection>

      <InfoNote
        text={
          'Only your State/UT and ' +
          'constituency are collected for ' +
          'election matching. Your ' +
          'residential address is not requested.'
        }
      />

      <PrimaryButton
        icon={
          'shield-checkmark-outline'
        }
        label={
          'Submit registration'
        }
        onPress={onSubmit}
        loading={submitting}
      />

      <Pressable
        style={styles.editButton}
        onPress={onEdit}
        disabled={submitting}
        accessibilityRole="button"
      >
        <Ionicons
          name="create-outline"
          size={18}
          color={colors.primary}
        />

        <Text
          style={
            styles.editButtonText
          }
        >
          Edit details
        </Text>
      </Pressable>
    </>
  );
}

function ReviewSection({
  icon,
  title,
  children,
}) {
  return (
    <View style={styles.reviewCard}>
      <View
        style={styles.reviewHeader}
      >
        <View
          style={styles.reviewIcon}
        >
          <Ionicons
            name={icon}
            size={18}
            color={colors.primary}
          />
        </View>

        <Text
          style={styles.reviewTitle}
        >
          {title}
        </Text>
      </View>

      {children}
    </View>
  );
}

function ReviewRow({
  label,
  value,
  isLast = false,
}) {
  return (
    <View
      style={[
        styles.reviewRow,
        isLast &&
          styles.reviewRowLast,
      ]}
    >
      <Text
        style={styles.reviewLabel}
      >
        {label}
      </Text>

      <Text
        style={styles.reviewValue}
      >
        {value}
      </Text>
    </View>
  );
}

function PrimaryButton({
  icon,
  label,
  onPress,
  loading = false,
}) {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.primaryButton,

        pressed &&
          !loading &&
          styles.primaryButtonPressed,

        loading &&
          styles.buttonDisabled,
      ]}
      onPress={onPress}
      disabled={loading}
      accessibilityRole="button"
      accessibilityState={{
        disabled: loading,
      }}
    >
      {loading ? (
        <ActivityIndicator
          color="#FFFFFF"
        />
      ) : (
        <>
          <Text
            style={
              styles.primaryButtonText
            }
          >
            {label}
          </Text>

          <Ionicons
            name={icon}
            size={20}
            color="#FFFFFF"
          />
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor:
      colors.background,
  },

  keyboardView: {
    flex: 1,
  },

  page: {
    flexGrow: 1,
    alignItems: 'center',
    paddingBottom: 34,
  },

  content: {
    width: '100%',
    maxWidth: 620,
    paddingHorizontal: 18,
  },

  header: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent:
      'space-between',
  },

  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },

  backButton: {
    width: 34,
    height: 38,
    justifyContent: 'center',
    marginRight: 3,
  },

  brandShield: {
    width: 27,
    height: 31,
    borderRadius: 8,
    backgroundColor:
      colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 7,
  },

  brandName: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },

  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
  },

  languageButton: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor:
      colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 8,
    marginRight: 7,
  },

  languageText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '600',
    marginHorizontal: 5,
  },

  accessibilityButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor:
      colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },

  title: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginTop: 6,
    marginBottom: 5,
  },

  subtitle: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 13,
  },

  progressCard: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor:
      colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    paddingHorizontal: 8,
    marginBottom: 18,
  },

  progressStep: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 3,
  },

  progressText: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '600',
    marginLeft: 3,
  },

  progressTextActive: {
    color: colors.primary,
  },

  progressLine: {
    flex: 1,
    height: 1,
    minWidth: 4,
    backgroundColor:
      colors.border,
    marginHorizontal: 2,
  },

  progressLineActive: {
    backgroundColor:
      colors.primary,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 7,
    marginBottom: 11,
  },

  sectionTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
    marginLeft: 6,
  },

  sectionLine: {
    flex: 1,
    height: 1,
    backgroundColor:
      colors.border,
    marginLeft: 10,
  },

  field: {
    marginBottom: 12,
  },

  label: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 5,
  },

  inputShell: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor:
      colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 9,
    paddingHorizontal: 12,
  },

  inputPrefix: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 9,
    paddingRight: 9,
    borderRightWidth: 1,
    borderRightColor:
      colors.border,
  },

  input: {
    flex: 1,
    minWidth: 0,
    color: colors.text,
    fontSize: 14,
    paddingVertical: 11,
    paddingHorizontal: 10,
  },

  infoNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor:
      colors.paleBlue,
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 9,
    marginBottom: 17,
  },

  infoNoteText: {
    flex: 1,
    color: '#38536F',
    fontSize: 11,
    lineHeight: 16,
    marginLeft: 7,
  },

  passwordHelp: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: -6,
    marginBottom: 12,
    paddingLeft: 2,
  },

  consentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    marginTop: 1,
    marginBottom: 14,
  },

  consentText: {
    flex: 1,
    color: colors.text,
    fontSize: 12,
    lineHeight: 18,
    marginLeft: 8,
  },

  statusMessage: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: 9,
    padding: 11,
    marginBottom: 14,
  },

  errorMessage: {
    backgroundColor:
      colors.paleRed,
    borderWidth: 1,
    borderColor: '#FFD1CC',
  },

  successMessage: {
    backgroundColor:
      colors.paleGreen,
    borderWidth: 1,
    borderColor: '#BCE7CF',
  },

  statusText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
    marginLeft: 7,
  },

  primaryButton: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor:
      colors.primary,
    borderRadius: 10,
    paddingHorizontal: 18,
    marginTop: 5,
  },

  primaryButtonPressed: {
    backgroundColor:
      colors.primaryDark,
  },

  buttonDisabled: {
    opacity: 0.72,
  },

  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    marginRight: 8,
  },

  bottomNote: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    textAlign: 'center',
    paddingHorizontal: 18,
    marginTop: 10,
  },

  loginLink: {
    alignItems: 'center',
    paddingVertical: 14,
    marginTop: 2,
  },

  loginLinkText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },

  reviewCard: {
    backgroundColor:
      colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    padding: 13,
    marginBottom: 12,
  },

  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor:
      '#EAF0F6',
  },

  reviewIcon: {
    width: 31,
    height: 31,
    borderRadius: 9,
    backgroundColor:
      colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },

  reviewTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },

  reviewRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor:
      '#EDF2F7',
  },

  reviewRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 1,
  },

  reviewLabel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '600',
    marginBottom: 3,
  },

  reviewValue: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },

  editButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor:
      colors.primary,
    borderRadius: 10,
    marginTop: 10,
  },

  editButtonText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '800',
    marginLeft: 7,
  },
});
