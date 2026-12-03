// AdminLoginScreen.js - SecureVote administrator authentication

import React, { useState } from 'react';

import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
  background: '#F4F8FF',
  surface: '#FFFFFF',
  navy: '#102A43',
  primary: '#1769E8',
  primaryDark: '#0F56C6',
  textMuted: '#62748A',
  border: '#D7E2F0',
  paleBlue: '#EAF2FF',
  saffron: '#F28C28',
  paleSaffron: '#FFF1DF',
  paleRed: '#FFF0EE',
  danger: '#B42318',
  green: '#228B55',
};

export default function AdminLoginScreen({ navigation }) {
  const { width } = useWindowDimensions();
  const wide = width >= 860;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function submitLogin() {
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !password) {
      setError('Enter your administrator email and password.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await fetch(`${API}/api/admin/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: cleanEmail,
          password,
        }),
      });

      const body = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          body.error || 'Administrator login failed.'
        );
      }

      if (!body.token || !body.administrator) {
        throw new Error('The server returned an incomplete admin session.');
      }

      await AsyncStorage.multiSet([
        ['adminToken', body.token],
        ['adminProfile', JSON.stringify(body.administrator)],
      ]);

      navigation.reset({
        index: 0,
        routes: [{ name: 'AdminDashboard' }],
      });
    } catch (err) {
      setError(
        err.message === 'Network request failed'
          ? 'Cannot reach the SecureVote server. Confirm that the backend is running.'
          : err.message
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.shell, wide && styles.shellWide]}>
            {wide && (
              <View style={styles.informationPanel}>
                <View style={styles.tricolorRibbon}>
                  <View style={styles.saffronBand} />
                  <View style={styles.whiteBand} />
                  <View style={styles.greenBand} />
                </View>

                <View style={styles.brandRow}>
                  <View style={styles.brandIcon}>
                    <Ionicons
                      name="shield-checkmark"
                      size={27}
                      color={colors.primary}
                    />
                  </View>
                  <Text style={styles.brandText}>SecureVote</Text>
                </View>

                <View style={styles.panelCopy}>
                  <View style={styles.panelBadge}>
                    <Ionicons
                      name="lock-closed"
                      size={14}
                      color="#B84D09"
                    />
                    <Text style={styles.panelBadgeText}>
                      RESTRICTED ACCESS
                    </Text>
                  </View>

                  <Text style={styles.panelTitle}>
                    Election control, secured from the first step.
                  </Text>

                  <Text style={styles.panelDescription}>
                    Authorized election officers can monitor elections,
                    candidates and ballot activity from one protected console.
                  </Text>

                  <View style={styles.featureList}>
                    <Feature
                      text="Role-protected administration"
                      color={colors.saffron}
                    />
                    <Feature
                      text="Verified election information"
                      color={colors.primary}
                    />
                    <Feature
                      text="Clear operational visibility"
                      color={colors.green}
                    />
                  </View>
                </View>

                <Text style={styles.panelFooter}>
                  SecureVote Election Management System
                </Text>
              </View>
            )}

            <View style={styles.formPanel}>
              <View style={styles.formCard}>
                {!wide && (
                  <View style={styles.mobileBrandRow}>
                    <View style={styles.mobileBrandIcon}>
                      <Ionicons
                        name="shield-checkmark"
                        size={24}
                        color={colors.primary}
                      />
                    </View>
                    <Text style={styles.mobileBrandText}>SecureVote</Text>
                  </View>
                )}

                <View style={styles.consoleBadge}>
                  <Ionicons
                    name="business-outline"
                    size={15}
                    color={colors.primary}
                  />
                  <Text style={styles.consoleBadgeText}>
                    ELECTION MANAGEMENT CONSOLE
                  </Text>
                </View>

                <Text style={styles.title}>Administrator sign in</Text>
                <Text style={styles.subtitle}>
                  Use your authorized administrator account to continue.
                </Text>

                {error ? (
                  <View style={styles.errorBox}>
                    <Ionicons
                      name="alert-circle-outline"
                      size={19}
                      color={colors.danger}
                    />
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                ) : null}

                <Text style={styles.label}>Administrator email</Text>
                <View style={styles.inputWrap}>
                  <Ionicons
                    name="mail-outline"
                    size={20}
                    color={colors.textMuted}
                  />
                  <TextInput
                    style={styles.input}
                    value={email}
                    onChangeText={setEmail}
                    placeholder="admin@securevote.local"
                    placeholderTextColor="#8A9AAF"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!loading}
                    returnKeyType="next"
                    accessibilityLabel="Administrator email"
                  />
                </View>

                <Text style={styles.label}>Password</Text>
                <View style={styles.inputWrap}>
                  <Ionicons
                    name="key-outline"
                    size={20}
                    color={colors.textMuted}
                  />
                  <TextInput
                    style={styles.input}
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Enter your password"
                    placeholderTextColor="#8A9AAF"
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    editable={!loading}
                    returnKeyType="done"
                    onSubmitEditing={submitLogin}
                    accessibilityLabel="Administrator password"
                  />
                  <Pressable
                    onPress={() => setShowPassword((value) => !value)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={
                      showPassword ? 'Hide password' : 'Show password'
                    }
                  >
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={21}
                      color={colors.textMuted}
                    />
                  </Pressable>
                </View>

                <Pressable
                  style={({ pressed }) => [
                    styles.signInButton,
                    pressed && styles.signInButtonPressed,
                    loading && styles.buttonDisabled,
                  ]}
                  onPress={submitLogin}
                  disabled={loading}
                  accessibilityRole="button"
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <>
                      <Text style={styles.signInText}>
                        Enter Admin Console
                      </Text>
                      <Ionicons
                        name="arrow-forward"
                        size={19}
                        color="#FFFFFF"
                      />
                    </>
                  )}
                </Pressable>

                <View style={styles.securityNote}>
                  <Ionicons
                    name="information-circle-outline"
                    size={19}
                    color={colors.green}
                  />
                  <Text style={styles.securityNoteText}>
                    Access is logged and restricted to authorized election
                    administrators.
                  </Text>
                </View>

                <Pressable
                  style={({ pressed }) => [
                    styles.voterLink,
                    pressed && styles.linkPressed,
                  ]}
                  onPress={() => navigation.navigate('Login')}
                  accessibilityRole="button"
                >
                  <Ionicons
                    name="arrow-back"
                    size={17}
                    color={colors.primary}
                  />
                  <Text style={styles.voterLinkText}>
                    Return to voter login
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Feature({ text, color }) {
  return (
    <View style={styles.featureRow}>
      <View
        style={[
          styles.featureIcon,
          { backgroundColor: color },
        ]}
      >
        <Ionicons name="checkmark" size={15} color="#FFFFFF" />
      </View>
      <Text style={styles.featureText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 18,
  },
  shell: {
    width: '100%',
    maxWidth: 1080,
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    shadowColor: '#102A43',
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 5,
  },
  shellWide: {
    minHeight: 650,
    flexDirection: 'row',
  },
  informationPanel: {
    width: '46%',
    padding: 40,
    justifyContent: 'space-between',
    position: 'relative',
    borderRightWidth: 1,
    borderRightColor: '#E7E0D5',
    backgroundColor: '#FFFDF8',
  },
  tricolorRibbon: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 8,
    flexDirection: 'row',
  },
  saffronBand: {
    flex: 1,
    backgroundColor: colors.saffron,
  },
  whiteBand: {
    flex: 1,
    borderBottomWidth: 1,
    borderBottomColor: '#DCE4ED',
    backgroundColor: '#FFFFFF',
  },
  greenBand: {
    flex: 1,
    backgroundColor: colors.green,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#D8E6F8',
    backgroundColor: colors.paleBlue,
  },
  brandText: {
    marginLeft: 12,
    color: colors.navy,
    fontSize: 23,
    fontWeight: '900',
  },
  panelCopy: {
    marginVertical: 40,
  },
  panelBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#F5C995',
    backgroundColor: colors.paleSaffron,
  },
  panelBadgeText: {
    marginLeft: 7,
    color: '#A8430B',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  panelTitle: {
    marginTop: 22,
    color: colors.navy,
    fontSize: 34,
    lineHeight: 42,
    fontWeight: '900',
  },
  panelDescription: {
    marginTop: 17,
    color: '#52677D',
    fontSize: 15,
    lineHeight: 24,
  },
  featureList: {
    marginTop: 28,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  featureIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureText: {
    marginLeft: 11,
    color: colors.navy,
    fontSize: 14,
    fontWeight: '700',
  },
  panelFooter: {
    color: '#557064',
    fontSize: 12,
  },
  formPanel: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
    backgroundColor: colors.surface,
  },
  formCard: {
    width: '100%',
    maxWidth: 440,
  },
  mobileBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 28,
  },
  mobileBrandIcon: {
    width: 43,
    height: 43,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paleBlue,
  },
  mobileBrandText: {
    marginLeft: 10,
    color: colors.navy,
    fontSize: 21,
    fontWeight: '900',
  },
  consoleBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.paleBlue,
  },
  consoleBadgeText: {
    marginLeft: 6,
    color: colors.primaryDark,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.65,
  },
  title: {
    marginTop: 18,
    color: colors.navy,
    fontSize: 29,
    lineHeight: 35,
    fontWeight: '900',
  },
  subtitle: {
    marginTop: 8,
    marginBottom: 25,
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 21,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 17,
    padding: 11,
    borderWidth: 1,
    borderColor: '#FFD1CC',
    borderRadius: 10,
    backgroundColor: colors.paleRed,
  },
  errorText: {
    flex: 1,
    marginLeft: 8,
    color: colors.danger,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '650',
  },
  label: {
    marginBottom: 7,
    color: colors.navy,
    fontSize: 13,
    fontWeight: '800',
  },
  inputWrap: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    backgroundColor: '#FBFDFF',
  },
  input: {
    flex: 1,
    minWidth: 0,
    marginHorizontal: 10,
    paddingVertical: 13,
    color: colors.navy,
    fontSize: 15,
    outlineStyle: 'none',
  },
  signInButton: {
    minHeight: 53,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    borderRadius: 11,
    backgroundColor: colors.primary,
    shadowColor: colors.primary,
    shadowOpacity: 0.24,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  signInButtonPressed: {
    backgroundColor: colors.primaryDark,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  signInText: {
    marginRight: 9,
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  securityNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 18,
    padding: 11,
    borderRadius: 10,
    backgroundColor: '#EFFAF4',
  },
  securityNoteText: {
    flex: 1,
    marginLeft: 8,
    color: '#37644D',
    fontSize: 12,
    lineHeight: 18,
  },
  voterLink: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 22,
    padding: 8,
  },
  voterLinkText: {
    marginLeft: 7,
    color: colors.primary,
    fontSize: 13,
    fontWeight: '800',
  },
  linkPressed: {
    opacity: 0.62,
  },
});
