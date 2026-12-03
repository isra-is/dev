import EntryGuide from '../accessibility/EntryGuide';
// LoginScreen.js - SecureVote password, OTP and password recovery

import React, { useEffect, useRef, useState } from 'react';

import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import SecureVoteLanguageSelector from '../i18n/SecureVoteLanguageSelector';
import { useSecureVoteI18n } from '../i18n/SecureVoteI18n';

import {
  formatSecureVoteCopy,
  getSecureVoteLoginCopy,
} from '../i18n/SecureVoteLoginCopy';

import { API } from '../config/api';

import {
  useAccessibility,
  useAccessibleHomeStyles,
} from '../accessibility/AccessibilitySettings';

const colors = {
  background: '#FFFDF8',
  surface: '#FFFFFF',
  primary: '#1769E8',
  primaryDark: '#0F56C6',
  text: '#102A43',
  muted: '#62748A',
  border: '#D7E1ED',
  paleBlue: '#EEF5FF',
  red: '#B42318',
  paleRed: '#FFF1F0',
};

function normalizeIdentifier(value) {
  const trimmed = value.trim();

  if (trimmed.includes('@')) {
    return trimmed.toLowerCase();
  }

  let phone = trimmed.replace(/[\s().-]/g, '');

  if (/^[6-9]\d{9}$/.test(phone)) {
    phone = `+91${phone}`;
  } else if (/^91[6-9]\d{9}$/.test(phone)) {
    phone = `+${phone}`;
  }

  return phone;
}

function isValidIdentifier(value) {
  if (value.includes('@')) {
    return /^\S+@\S+\.\S+$/.test(value);
  }

  return /^\+[1-9]\d{7,14}$/.test(value);
}

async function readResponse(response) {
  const responseText = await response.text();

  try {
    return responseText ? JSON.parse(responseText) : {};
  } catch {
    return {};
  }
}

export default function LoginScreen({ navigation }) {
  const styles = useAccessibleHomeStyles(baseStyles);
  const { openAccessibility } = useAccessibility();
  const { language, languageInfo } = useSecureVoteI18n();

  const copy = getSecureVoteLoginCopy(language);

  const localizedText = {
    writingDirection: languageInfo.direction,
  };

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [maskedPhone, setMaskedPhone] = useState('');
  const [loginStep, setLoginStep] = useState('credentials');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  function showAccessibility() {
    openAccessibility();
  }

  function showPasswordRecovery() {
    if (submitting) return;

    setPassword('');
    setShowPassword(false);
    setOtp('');
    setChallengeId('');
    setMaskedPhone('');
    setError('');
    setLoginStep('reset');
  }

  function returnToCredentials() {
    setLoginStep('credentials');
    setPassword('');
    setShowPassword(false);
    setChallengeId('');
    setMaskedPhone('');
    setOtp('');
    setError('');
  }

  async function submitLogin() {
    if (submitting) return;

    setError('');

    if (loginStep === 'credentials') {
      const normalizedIdentifier = normalizeIdentifier(identifier);

      if (!normalizedIdentifier || !password) {
        setError(copy.credentialsRequired);
        return;
      }

      if (!isValidIdentifier(normalizedIdentifier)) {
        setError(copy.invalidIdentifier);
        return;
      }

      setSubmitting(true);

      try {
        const response = await fetch(`${API}/api/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            identifier: normalizedIdentifier,
            password,
          }),
        });

        const body = await readResponse(response);

        if (
          response.status === 202 &&
          body.requires_otp === true &&
          body.challenge_id
        ) {
          setChallengeId(body.challenge_id);
          setMaskedPhone(body.masked_phone || copy.registeredPhone);
          setPassword('');
          setOtp('');
          setLoginStep('otp');
          return;
        }

        setError(body.error || copy.loginFailed);
      } catch {
        setError(copy.connectionError);
      } finally {
        setSubmitting(false);
      }

      return;
    }

    if (!/^\d{6}$/.test(otp.trim())) {
      setError(copy.invalidOtp);
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch(`${API}/api/login/verify-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          challenge_id: challengeId,
          otp: otp.trim(),
        }),
      });

      const body = await readResponse(response);

      if (response.status === 200 && body.token) {
        await AsyncStorage.setItem('token', body.token);
        await AsyncStorage.setItem('voter', JSON.stringify(body.voter));

        let faceSecurityRequired = false;

        try {
          const faceStatusResponse = await fetch(
            `${API}/api/me/face-enrollment`,
            {
              headers: {
                Authorization: `Bearer ${body.token}`,
              },
            }
          );

          const faceStatus = await readResponse(faceStatusResponse);

          faceSecurityRequired =
            faceStatusResponse.ok && faceStatus?.enrolled === true;
        } catch {
          // Preserve the existing advisory face-status behavior.
          faceSecurityRequired = false;
        }

        navigation.reset({
          index: 0,
          routes: [
            faceSecurityRequired
              ? {
                  name: 'FaceEnrollment',
                  params: {
                    postOtpVerification: true,
                  },
                }
              : {
                  name: 'Dashboard',
                },
          ],
        });

        return;
      }

      setError(body.error || copy.otpFailed);
    } catch {
      setError(copy.connectionError);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView nativeID="securevote-login" style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView
          contentContainerStyle={styles.page}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.content}>
            <Header
              navigation={navigation}
              onAccessibilityPress={showAccessibility}
              copy={copy}
            />

            <Image
              source={require('../../assets/secure-vote-hero.png')}
              style={styles.heroImage}
              resizeMode="contain"
              accessibilityLabel={copy.heroLabel}
            />

            <EntryGuide stage={loginStep === 'credentials' ? 'login' : loginStep === 'reset' ? 'reset' : 'otp'} navigation={navigation} error={error} errorId="securevote-login-error" />
            <View style={styles.loginCard}>
              {loginStep === 'reset' ? (
                <PasswordResetForm
                  copy={copy}
                  localizedText={localizedText}
                  initialIdentifier={identifier}
                  onClose={(resetIdentifier) => {
                    setIdentifier(resetIdentifier);
                    returnToCredentials();
                  }}
                />
              ) : (
                <>
                  <Text accessibilityRole="header" style={[styles.title, localizedText]}>
                    {loginStep === 'credentials'
                      ? copy.welcomeBack
                      : copy.verifyYou}
                  </Text>

                  <Text style={[styles.subtitle, localizedText]}>
                    {loginStep === 'credentials'
                      ? copy.credentialsSubtitle
                      : formatSecureVoteCopy(copy.otpSubtitle, {
                          phone: maskedPhone,
                        })}
                  </Text>

                  {error ? (
                    <View
                      style={styles.errorMessage}
                      nativeID="securevote-login-error"
                      {...(Platform.OS === 'web' ? {tabIndex:-1} : {})}
                      accessibilityRole="alert"
                    >
                      <Ionicons
                        name="alert-circle-outline"
                        size={19}
                        color={colors.red}
                      />

                      <Text style={[styles.errorText, localizedText]}>
                        {error}
                      </Text>
                    </View>
                  ) : null}

                  {loginStep === 'credentials' ? (
                    <>
                      <Text style={[styles.label, localizedText]}>
                        {copy.identifier}
                      </Text>

                      <InputShell icon="person-outline">
                        <TextInput
                          style={styles.input}
                          value={identifier}
                          onChangeText={setIdentifier}
                          autoCapitalize="none"
                          autoCorrect={false}
                          autoComplete="username"
                          textContentType="username"
                          placeholder={copy.identifierPlaceholder}
                          placeholderTextColor="#91A0B3"
                          accessibilityLabel={copy.identifier}
                        />
                      </InputShell>

                      <Text style={[styles.label, localizedText]}>
                        {copy.password}
                      </Text>

                      <InputShell icon="lock-closed-outline">
                        <TextInput
                          style={styles.input}
                          value={password}
                          onChangeText={setPassword}
                          secureTextEntry={!showPassword}
                          autoCapitalize="none"
                          autoCorrect={false}
                          autoComplete="current-password"
                          textContentType="password"
                          placeholder={copy.passwordPlaceholder}
                          placeholderTextColor="#91A0B3"
                          accessibilityLabel={copy.password}
                          onSubmitEditing={submitLogin}
                        />

                        <Pressable
                          onPress={() => setShowPassword((value) => !value)}
                          hitSlop={10}
                          accessibilityRole="button"
                          accessibilityLabel={
                            showPassword
                              ? copy.hidePassword
                              : copy.showPassword
                          }
                        >
                          <Ionicons
                            name={
                              showPassword
                                ? 'eye-off-outline'
                                : 'eye-outline'
                            }
                            size={20}
                            color={colors.muted}
                          />
                        </Pressable>
                      </InputShell>

                      <Pressable
                        style={styles.forgotButton}
                        onPress={showPasswordRecovery}
                        accessibilityRole="button"
                        accessibilityLabel={copy.forgotTitle}
                      >
                        <Text style={[styles.forgotText, localizedText]}>
                          {copy.forgotTitle}
                        </Text>
                      </Pressable>

                      <PrimaryButton
                        label={copy.voterLogin}
                        icon="person-circle-outline"
                        loading={submitting}
                        onPress={submitLogin}
                      />

                      <View style={styles.dividerRow}>
                        <View style={styles.dividerLine} />

                        <Text style={[styles.dividerText, localizedText]}>
                          {copy.newToSecureVote}
                        </Text>

                        <View style={styles.dividerLine} />
                      </View>

                      <Pressable
                        style={({ pressed }) => [
                          styles.createButton,
                          pressed && styles.createButtonPressed,
                        ]}
                        onPress={() => navigation.navigate('Register')}
                        accessibilityRole="button"
                        accessibilityLabel={copy.createAccount}
                      >
                        <Ionicons
                          name="person-add-outline"
                          size={21}
                          color={colors.primary}
                        />

                        <Text
                          style={[styles.createButtonText, localizedText]}
                        >
                          {copy.createAccount}
                        </Text>
                      </Pressable>

                      <Pressable
                        style={({ pressed }) => [
                          styles.adminAccessLink,
                          pressed && styles.adminAccessLinkPressed,
                        ]}
                        onPress={() => navigation.navigate('AdminLogin')}
                        accessibilityRole="button"
                        accessibilityLabel={copy.administrator}
                      >
                        <Ionicons
                          name="lock-closed-outline"
                          size={16}
                          color="#62748A"
                        />

                        <Text
                          style={[styles.adminAccessText, localizedText]}
                        >
                          {copy.administrator}
                        </Text>

                        <Ionicons
                          name="chevron-forward"
                          size={16}
                          color="#8A9AAF"
                        />
                      </Pressable>
                    </>
                  ) : (
                    <>
                      <View style={styles.otpIcon}>
                        <Ionicons
                          name="shield-checkmark-outline"
                          size={29}
                          color={colors.primary}
                        />
                      </View>

                      <Text style={[styles.label, localizedText]}>
                        {copy.otpLabel}
                      </Text>

                      <InputShell icon="keypad-outline">
                        <TextInput
                          style={[styles.input, styles.otpInput]}
                          value={otp}
                          onChangeText={(value) =>
                            setOtp(value.replace(/\D/g, '').slice(0, 6))
                          }
                          keyboardType="number-pad"
                          autoComplete="sms-otp"
                          textContentType="oneTimeCode"
                          maxLength={6}
                          placeholder="000000"
                          placeholderTextColor="#AAB6C5"
                          accessibilityLabel={copy.otpLabel}
                          onSubmitEditing={submitLogin}
                        />
                      </InputShell>

                      <PrimaryButton
                        label={copy.verifyContinue}
                        icon="arrow-forward"
                        loading={submitting}
                        onPress={submitLogin}
                      />

                      <Pressable
                        style={styles.backToLoginButton}
                        onPress={returnToCredentials}
                        disabled={submitting}
                        accessibilityRole="button"
                      >
                        <Ionicons
                          name="arrow-back"
                          size={17}
                          color={colors.primary}
                        />

                        <Text
                          style={[styles.backToLoginText, localizedText]}
                        >
                          {copy.useDifferentIdentifier}
                        </Text>
                      </Pressable>
                    </>
                  )}
                </>
              )}
            </View>

            <View style={styles.securityNote}>
              <View style={styles.securityIcon}>
                <Ionicons
                  name="lock-closed"
                  size={22}
                  color={colors.primary}
                />
              </View>

              <Text style={[styles.securityText, localizedText]}>
                {copy.securityNote}
              </Text>
            </View>

            <Text style={[styles.footer, localizedText]}>
              {copy.footer}
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function PasswordResetForm({
  copy,
  localizedText,
  initialIdentifier,
  onClose,
}) {
  const styles = useAccessibleHomeStyles(baseStyles);

  const [step, setStep] = useState('request');
  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [challengeId, setChallengeId] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState('');
  const [expiresAt, setExpiresAt] = useState(0);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now());

  const active = useRef(true);
  const pending = useRef(false);
  const controller = useRef(null);

  useEffect(() => {
    active.current = true;

    return () => {
      active.current = false;
      controller.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (step === 'success') return undefined;

    const timer = setInterval(() => setNow(Date.now()), 1000);

    return () => clearInterval(timer);
  }, [step]);

  const remaining = Math.max(
    0,
    Math.ceil((expiresAt - now) / 1000)
  );

  const resendWait = Math.max(
    0,
    Math.ceil((resendAt - now) / 1000)
  );

  const clock =
    `${Math.floor(remaining / 60)}:` +
    String(remaining % 60).padStart(2, '0');

  async function postReset(action, payload) {
    const abort = new AbortController();
    controller.current = abort;

    const timeout = setTimeout(() => abort.abort(), 30000);

    try {
      const response = await fetch(
        `${API}/api/password-reset/${action}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: abort.signal,
        }
      );

      return {
        response,
        body: await readResponse(response),
      };
    } finally {
      clearTimeout(timeout);

      if (controller.current === abort) {
        controller.current = null;
      }
    }
  }

  async function requestCode() {
    if (pending.current || Date.now() < resendAt) return;

    const normalized = normalizeIdentifier(identifier);

    if (!isValidIdentifier(normalized)) {
      setErrorKey('invalidIdentifier');
      return;
    }

    pending.current = true;
    setBusy(true);
    setErrorKey('');

    // The server may have processed a request even if the connection fails.
    setResendAt(Date.now() + 60000);

    try {
      const { response, body } = await postReset('request', {
        identifier: normalized,
      });

      if (!active.current) return;

      if (
        response.status === 202 &&
        typeof body.challenge_id === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          body.challenge_id
        ) &&
        Number.isFinite(body.expires_in_seconds) &&
        body.expires_in_seconds > 0
      ) {
        const receivedAt = Date.now();

        setIdentifier(normalized);
        setChallengeId(body.challenge_id);
        setOtp('');
        setPassword('');
        setConfirmation('');
        setVisible(false);

        setExpiresAt(
          receivedAt + Math.min(body.expires_in_seconds, 300) * 1000
        );

        setResendAt(receivedAt + 60000);
        setNow(receivedAt);
        setStep('code');
      } else {
        setErrorKey(
          response.status === 429
            ? 'resetRateLimit'
            : 'resetUnavailable'
        );
      }
    } catch {
      if (active.current) {
        setErrorKey('connectionError');
      }
    } finally {
      pending.current = false;

      if (active.current) {
        setBusy(false);
      }
    }
  }

  async function changePassword() {
    if (pending.current) return;

    if (Date.now() >= expiresAt) {
      setErrorKey('resetExpired');
      return;
    }

    if (!/^\d{6}$/.test(otp)) {
      setErrorKey('invalidOtp');
      return;
    }

    // Match the backend's UTF-8 password length limit.
    const bytes = Array.from(password).reduce((total, char) => {
      const point = char.codePointAt(0);

      return (
        total +
        (point <= 0x7f
          ? 1
          : point <= 0x7ff
            ? 2
            : point <= 0xffff
              ? 3
              : 4)
      );
    }, 0);

    if (
      password.length < 12 ||
      password.length > 128 ||
      bytes > 72 ||
      !/[A-Z]/.test(password) ||
      !/[a-z]/.test(password) ||
      !/[0-9]/.test(password) ||
      !/[^A-Za-z0-9]/.test(password)
    ) {
      setErrorKey('resetRules');
      return;
    }

    if (password !== confirmation) {
      setErrorKey('resetMismatch');
      return;
    }

    pending.current = true;
    setBusy(true);
    setErrorKey('');

    try {
      const { response } = await postReset('confirm', {
        challenge_id: challengeId,
        otp,
        new_password: password,
      });

      if (!active.current) return;

      if (response.status === 200) {
        setPassword('');
        setConfirmation('');
        setOtp('');
        setChallengeId('');
        setVisible(false);
        setStep('success');
      } else {
        setErrorKey(
          response.status === 429
            ? 'resetRateLimit'
            : response.status === 400
              ? 'resetInvalidCode'
              : 'resetUnavailable'
        );
      }
    } catch {
      if (active.current) {
        setErrorKey('connectionError');
      }
    } finally {
      pending.current = false;

      if (active.current) {
        setBusy(false);
      }
    }
  }

  function action(
    label,
    onPress,
    icon,
    disabled = false,
    secondary = false
  ) {
    return (
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled, busy }}
        style={({ pressed }) => [
          secondary
            ? styles.backToLoginButton
            : styles.primaryButton,
          styles.resetAction,
          disabled && styles.buttonDisabled,
          pressed &&
            !disabled &&
            (secondary
              ? styles.adminAccessLinkPressed
              : styles.primaryButtonPressed),
        ]}
      >
        {busy && !secondary ? (
          <ActivityIndicator color={styles.primaryButtonText.color} />
        ) : (
          <>
            <Ionicons
              name={icon}
              size={20}
              color={
                secondary
                  ? styles.backToLoginText.color
                  : styles.primaryButtonText.color
              }
            />

            <Text
              style={[
                secondary
                  ? styles.backToLoginText
                  : styles.primaryButtonText,
                styles.resetActionText,
                localizedText,
              ]}
            >
              {label}
            </Text>
          </>
        )}
      </Pressable>
    );
  }

  return (
    <View>
      <View style={styles.otpIcon}>
        <Ionicons
          name={
            step === 'success'
              ? 'checkmark-circle-outline'
              : 'key-outline'
          }
          size={28}
          color={styles.forgotText.color}
        />
      </View>

      <Text
        accessibilityRole="header"
        style={[styles.title, localizedText]}
      >
        {step === 'success'
          ? copy.resetSuccessTitle
          : copy.forgotTitle}
      </Text>

      <Text style={[styles.subtitle, localizedText]}>
        {step === 'success'
          ? copy.resetSuccessMessage
          : step === 'request'
            ? copy.resetIntro
            : copy.resetNotice}
      </Text>

      {errorKey ? (
        <View
          style={styles.errorMessage}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <Ionicons
            name="alert-circle-outline"
            size={19}
            color={styles.errorText.color}
          />

          <Text style={[styles.errorText, localizedText]}>
            {copy[errorKey]}
          </Text>
        </View>
      ) : null}

      {step === 'request' ? (
        <>
          <Text style={[styles.label, localizedText]}>
            {copy.identifier}
          </Text>

          <InputShell icon="person-outline">
            <TextInput
              style={styles.input}
              value={identifier}
              onChangeText={setIdentifier}
              editable={!busy}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              textContentType="username"
              accessibilityLabel={copy.identifier}
              placeholder={copy.identifierPlaceholder}
              placeholderTextColor={styles.subtitle.color}
              onSubmitEditing={requestCode}
            />
          </InputShell>

          {action(
            resendWait
              ? formatSecureVoteCopy(copy.resetWait, {
                  seconds: resendWait,
                })
              : copy.resetSend,
            requestCode,
            'paper-plane-outline',
            busy || resendWait > 0
          )}
        </>
      ) : step === 'code' ? (
        <>
          <View style={styles.resetTimer}>
            <Ionicons
              name="time-outline"
              size={16}
              color={styles.subtitle.color}
            />

            <Text style={[styles.resetTimerText, localizedText]}>
              {remaining
                ? formatSecureVoteCopy(copy.resetTimeLeft, {
                    time: clock,
                  })
                : copy.resetExpired}
            </Text>
          </View>

          <Text style={[styles.label, localizedText]}>
            {copy.otpLabel}
          </Text>

          <InputShell icon="keypad-outline">
            <TextInput
              style={[styles.input, styles.otpInput]}
              value={otp}
              onChangeText={(value) =>
                setOtp(value.replace(/\D/g, '').slice(0, 6))
              }
              editable={!busy}
              keyboardType="number-pad"
              maxLength={6}
              autoComplete="sms-otp"
              textContentType="oneTimeCode"
              accessibilityLabel={copy.otpLabel}
              placeholder="000000"
              placeholderTextColor={styles.subtitle.color}
            />
          </InputShell>

          <Text style={[styles.label, localizedText]}>
            {copy.resetNewPassword}
          </Text>

          <InputShell icon="lock-closed-outline">
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              editable={!busy}
              secureTextEntry={!visible}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
              maxLength={128}
              accessibilityLabel={copy.resetNewPassword}
            />

            <Pressable
              onPress={() => setVisible((value) => !value)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={
                visible ? copy.hidePassword : copy.showPassword
              }
              style={styles.resetEye}
            >
              <Ionicons
                name={visible ? 'eye-off-outline' : 'eye-outline'}
                size={21}
                color={styles.subtitle.color}
              />
            </Pressable>
          </InputShell>

          <Text style={[styles.resetHelp, localizedText]}>
            {copy.resetRules}
          </Text>

          <Text style={[styles.label, localizedText]}>
            {copy.resetConfirmPassword}
          </Text>

          <InputShell icon="lock-closed-outline">
            <TextInput
              style={styles.input}
              value={confirmation}
              onChangeText={setConfirmation}
              editable={!busy}
              secureTextEntry={!visible}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
              maxLength={128}
              accessibilityLabel={copy.resetConfirmPassword}
              onSubmitEditing={changePassword}
            />
          </InputShell>

          {action(
            copy.resetSave,
            changePassword,
            'shield-checkmark-outline',
            busy || remaining === 0
          )}

          {action(
            resendWait
              ? formatSecureVoteCopy(copy.resetWait, {
                  seconds: resendWait,
                })
              : copy.resetResend,
            requestCode,
            'refresh-outline',
            busy || resendWait > 0,
            true
          )}
        </>
      ) : null}

      {action(
        copy.resetBack,
        () => onClose(identifier),
        'arrow-back',
        busy,
        step !== 'success'
      )}
    </View>
  );
}

function Header({ navigation, onAccessibilityPress, copy }) {
  const styles = useAccessibleHomeStyles(baseStyles);

  return (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        <Pressable
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={copy.goBack}
        >
          <Ionicons name="arrow-back" size={23} color={colors.text} />
        </Pressable>

        <View style={styles.brandShield}>
          <Ionicons name="shield-checkmark" size={17} color="#FFFFFF" />
        </View>

        <Text style={styles.brandName}>SecureVote</Text>
      </View>

      <View style={styles.headerActions}>
        <SecureVoteLanguageSelector />

        <Pressable
          style={styles.accessibilityButton}
          onPress={onAccessibilityPress}
          accessibilityRole="button"
          accessibilityLabel={copy.accessibilityOptions}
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

function InputShell({ icon, children }) {
  const styles = useAccessibleHomeStyles(baseStyles);

  return (
    <View style={styles.inputShell}>
      <Ionicons name={icon} size={18} color={colors.muted} />
      {children}
    </View>
  );
}

function PrimaryButton({ label, icon, loading, onPress }) {
  const styles = useAccessibleHomeStyles(baseStyles);

  return (
    <Pressable
      style={({ pressed }) => [
        styles.primaryButton,
        pressed && !loading && styles.primaryButtonPressed,
        loading && styles.buttonDisabled,
      ]}
      onPress={onPress}
      disabled={loading}
      accessibilityRole="button"
      accessibilityState={{ disabled: loading, busy: loading }}
      accessibilityLabel={label}
    >
      {loading ? (
        <ActivityIndicator color="#FFFFFF" />
      ) : (
        <>
          <Ionicons name={icon} size={25} color="#FFFFFF" />

          <Text style={styles.primaryButtonText}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

const baseStyles = StyleSheet.create({
  resetAction: {
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: 48,
  },
  resetActionText: {
    flexShrink: 1,
    textAlign: 'center',
  },
  resetEye: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetHelp: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 8,
  },
  resetTimer: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: colors.paleBlue,
    borderRadius: 10,
    marginBottom: 4,
  },
  resetTimerText: {
    flex: 1,
    marginLeft: 8,
    color: colors.text,
    fontSize: 12,
    lineHeight: 18,
  },
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  keyboardView: {
    flex: 1,
  },
  page: {
    flexGrow: 1,
    alignItems: 'center',
    paddingBottom: 26,
  },
  content: {
    width: '100%',
    maxWidth: 440,
    paddingHorizontal: 18,
  },
  header: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 7,
  },
  brandName: {
    color: colors.text,
    fontSize: 17,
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
    backgroundColor: colors.surface,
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
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroImage: {
    width: '100%',
    height: 190,
    marginTop: -2,
    marginBottom: -21,
  },
  loginCard: {
    width: '100%',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#E8E2D8',
    borderRadius: 14,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 21,
    shadowColor: '#17324D',
    shadowOffset: {
      width: 0,
      height: 7,
    },
    shadowOpacity: 0.12,
    shadowRadius: 15,
    elevation: 5,
  },
  title: {
    color: colors.text,
    fontSize: 27,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: -0.4,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 15,
  },
  label: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 10,
    marginBottom: 6,
  },
  inputShell: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 9,
    paddingHorizontal: 12,
  },
  input: {
    flex: 1,
    minWidth: 0,
    color: colors.text,
    fontSize: 13,
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  otpInput: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 8,
    textAlign: 'center',
  },
  forgotButton: {
    alignSelf: 'flex-end',
    minHeight: 34,
    justifyContent: 'center',
  },
  forgotText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '600',
  },
  primaryButton: {
    minHeight: 53,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 10,
    marginTop: 5,
  },
  primaryButtonPressed: {
    backgroundColor: colors.primaryDark,
  },
  buttonDisabled: {
    opacity: 0.72,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    marginLeft: 8,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 16,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  dividerText: {
    color: colors.muted,
    fontSize: 10,
    paddingHorizontal: 10,
  },
  createButton: {
    minHeight: 49,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: 10,
  },
  createButtonPressed: {
    backgroundColor: colors.paleBlue,
  },
  createButtonText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '800',
    marginLeft: 8,
  },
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
  errorMessage: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.paleRed,
    borderWidth: 1,
    borderColor: '#FFD1CC',
    borderRadius: 9,
    padding: 10,
    marginBottom: 6,
  },
  errorText: {
    flex: 1,
    color: colors.red,
    fontSize: 11,
    lineHeight: 17,
    fontWeight: '600',
    marginLeft: 7,
  },
  otpIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paleBlue,
    marginBottom: 2,
  },
  backToLoginButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 9,
  },
  backToLoginText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 6,
  },
  securityNote: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.paleBlue,
    borderWidth: 1,
    borderColor: '#CFE0FA',
    borderRadius: 11,
    paddingHorizontal: 12,
    marginHorizontal: 12,
    marginTop: 13,
  },
  securityIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DDEBFF',
    marginRight: 10,
  },
  securityText: {
    flex: 1,
    color: '#38536F',
    fontSize: 11,
    lineHeight: 16,
  },
  footer: {
    color: '#7B8999',
    fontSize: 9,
    lineHeight: 14,
    textAlign: 'center',
    paddingHorizontal: 40,
    marginTop: 15,
  },
});