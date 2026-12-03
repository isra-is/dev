// App.js - SecureVote application navigation

import { StatusBar } from 'expo-status-bar';

import * as Speech from 'expo-speech';

import { useEffect, useRef, useState } from 'react';
import {
    Modal,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { Ionicons } from
  '@expo/vector-icons';

import { SafeAreaView } from
  'react-native-safe-area-context';

import {
  NavigationContainer,
  DefaultTheme,
} from '@react-navigation/native';

import { createNativeStackNavigator } from
  '@react-navigation/native-stack';

import {
  AccessibilityProvider,
  useAccessibility,
  useAccessibleHomeStyles,
} from './src/accessibility/AccessibilitySettings';  
import LoginScreen from
  './src/screens/LoginScreen';

import RegisterScreen from
  './src/screens/RegisterScreen';

import DashboardScreen from
  './src/screens/DashboardScreen';

import CandidatesScreen from
  './src/screens/CandidatesScreen';

import ReviewVoteScreen from
  './src/screens/ReviewVoteScreen';

import ResultsScreen from
  './src/screens/ResultsScreen';

import FaceEnrollmentScreen from
  './src/screens/FaceEnrollmentScreen';

import AdminLoginScreen from
  './src/screens/AdminLoginScreen';

import AdminDashboardScreen from
  './src/screens/AdminDashboardScreen';

import AdminAuditReportsScreen from
  './src/screens/AdminAuditReportsScreen';

import AdminElectionManagementScreen from
  './src/screens/AdminElectionManagementScreen';

import AdminVoterVerificationScreen from
  './src/screens/AdminVoterVerificationScreen';

import AdminEligibleVotersScreen from
  './src/screens/AdminEligibleVotersScreen';

import AdminBlockchainScreen from
  './src/screens/AdminBlockchainScreen';

import {
  SecureVoteI18nProvider,
  useSecureVoteI18n,
} from './src/i18n/SecureVoteI18n';

import SecureVoteLanguageSelector from
  './src/i18n/SecureVoteLanguageSelector';

import { SecureVotingSessionProvider } from
  './src/security/SecureVotingSession';

const Stack = createNativeStackNavigator();

const colors = {
  background: '#FFFDF8',
  surface: '#FFFFFF',
  primary: '#1769E8',
  primaryDark: '#0F56C6',
  text: '#102A43',
  textMuted: '#62748A',
  border: '#D7DEE8',
  green: '#2EAE66',
  orange: '#F59A3A',
  danger: '#B42318',
};

const navigationTheme = {
  ...DefaultTheme,

  colors: {
    ...DefaultTheme.colors,
    primary: colors.primary,
    background: colors.background,
    card: colors.surface,
    text: colors.text,
    border: colors.border,
    notification: colors.danger,
  },
};

function LandingScreen({ navigation }) {
  const { openAccessibility } = useAccessibility();
  const styles = useAccessibleHomeStyles(baseStyles);
  const [helpOpen, setHelpOpen] = useState(false);
  const [speechError, setSpeechError] = useState('');
  const speechAttempt = useRef(0);

  useEffect(() => {
    return () => {
      speechAttempt.current += 1;
      void Speech.stop().catch(() => {});
    };
  }, []);

  function stopReading() {
    // Invalidate callbacks before stopping the current voice.
    speechAttempt.current += 1;
    setSpeechError('');
    void Speech.stop().catch(() => {});
  }

  function closeHelp() {
    stopReading();
    setHelpOpen(false);
  }

  async function readHelp() {
    const attempt = ++speechAttempt.current;
    setSpeechError('');

    try {
      await Speech.stop();

      // Stop or Close may have been pressed while awaiting.
      if (attempt !== speechAttempt.current) return;

      Speech.speak(
        'Welcome to SecureVote. ' +
        'To register, your identity must first be added by the election administrator. ' +
        'Select New Voter Registration and enter your matching details. ' +
        'To log in, follow the password and one time password instructions. ' +
        'Never share your password or verification code. ' +
        'Your dashboard shows elections for your constituency. ' +
        'Read the candidate information and review your selection before voting. ' +
        'Once recorded, your vote cannot be changed. ' +
        'Use Tab to move forward between controls, and Shift plus Tab to move backward. ' +
        'Use your browser zoom controls to enlarge the page. ' +
        'For assistance, contact your election administrator.',
        {
          language: 'en-IN',
          rate: 0.9,
          onError: () => {
            if (attempt !== speechAttempt.current) return;

            setSpeechError(
              'Read aloud could not continue. Please try again or use the written help.'
            );
          },
        }
      );
    } catch {
      if (attempt !== speechAttempt.current) return;

      setSpeechError(
        'Read aloud could not start. Please use the written help.'
      );
    }
  }

  const { width } = useWindowDimensions();
  const { languageInfo, t } = useSecureVoteI18n();

  const heroHeight = Math.min(
    230,
    Math.max(175, width * 0.55)
  );

  function showAccessibility() {
    openAccessibility();
  }

  function showHelp() {
    setHelpOpen(true);
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.page}
        showsVerticalScrollIndicator={false}
      >
            <Modal
        visible={helpOpen}
        transparent
        animationType="fade"
        onRequestClose={closeHelp}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.45)',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <View
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 16,
              padding: 24,
              width: '100%',
              maxWidth: 560,
              maxHeight: '90%',
              alignSelf: 'center',
            }}
          >
            <Text
              accessibilityRole="header"
              style={{
                fontSize: 24,
                fontWeight: '700',
                color: '#102A43',
                marginBottom: 16,
              }}
            >
              Help & Accessibility
            </Text>

            <ScrollView>
              <Text
                style={{
                  fontSize: 17,
                  lineHeight: 27,
                  color: '#102A43',
                }}
              >
                {'Registration\nYour identity must first be added to the eligible-voter registry by an administrator. Then select New Voter Registration and enter your matching details.\n\nLogin and OTP\nFollow the login and OTP instructions. Never share your password or OTP.\n\nFinding an election\nYour dashboard shows elections available for your constituency. If none appears, contact your election administrator.\n\nVoting\nRead the candidate information, review your selection and complete the required identity check. Once recorded, your vote cannot be changed.\n\nKeyboard and reading assistance\nUse Tab and Shift+Tab to move between controls. Use Enter or Space to activate buttons. Use your browser zoom controls to enlarge the page. Your device screen reader can also provide reading assistance.\n\nNeed assistance?\nContact the administrator organising your election. Never send your password, OTP or selected candidate.\n\nThis help is currently available in English.'}
              </Text>
            </ScrollView>

                        <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                gap: 12,
                marginTop: 16,
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Read help aloud in English"
                onPress={readHelp}
                style={{
                  minHeight: 48,
                  padding: 12,
                  borderWidth: 1,
                  borderColor: '#1769E8',
                  borderRadius: 10,
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: '#1769E8', fontWeight: '700' }}>
                  Read aloud
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Stop reading"
                onPress={stopReading}
                style={{
                  minHeight: 48,
                  padding: 12,
                  borderWidth: 1,
                  borderColor: '#62748A',
                  borderRadius: 10,
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: '#102A43', fontWeight: '700' }}>
                  Stop
                </Text>
              </Pressable>
            </View>

            {!!speechError && (
              <Text
                accessibilityRole="alert"
                style={{ color: '#B42318', marginTop: 12 }}
              >
                {speechError}
              </Text>
            )}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close help"
              onPress={closeHelp}
              style={{
                backgroundColor: '#1769E8',
                padding: 14,
                borderRadius: 10,
                alignItems: 'center',
                marginTop: 20,
              }}
            >
              <Text
                style={{
                  color: '#FFFFFF',
                  fontSize: 17,
                  fontWeight: '700',
                }}
              >
                Close help
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
        <View style={styles.content}>
          <View style={styles.header}>
            <View style={styles.brand}>
              <View style={styles.brandShield}>
                <Ionicons
                  name="shield-checkmark"
                  size={19}
                  color="#FFFFFF"
                />
              </View>

              <Text style={styles.brandName}>
                {t('common.appName')}
              </Text>
            </View>

            <View style={styles.headerActions}>
              <SecureVoteLanguageSelector />

              <Pressable
                style={({ pressed }) => [
                  styles.accessibilityButton,
                  pressed &&
                    styles.headerButtonPressed,
                ]}
                onPress={showAccessibility}
                accessibilityRole="button"
                accessibilityLabel="Accessibility options"
              >
                <Ionicons
                  name="accessibility-outline"
                  size={21}
                  color={colors.text}
                />
              </Pressable>
            </View>
          </View>

          <Image
            source={require(
              './assets/secure-vote-hero.png'
            )}
            style={[
              styles.heroImage,
              { height: heroHeight },
            ]}
            resizeMode="contain"
            accessibilityLabel={t('landing.heroAccessibility')}
          />

          <Text
            style={[
              styles.title,
              { writingDirection: languageInfo.direction },
            ]}
          >
            {t('landing.title')}
          </Text>

          <Text
            style={[
              styles.subtitle,
              { writingDirection: languageInfo.direction },
            ]}
          >
            {t('landing.subtitle')}
          </Text>

          <Pressable
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.primaryButtonPressed,
            ]}
            onPress={() =>
              navigation.navigate('Login')
            }
            accessibilityRole="button"
            accessibilityLabel={t('landing.voterLogin')}
          >
            <Ionicons
              name="person-circle-outline"
              size={28}
              color="#FFFFFF"
            />

            <Text
              style={[
                styles.primaryButtonText,
                { writingDirection: languageInfo.direction },
              ]}
            >
              {t('landing.voterLogin')}
            </Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed &&
                styles.secondaryButtonPressed,
            ]}
            onPress={() =>
              navigation.navigate('Register')
            }
            accessibilityRole="button"
            accessibilityLabel={t('landing.newRegistration')}
          >
            <Ionicons
              name="person-add-outline"
              size={23}
              color={colors.primary}
            />

            <Text
              style={[
                styles.secondaryButtonText,
                { writingDirection: languageInfo.direction },
              ]}
            >
              {t('landing.newRegistration')}
            </Text>
          </Pressable>

          <View style={styles.assuranceList}>
            <AssuranceCard
              icon="people-outline"
              iconColor={colors.green}
              iconBackground="#E8F8EF"
              dotColor={colors.green}
              title={t('landing.assuranceOne')}
            />

            <AssuranceCard
              icon="lock-closed-outline"
              iconColor={colors.primary}
              iconBackground="#EAF2FF"
              dotColor={colors.primary}
              title={t('landing.assurancePrivacy')}
            />

            <AssuranceCard
              icon="shield-checkmark-outline"
              iconColor={colors.orange}
              iconBackground="#FFF0DF"
              dotColor={colors.orange}
              title={t('landing.assuranceIntegrity')}
              isLast
            />
          </View>

          <Pressable
            onPress={showHelp}
            accessibilityRole="button"
            accessibilityLabel={t('common.helpAccessibility')}
          >
            <View style={styles.helpRow}>
              <Ionicons
                name="help-circle-outline"
                size={17}
                color={colors.primary}
              />

              <Text
                style={[
                  styles.helpText,
                  { writingDirection: languageInfo.direction },
                ]}
              >
                {t('common.helpAccessibility')}
              </Text>
            </View>
          </Pressable>

          <Text
            style={[
              styles.footer,
              { writingDirection: languageInfo.direction },
            ]}
          >
            {t('landing.footer')}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function AssuranceCard({
  icon,
  iconColor,
  iconBackground,
  dotColor,
  title,
  isLast = false,
}) {
  const styles = useAccessibleHomeStyles(baseStyles);

  return (
    <View
      style={[
        styles.assuranceCard,
        !isLast && styles.assuranceCardSpacing,
      ]}
    >
      <View
        style={[
          styles.assuranceIcon,
          { backgroundColor: iconBackground },
        ]}
      >
        <Ionicons
          name={icon}
          size={22}
          color={iconColor}
        />
      </View>

      <Text style={styles.assuranceText}>
        {title}
      </Text>

      <View
        style={[
          styles.assuranceDot,
          { backgroundColor: dotColor },
        ]}
      />
    </View>
  );
}

export default function App() {
  return (
      <SecureVoteI18nProvider>
      <AccessibilityProvider>
      <SecureVotingSessionProvider>
      <NavigationContainer theme={navigationTheme}>
      <StatusBar
        style="dark"
        backgroundColor={colors.background}
      />

      <Stack.Navigator
        initialRouteName="Landing"
        screenOptions={{
          headerStyle: {
            backgroundColor: colors.surface,
          },

          headerTintColor: colors.text,

          headerTitleStyle: {
            color: colors.text,
            fontWeight: '700',
          },

          headerShadowVisible: false,

          contentStyle: {
            backgroundColor: colors.background,
          },
        }}
      >
        <Stack.Screen
          name="Landing"
          component={LandingScreen}
          options={{
            headerShown: false,
          }}
        />

        <Stack.Screen
          name="Login"
          component={LoginScreen}
          options={{
            headerShown: false,
          }}
        />

        <Stack.Screen
          name="Register"
          component={RegisterScreen}
          options={{
            headerShown: false,
          }}
        />

        <Stack.Screen
          name="Dashboard"
          component={DashboardScreen}
          options={{
            headerShown: false,
            gestureEnabled: false,
          }}
        />

        <Stack.Screen
          name="Candidates"
          component={CandidatesScreen}
          options={{
            headerShown: false,
            gestureEnabled: false,
          }}
        />

        <Stack.Screen
          name="ReviewVote"
          component={ReviewVoteScreen}
          options={{
            headerShown: false,
            gestureEnabled: false,
          }}
        />

        <Stack.Screen
          name="Results"
          component={ResultsScreen}
          options={{
            headerShown: false,
          }}
        />

        <Stack.Screen
          name="FaceEnrollment"
          component={FaceEnrollmentScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="AdminLogin"
          component={AdminLoginScreen}
          options={{
            headerShown: false,
          }}
        />

        <Stack.Screen
          name="AdminDashboard"
          component={AdminDashboardScreen}
          options={{
            headerShown: false,
            gestureEnabled: false,
          }}
        />

        <Stack.Screen
          name="AdminAuditReports"
          component={AdminAuditReportsScreen}
          options={{
            headerShown: false,
          }}
        />

        <Stack.Screen
          name="AdminElectionManagement"
          component={AdminElectionManagementScreen}
          options={{
            headerShown: false,
          }}
        />

        <Stack.Screen
          name="AdminVoterVerification"
          component={AdminVoterVerificationScreen}
          options={{
            headerShown: false,
          }}
        />

        <Stack.Screen
          name="AdminEligibleVoters"
          component={AdminEligibleVotersScreen}
          options={{
            headerShown: false,
          }}
        />

        <Stack.Screen
          name="AdminBlockchain"
          component={AdminBlockchainScreen}
          options={{
            headerShown: false,
          }}
        />
      </Stack.Navigator>
      </NavigationContainer>
      </SecureVotingSessionProvider>
      </AccessibilityProvider>
    </SecureVoteI18nProvider>
  );
}

const baseStyles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },

  page: {
    flexGrow: 1,
    alignItems: 'center',
    paddingBottom: 28,
  },

  content: {
    width: '100%',
    maxWidth: 520,
    paddingHorizontal: 18,
  },

  header: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  brand: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  brandShield: {
    width: 29,
    height: 34,
    borderRadius: 9,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 9,
  },

  brandName: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
  },

  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  languageButton: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    marginRight: 8,
  },

  languageText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '500',
    marginHorizontal: 6,
  },

  accessibilityButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },

  headerButtonPressed: {
    backgroundColor: '#F0F5FA',
  },

  heroImage: {
    width: '100%',
    marginTop: 2,
    marginBottom: 2,
  },

  title: {
    color: colors.text,
    fontSize: 29,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 2,
    marginBottom: 8,
  },

  subtitle: {
    color: colors.textMuted,
    fontSize: 15,
    lineHeight: 23,
    textAlign: 'center',
    paddingHorizontal: 14,
    marginBottom: 22,
  },

  primaryButton: {
    minHeight: 58,
    backgroundColor: colors.primary,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },

  primaryButtonPressed: {
    backgroundColor: colors.primaryDark,
  },

  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    marginLeft: 10,
  },

  secondaryButton: {
    minHeight: 56,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },

  secondaryButtonPressed: {
    backgroundColor: '#EFF5FF',
  },

  secondaryButtonText: {
    color: colors.primary,
    fontSize: 15,
    fontWeight: '700',
    marginLeft: 10,
  },

  assuranceList: {
    marginBottom: 18,
  },

  assuranceCard: {
    minHeight: 58,
    backgroundColor: colors.surface,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#E2E7EE',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
  },

  assuranceCardSpacing: {
    marginBottom: 9,
  },

  assuranceIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },

  assuranceText: {
    flex: 1,
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },

  assuranceDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginLeft: 8,
  },

  helpRow: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },

  helpText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
    textDecorationLine: 'underline',
    marginLeft: 5,
  },

  footer: {
    color: '#78899B',
    fontSize: 10,
    lineHeight: 16,
    textAlign: 'center',
    paddingHorizontal: 40,
    marginTop: 2,
  },
});
