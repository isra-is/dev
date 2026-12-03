// LoginScreen.js - SecureVote password and OTP login flow

import React, { useState } from 'react';

import {
  ActivityIndicator,
  Alert,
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

import AsyncStorage from
  '@react-native-async-storage/async-storage';

import { Ionicons } from
  '@expo/vector-icons';

import { SafeAreaView } from 'react-native-safe-area-context';

const API =
  Platform.OS === 'web'
    ? 'http://localhost:4000'
    : 'http://10.145.149.87:4000';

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

  let phone = trimmed.replace(
    /[\s().-]/g,
    ''
  );

  if (/^[6-9]\d{9}$/.test(phone)) {
    phone = `+91${phone}`;
  } else if (
    /^91[6-9]\d{9}$/.test(phone)
  ) {
    phone = `+${phone}`;
  }

  return phone;
}

function isValidIdentifier(value) {
  if (value.includes('@')) {
    return /^\S+@\S+\.\S+$/.test(
      value
    );
  }

  return /^\+[1-9]\d{7,14}$/.test(
    value
  );
}

async function readResponse(
  response
) {
  const responseText =
    await response.text();

  try {
    return responseText
      ? JSON.parse(responseText)
      : {};
  } catch {
    return {};
  }
}

export default function LoginScreen({
  navigation,
}) {
  const [
    identifier,
    setIdentifier,
  ] = useState('');

  const [
    password,
    setPassword,
  ] = useState('');

  const [
    showPassword,
    setShowPassword,
  ] = useState(false);

  const [otp, setOtp] =
    useState('');

  const [
    challengeId,
    setChallengeId,
  ] = useState('');

  const [
    maskedPhone,
    setMaskedPhone,
  ] = useState('');

  const [
    loginStep,
    setLoginStep,
  ] = useState('credentials');

  const [
    submitting,
    setSubmitting,
  ] = useState(false);

  const [error, setError] =
    useState('');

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
        'larger-text support are ' +
        'enabled for this login.'
    );
  }

  function showPasswordRecovery() {
    Alert.alert(
      'Forgot password?',
      'Secure password recovery will ' +
        'be connected after the login ' +
        'and registration flow is verified.'
    );
  }

  function returnToCredentials() {
    setLoginStep('credentials');
    setChallengeId('');
    setMaskedPhone('');
    setOtp('');
    setError('');
  }

  async function submitLogin() {
    if (submitting) {
      return;
    }

    setError('');

    if (
      loginStep === 'credentials'
    ) {
      const normalizedIdentifier =
        normalizeIdentifier(
          identifier
        );

      if (
        !normalizedIdentifier ||
        !password
      ) {
        setError(
          'Enter your email or mobile ' +
            'number and password.'
        );

        return;
      }

      if (
        !isValidIdentifier(
          normalizedIdentifier
        )
      ) {
        setError(
          'Enter a valid email address ' +
            'or mobile number with ' +
            'country code.'
        );

        return;
      }

      setSubmitting(true);

      try {
        const response = await fetch(
          `${API}/api/login`,
          {
            method: 'POST',

            headers: {
              'Content-Type':
                'application/json',
            },

            body: JSON.stringify({
              identifier:
                normalizedIdentifier,

              password,
            }),
          }
        );

        const body =
          await readResponse(response);

        if (
          response.status === 202 &&
          body.requires_otp === true &&
          body.challenge_id
        ) {
          setChallengeId(
            body.challenge_id
          );

          setMaskedPhone(
            body.masked_phone ||
              'your registered phone'
          );

          setPassword('');
          setOtp('');
          setLoginStep('otp');

          return;
        }

        setError(
          body.error ||
            'Login failed.'
        );
      } catch {
        setError(
          'Unable to connect to ' +
            'SecureVote. Check that the ' +
            'backend is running.'
        );
      } finally {
        setSubmitting(false);
      }

      return;
    }

    if (
      !/^\d{6}$/.test(otp.trim())
    ) {
      setError(
        'Enter the 6-digit ' +
          'verification code.'
      );

      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch(
        `${API}/api/login/verify-otp`,
        {
          method: 'POST',

          headers: {
            'Content-Type':
              'application/json',
          },

          body: JSON.stringify({
            challenge_id:
              challengeId,

            otp: otp.trim(),
          }),
        }
      );

      const body =
        await readResponse(response);

      if (
        response.status === 200 &&
        body.token
      ) {
        await AsyncStorage.setItem(
          'token',
          body.token
        );

        await AsyncStorage.setItem(
          'voter',
          JSON.stringify(body.voter)
        );

        let faceSecurityRequired =
          false;

        try {
          const faceStatusResponse =
            await fetch(
              `${API}/api/me/face-enrollment`,
              {
                headers: {
                  Authorization:
                    `Bearer ${body.token}`,
                },
              }
            );

          const faceStatus =
            await readResponse(
              faceStatusResponse
            );

          faceSecurityRequired =
            faceStatusResponse.ok &&
            faceStatus?.enrolled === true;
        } catch {
          // Face security is advisory only.
          // A status lookup failure must not override
          // the already successful password + OTP login.
          faceSecurityRequired = false;
        }

        navigation.reset({
          index: 0,
          routes: [
            faceSecurityRequired
              ? {
                  name: 'FaceEnrollment',
                  params: {
                    postOtpVerification:
                      true,
                  },
                }
              : {
                  name: 'Dashboard',
                },
          ],
        });

        return;
      }

      setError(
        body.error ||
          'OTP verification failed.'
      );
    } catch {
      setError(
        'Unable to connect to ' +
          'SecureVote. Check that the ' +
          'backend is running.'
      );
    } finally {
      setSubmitting(false);
    }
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
          contentContainerStyle={
            styles.page
          }
          keyboardShouldPersistTaps={
            'handled'
          }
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

            <Image
              source={require(
                '../../assets/secure-vote-hero.png'
              )}
              style={styles.heroImage}
              resizeMode="contain"
              accessibilityLabel={
                'Secure ballot box ' +
                'with a verified ballot'
              }
            />

            <View
              style={styles.loginCard}
            >
              <Text
                style={styles.title}
              >
                {loginStep ===
                'credentials'
                  ? 'Welcome back'
                  : 'Verify itâ€™s you'}
              </Text>

              <Text
                style={styles.subtitle}
              >
                {loginStep ===
                'credentials'
                  ? (
                      'Sign in to access ' +
                      'your voter dashboard.'
                    )
                  : (
                      'Enter the 6-digit ' +
                      `code sent to ` +
                      `${maskedPhone}.`
                    )}
              </Text>

              {error ? (
                <View
                  style={
                    styles.errorMessage
                  }
                  accessibilityRole={
                    'alert'
                  }
                >
                  <Ionicons
                    name={
                      'alert-circle-outline'
                    }
                    size={19}
                    color={colors.red}
                  />

                  <Text
                    style={
                      styles.errorText
                    }
                  >
                    {error}
                  </Text>
                </View>
              ) : null}

              {loginStep ===
              'credentials' ? (
                <>
                  <Text
                    style={styles.label}
                  >
                    Email or mobile number
                  </Text>

                  <InputShell
                    icon="person-outline"
                  >
                    <TextInput
                      style={styles.input}
                      value={identifier}
                      onChangeText={
                        setIdentifier
                      }
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete="username"
                      textContentType={
                        'username'
                      }
                      placeholder={
                        'you@example.com or ' +
                        '+91 98765 43210'
                      }
                      placeholderTextColor={
                        '#91A0B3'
                      }
                      accessibilityLabel={
                        'Email or mobile number'
                      }
                    />
                  </InputShell>

                  <Text
                    style={styles.label}
                  >
                    Password
                  </Text>

                  <InputShell
                    icon={
                      'lock-closed-outline'
                    }
                  >
                    <TextInput
                      style={styles.input}
                      value={password}
                      onChangeText={
                        setPassword
                      }
                      secureTextEntry={
                        !showPassword
                      }
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete={
                        'current-password'
                      }
                      textContentType={
                        'password'
                      }
                      placeholder={
                        'Enter your password'
                      }
                      placeholderTextColor={
                        '#91A0B3'
                      }
                      accessibilityLabel={
                        'Password'
                      }
                      onSubmitEditing={
                        submitLogin
                      }
                    />

                    <Pressable
                      onPress={() =>
                        setShowPassword(
                          (value) =>
                            !value
                        )
                      }
                      hitSlop={10}
                      accessibilityRole={
                        'button'
                      }
                      accessibilityLabel={
                        showPassword
                          ? 'Hide password'
                          : 'Show password'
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
                    style={
                      styles.forgotButton
                    }
                    onPress={
                      showPasswordRecovery
                    }
                    accessibilityRole={
                      'button'
                    }
                  >
                    <Text
                      style={
                        styles.forgotText
                      }
                    >
                      Forgot password?
                    </Text>
                  </Pressable>

                  <PrimaryButton
                    label="Voter Login"
                    icon={
                      'person-circle-outline'
                    }
                    loading={submitting}
                    onPress={submitLogin}
                  />

                  <View
                    style={
                      styles.dividerRow
                    }
                  >
                    <View
                      style={
                        styles.dividerLine
                      }
                    />

                    <Text
                      style={
                        styles.dividerText
                      }
                    >
                      New to SecureVote?
                    </Text>

                    <View
                      style={
                        styles.dividerLine
                      }
                    />
                  </View>

                  <Pressable
                    style={({ pressed }) => [
                      styles.createButton,

                      pressed &&
                        styles.createButtonPressed,
                    ]}
                    onPress={() =>
                      navigation.navigate(
                        'Register'
                      )
                    }
                    accessibilityRole={
                      'button'
                    }
                  >
                    <Ionicons
                      name={
                        'person-add-outline'
                      }
                      size={21}
                      color={colors.primary}
                    />

                    <Text
                      style={
                        styles.createButtonText
                      }
                    >
                      Create Voter Account
                    </Text>
                  </Pressable>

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
                </>
              ) : (
                <>
                  <View
                    style={styles.otpIcon}
                  >
                    <Ionicons
                      name={
                        'shield-checkmark-outline'
                      }
                      size={29}
                      color={colors.primary}
                    />
                  </View>

                  <Text
                    style={styles.label}
                  >
                    Six-digit verification
                    code
                  </Text>

                  <InputShell
                    icon="keypad-outline"
                  >
                    <TextInput
                      style={[
                        styles.input,
                        styles.otpInput,
                      ]}
                      value={otp}
                      onChangeText={(
                        value
                      ) =>
                        setOtp(
                          value
                            .replace(
                              /\D/g,
                              ''
                            )
                            .slice(0, 6)
                        )
                      }
                      keyboardType={
                        'number-pad'
                      }
                      autoComplete="sms-otp"
                      textContentType={
                        'oneTimeCode'
                      }
                      maxLength={6}
                      placeholder="000000"
                      placeholderTextColor={
                        '#AAB6C5'
                      }
                      accessibilityLabel={
                        'Six-digit ' +
                        'verification code'
                      }
                      onSubmitEditing={
                        submitLogin
                      }
                    />
                  </InputShell>

                  <PrimaryButton
                    label={
                      'Verify and Continue'
                    }
                    icon="arrow-forward"
                    loading={submitting}
                    onPress={submitLogin}
                  />

                  <Pressable
                    style={
                      styles.backToLoginButton
                    }
                    onPress={
                      returnToCredentials
                    }
                    disabled={submitting}
                    accessibilityRole={
                      'button'
                    }
                  >
                    <Ionicons
                      name="arrow-back"
                      size={17}
                      color={colors.primary}
                    />

                    <Text
                      style={
                        styles.backToLoginText
                      }
                    >
                      Use a different email or
                      mobile number
                    </Text>
                  </Pressable>
                </>
              )}
            </View>

            <View
              style={styles.securityNote}
            >
              <View
                style={
                  styles.securityIcon
                }
              >
                <Ionicons
                  name="lock-closed"
                  size={22}
                  color={colors.primary}
                />
              </View>

              <Text
                style={styles.securityText}
              >
                Never share your password or
                verification code.
              </Text>
            </View>

            <Text style={styles.footer}>
              Academic prototype â€” not
              affiliated with the Election
              Commission of India.
            </Text>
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
            name={
              'accessibility-outline'
            }
            size={20}
            color={colors.text}
          />
        </Pressable>
      </View>
    </View>
  );
}

function InputShell({
  icon,
  children,
}) {
  return (
    <View
      style={styles.inputShell}
    >
      <Ionicons
        name={icon}
        size={18}
        color={colors.muted}
      />

      {children}
    </View>
  );
}

function PrimaryButton({
  label,
  icon,
  loading,
  onPress,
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
          <Ionicons
            name={icon}
            size={25}
            color="#FFFFFF"
          />

          <Text
            style={
              styles.primaryButtonText
            }
          >
            {label}
          </Text>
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

  heroImage: {
    width: '100%',
    height: 190,
    marginTop: -2,
    marginBottom: -21,
  },

  loginCard: {
    width: '100%',
    backgroundColor:
      colors.surface,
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
    backgroundColor:
      colors.surface,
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
    backgroundColor:
      colors.primary,
    borderRadius: 10,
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
    backgroundColor:
      colors.border,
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
    backgroundColor:
      colors.surface,
    borderWidth: 1.5,
    borderColor:
      colors.primary,
    borderRadius: 10,
  },

  createButtonPressed: {
    backgroundColor:
      colors.paleBlue,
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
    backgroundColor:
      colors.paleRed,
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
    backgroundColor:
      colors.paleBlue,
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
    backgroundColor:
      colors.paleBlue,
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

