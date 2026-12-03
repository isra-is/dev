const fs = require('fs');
const path = require('path');

const root = 'C:\\dev\\voting-app';
const appPath = path.join(root, 'App.js');
const dashboardPath = path.join(
  root,
  'src',
  'screens',
  'DashboardScreen.js'
);
const faceScreenPath = path.join(
  root,
  'src',
  'screens',
  'FaceEnrollmentScreen.js'
);

function fail(message) {
  console.error('\nSTEP 3B.1 STOPPED: ' + message);
  process.exit(1);
}

console.log('SecureVote AI Face Step 3B.1');
console.log('Creating camera + liveness foundation...\n');

/* ---------------------------------------------------
   1. CREATE FACE ENROLLMENT SCREEN
--------------------------------------------------- */

const faceScreen = `// FaceEnrollmentScreen.js
// SecureVote Step 3B.1 - camera + guided liveness foundation
//
// SECURITY NOTE:
// This screen does not capture or save raw photographs.
// CameraView is used only for live preview in this step.
// Automatic AI liveness verification will be connected later.

import React, { useEffect, useState } from 'react';

import {
  ActivityIndicator,
  Alert,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import AsyncStorage from
  '@react-native-async-storage/async-storage';

import {
  CameraView,
  useCameraPermissions,
} from 'expo-camera';

import { Ionicons } from '@expo/vector-icons';

const colors = {
  background: '#F5F8FD',
  surface: '#FFFFFF',
  primary: '#1769E8',
  primaryDark: '#0F56C6',
  text: '#102A43',
  muted: '#62748A',
  border: '#D8E2EF',
  paleBlue: '#EEF5FF',
  paleGreen: '#ECFDF3',
  green: '#16834B',
  paleOrange: '#FFF8E8',
  orange: '#B54708',
};

const challenges = [
  {
    icon: 'person-circle-outline',
    title: 'Look straight at the camera',
    detail:
      'Keep your full face inside the guide and look directly at the camera.',
  },
  {
    icon: 'arrow-back-circle-outline',
    title: 'Turn slightly to your left',
    detail:
      'Slowly turn your head a little to the left, then return to the centre.',
  },
  {
    icon: 'arrow-forward-circle-outline',
    title: 'Turn slightly to your right',
    detail:
      'Slowly turn your head a little to the right, then return to the centre.',
  },
];

export default function FaceEnrollmentScreen({
  navigation,
}) {
  const [permission, requestPermission] =
    useCameraPermissions();

  const [challengeIndex, setChallengeIndex] =
    useState(0);

  const [started, setStarted] =
    useState(false);

  const [completed, setCompleted] =
    useState(false);

  const [checkingSession, setCheckingSession] =
    useState(true);

  useEffect(() => {
    let active = true;

    async function confirmSession() {
      const token =
        await AsyncStorage.getItem('token');

      if (!token) {
        navigation.reset({
          index: 0,
          routes: [{ name: 'Login' }],
        });

        return;
      }

      if (active) {
        setCheckingSession(false);
      }
    }

    confirmSession();

    return () => {
      active = false;
    };
  }, [navigation]);

  function handleChallengeComplete() {
    if (
      challengeIndex <
      challenges.length - 1
    ) {
      setChallengeIndex(
        (current) => current + 1
      );

      return;
    }

    setCompleted(true);
  }

  function restartDemo() {
    setChallengeIndex(0);
    setStarted(false);
    setCompleted(false);
  }

  function showPrivacyInfo() {
    Alert.alert(
      'Face privacy',
      [
        'This camera step uses a live preview only.',
        '',
        'Step 3B.1 does not save a photograph.',
        '',
        'The SecureVote backend foundation created earlier is designed to store only an encrypted face template, not a raw face image.',
      ].join('\\n')
    );
  }

  if (checkingSession || !permission) {
    return (
      <SafeAreaView
        style={styles.loadingContainer}
      >
        <ActivityIndicator
          size="large"
          color={colors.primary}
        />

        <Text style={styles.loadingText}>
          Preparing secure camera...
        </Text>
      </SafeAreaView>
    );
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.container}>
        <ScrollView
          contentContainerStyle={
            styles.permissionContent
          }
        >
          <View style={styles.permissionIcon}>
            <Ionicons
              name="camera-outline"
              size={44}
              color={colors.primary}
            />
          </View>

          <Text style={styles.permissionTitle}>
            Camera permission required
          </Text>

          <Text style={styles.permissionText}>
            SecureVote needs access to the front
            camera for the face-enrolment and
            liveness demonstration.
          </Text>

          <View style={styles.privacyBox}>
            <Ionicons
              name="shield-checkmark-outline"
              size={21}
              color={colors.green}
            />

            <Text style={styles.privacyBoxText}>
              Raw face photographs are not stored
              by this Step 3B.1 screen.
            </Text>
          </View>

          {permission.canAskAgain !== false ? (
            <Pressable
              style={({ pressed }) => [
                styles.primaryButton,
                pressed &&
                  styles.primaryButtonPressed,
              ]}
              onPress={requestPermission}
              accessibilityRole="button"
            >
              <Ionicons
                name="camera-outline"
                size={21}
                color="#FFFFFF"
              />

              <Text
                style={styles.primaryButtonText}
              >
                Allow camera
              </Text>
            </Pressable>
          ) : (
            <View style={styles.warningBox}>
              <Text style={styles.warningText}>
                Camera permission was blocked.
                Enable camera access in your device
                or browser settings and try again.
              </Text>
            </View>
          )}

          <Pressable
            style={styles.secondaryButton}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
          >
            <Text
              style={styles.secondaryButtonText}
            >
              Return to dashboard
            </Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const challenge =
    challenges[challengeIndex];

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Pressable
            style={styles.backButton}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Return to dashboard"
          >
            <Ionicons
              name="arrow-back"
              size={24}
              color={colors.text}
            />
          </Pressable>

          <View style={styles.brand}>
            <View style={styles.brandShield}>
              <Ionicons
                name="shield-checkmark"
                size={18}
                color="#FFFFFF"
              />
            </View>

            <Text style={styles.brandName}>
              SecureVote
            </Text>
          </View>

          <Pressable
            style={styles.infoButton}
            onPress={showPrivacyInfo}
            accessibilityRole="button"
            accessibilityLabel="Face privacy information"
          >
            <Ionicons
              name="information-circle-outline"
              size={24}
              color={colors.primary}
            />
          </Pressable>
        </View>

        <View style={styles.headingRow}>
          <View>
            <Text style={styles.microHeading}>
              IDENTITY SECURITY
            </Text>

            <Text style={styles.title}>
              Face enrolment
            </Text>

            <Text style={styles.subtitle}>
              Complete the guided camera check.
              Your vote choice is never accessed by
              this process.
            </Text>
          </View>
        </View>

        <View style={styles.securityBanner}>
          <Ionicons
            name="lock-closed-outline"
            size={21}
            color={colors.green}
          />

          <View style={styles.securityBannerCopy}>
            <Text
              style={styles.securityBannerTitle}
            >
              Privacy protected
            </Text>

            <Text
              style={styles.securityBannerText}
            >
              Live preview only in Step 3B.1. No
              photograph is saved by this screen.
            </Text>
          </View>
        </View>

        <View style={styles.cameraCard}>
          <View style={styles.cameraWrap}>
            <CameraView
              style={styles.camera}
              facing="front"
            />

            <View
              pointerEvents="none"
              style={styles.cameraOverlay}
            >
              <View style={styles.faceGuide}>
                <View
                  style={[
                    styles.corner,
                    styles.cornerTopLeft,
                  ]}
                />

                <View
                  style={[
                    styles.corner,
                    styles.cornerTopRight,
                  ]}
                />

                <View
                  style={[
                    styles.corner,
                    styles.cornerBottomLeft,
                  ]}
                />

                <View
                  style={[
                    styles.corner,
                    styles.cornerBottomRight,
                  ]}
                />
              </View>

              <View style={styles.liveChip}>
                <View style={styles.liveDot} />

                <Text style={styles.liveChipText}>
                  LIVE CAMERA
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.cameraHelp}>
            <Ionicons
              name="sunny-outline"
              size={18}
              color={colors.primary}
            />

            <Text style={styles.cameraHelpText}>
              Use good lighting and keep only one
              face visible inside the guide.
            </Text>
          </View>
        </View>

        {completed ? (
          <View style={styles.completedCard}>
            <View style={styles.completedIcon}>
              <Ionicons
                name="checkmark-circle"
                size={43}
                color={colors.green}
              />
            </View>

            <Text style={styles.completedTitle}>
              Camera challenge completed
            </Text>

            <Text style={styles.completedText}>
              The guided camera foundation is
              working. Automatic AI liveness
              analysis and encrypted face-template
              submission are not enabled in this
              step yet.
            </Text>

            <Pressable
              style={({ pressed }) => [
                styles.primaryButton,
                pressed &&
                  styles.primaryButtonPressed,
              ]}
              onPress={() => navigation.goBack()}
              accessibilityRole="button"
            >
              <Ionicons
                name="home-outline"
                size={20}
                color="#FFFFFF"
              />

              <Text
                style={styles.primaryButtonText}
              >
                Return to dashboard
              </Text>
            </Pressable>

            <Pressable
              style={styles.linkButton}
              onPress={restartDemo}
              accessibilityRole="button"
            >
              <Text style={styles.linkButtonText}>
                Run camera challenge again
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.challengeCard}>
            <View style={styles.progressRow}>
              {challenges.map(
                (_, index) => (
                  <View
                    key={index}
                    style={[
                      styles.progressSegment,
                      index <= challengeIndex &&
                        styles.progressSegmentActive,
                    ]}
                  />
                )
              )}
            </View>

            <Text style={styles.stepLabel}>
              STEP {challengeIndex + 1} OF{' '}
              {challenges.length}
            </Text>

            <View
              style={styles.challengeIcon}
            >
              <Ionicons
                name={challenge.icon}
                size={32}
                color={colors.primary}
              />
            </View>

            <Text style={styles.challengeTitle}>
              {challenge.title}
            </Text>

            <Text style={styles.challengeDetail}>
              {challenge.detail}
            </Text>

            <View style={styles.demoNotice}>
              <Ionicons
                name="flask-outline"
                size={17}
                color={colors.orange}
              />

              <Text style={styles.demoNoticeText}>
                Guided demonstration only. The
                application is not yet using AI to
                automatically judge the movement.
              </Text>
            </View>

            {!started ? (
              <Pressable
                style={({ pressed }) => [
                  styles.primaryButton,
                  pressed &&
                    styles.primaryButtonPressed,
                ]}
                onPress={() => setStarted(true)}
                accessibilityRole="button"
              >
                <Ionicons
                  name="scan-outline"
                  size={21}
                  color="#FFFFFF"
                />

                <Text
                  style={styles.primaryButtonText}
                >
                  Start liveness guidance
                </Text>
              </Pressable>
            ) : (
              <Pressable
                style={({ pressed }) => [
                  styles.primaryButton,
                  pressed &&
                    styles.primaryButtonPressed,
                ]}
                onPress={
                  handleChallengeComplete
                }
                accessibilityRole="button"
              >
                <Ionicons
                  name="checkmark-outline"
                  size={22}
                  color="#FFFFFF"
                />

                <Text
                  style={styles.primaryButtonText}
                >
                  I completed this action
                </Text>
              </Pressable>
            )}
          </View>
        )}

        <View style={styles.footerCard}>
          <Ionicons
            name="shield-outline"
            size={20}
            color={colors.primary}
          />

          <Text style={styles.footerText}>
            Face security is an additional
            prototype layer. Existing verified
            login and OTP controls remain the
            authoritative voter access checks.
          </Text>
        </View>

        <Text style={styles.prototypeNote}>
          Academic prototype - not affiliated with
          the Election Commission of India.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },

  loadingContainer: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },

  loadingText: {
    color: colors.muted,
    fontSize: 14,
    marginTop: 12,
  },

  permissionContent: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
    justifyContent: 'center',
    padding: 24,
  },

  permissionIcon: {
    width: 82,
    height: 82,
    borderRadius: 41,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paleBlue,
    marginBottom: 18,
  },

  permissionTitle: {
    color: colors.text,
    fontSize: 25,
    lineHeight: 31,
    fontWeight: '800',
    textAlign: 'center',
  },

  permissionText: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 18,
  },

  privacyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.paleGreen,
    borderWidth: 1,
    borderColor: '#B9E8CD',
    borderRadius: 11,
    padding: 12,
    marginBottom: 18,
  },

  privacyBoxText: {
    flex: 1,
    color: colors.green,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
    marginLeft: 9,
  },

  warningBox: {
    backgroundColor: colors.paleOrange,
    borderWidth: 1,
    borderColor: '#F3C98B',
    borderRadius: 10,
    padding: 13,
    marginBottom: 12,
  },

  warningText: {
    color: colors.orange,
    fontSize: 12,
    lineHeight: 18,
  },

  content: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 28,
  },

  header: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },

  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
  },

  brand: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  brandShield: {
    width: 33,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },

  brandName: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
  },

  infoButton: {
    width: 40,
    height: 40,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },

  headingRow: {
    marginBottom: 13,
  },

  microHeading: {
    color: '#7A8DA3',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.55,
    marginBottom: 5,
  },

  title: {
    color: colors.text,
    fontSize: 29,
    lineHeight: 35,
    fontWeight: '800',
    letterSpacing: -0.4,
  },

  subtitle: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 5,
  },

  securityBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.paleGreen,
    borderWidth: 1,
    borderColor: '#B9E8CD',
    borderRadius: 11,
    padding: 12,
    marginBottom: 13,
  },

  securityBannerCopy: {
    flex: 1,
    marginLeft: 9,
  },

  securityBannerTitle: {
    color: colors.green,
    fontSize: 12,
    fontWeight: '800',
  },

  securityBannerText: {
    color: '#356B4E',
    fontSize: 10,
    lineHeight: 15,
    marginTop: 2,
  },

  cameraCard: {
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    marginBottom: 13,
  },

  cameraWrap: {
    height: 390,
    position: 'relative',
    backgroundColor: '#09111C',
  },

  camera: {
    flex: 1,
  },

  cameraOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },

  faceGuide: {
    width: 220,
    height: 285,
    borderRadius: 110,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.36)',
    position: 'relative',
  },

  corner: {
    position: 'absolute',
    width: 38,
    height: 38,
    borderColor: '#FFFFFF',
  },

  cornerTopLeft: {
    top: -2,
    left: 12,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: 14,
  },

  cornerTopRight: {
    top: -2,
    right: 12,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: 14,
  },

  cornerBottomLeft: {
    bottom: -2,
    left: 12,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: 14,
  },

  cornerBottomRight: {
    bottom: -2,
    right: 12,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 14,
  },

  liveChip: {
    position: 'absolute',
    top: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(12,25,40,0.78)',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },

  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#55D98C',
    marginRight: 6,
  },

  liveChipText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },

  cameraHelp: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 11,
  },

  cameraHelpText: {
    flex: 1,
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    marginLeft: 8,
  },

  challengeCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    padding: 17,
    marginBottom: 13,
  },

  progressRow: {
    flexDirection: 'row',
    marginBottom: 14,
  },

  progressSegment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#DFE7F1',
    marginHorizontal: 2,
  },

  progressSegmentActive: {
    backgroundColor: colors.primary,
  },

  stepLabel: {
    color: colors.primary,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
    textAlign: 'center',
  },

  challengeIcon: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paleBlue,
    marginTop: 12,
  },

  challengeTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 11,
  },

  challengeDetail: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 5,
  },

  demoNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.paleOrange,
    borderRadius: 9,
    padding: 10,
    marginTop: 13,
    marginBottom: 14,
  },

  demoNoticeText: {
    flex: 1,
    color: colors.orange,
    fontSize: 9,
    lineHeight: 14,
    marginLeft: 7,
  },

  completedCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#B9E8CD',
    borderRadius: 15,
    padding: 20,
    marginBottom: 13,
  },

  completedIcon: {
    alignItems: 'center',
  },

  completedTitle: {
    color: colors.text,
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 9,
  },

  completedText: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 15,
  },

  primaryButton: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 18,
  },

  primaryButtonPressed: {
    backgroundColor: colors.primaryDark,
  },

  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    marginLeft: 8,
  },

  secondaryButton: {
    minHeight: 49,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1.4,
    borderColor: colors.primary,
    borderRadius: 10,
    marginTop: 10,
  },

  secondaryButtonText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '800',
  },

  linkButton: {
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 5,
  },

  linkButtonText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },

  footerCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.paleBlue,
    borderRadius: 11,
    padding: 12,
  },

  footerText: {
    flex: 1,
    color: '#445D77',
    fontSize: 10,
    lineHeight: 15,
    marginLeft: 8,
  },

  prototypeNote: {
    color: '#7A8DA3',
    fontSize: 8,
    textAlign: 'center',
    marginTop: 12,
  },
});
`;

fs.writeFileSync(
  faceScreenPath,
  faceScreen,
  'utf8'
);

console.log(
  'Created: src/screens/FaceEnrollmentScreen.js'
);

/* ---------------------------------------------------
   2. PATCH APP.JS
--------------------------------------------------- */

let app = fs.readFileSync(appPath, 'utf8');

if (
  !app.includes(
    "import FaceEnrollmentScreen from"
  )
) {
  const marker =
`import ResultsScreen from
  './src/screens/ResultsScreen';`;

  if (!app.includes(marker)) {
    fail(
      'Could not locate ResultsScreen import in App.js.'
    );
  }

  app = app.replace(
    marker,
`${marker}

import FaceEnrollmentScreen from
  './src/screens/FaceEnrollmentScreen';`
  );
}

if (
  !app.includes('name="FaceEnrollment"')
) {
  const routeMarker =
`        <Stack.Screen
          name="Results"
          component={ResultsScreen}
          options={{
            headerShown: false,
          }}
        />`;

  if (!app.includes(routeMarker)) {
    fail(
      'Could not locate Results route in App.js.'
    );
  }

  app = app.replace(
    routeMarker,
`${routeMarker}

        <Stack.Screen
          name="FaceEnrollment"
          component={FaceEnrollmentScreen}
          options={{
            headerShown: false,
          }}
        />`
  );
}

fs.writeFileSync(appPath, app, 'utf8');

console.log(
  'Updated: App.js navigation'
);

/* ---------------------------------------------------
   3. PATCH DASHBOARD
--------------------------------------------------- */

let dashboard =
  fs.readFileSync(
    dashboardPath,
    'utf8'
  );

if (
  !dashboard.includes(
    'function FaceSecurityCard('
  )
) {
  const componentMarker =
`function VoterProfileCard({ voter, compact }) {`;

  if (!dashboard.includes(componentMarker)) {
    fail(
      'Could not locate VoterProfileCard in DashboardScreen.js.'
    );
  }

  const faceComponent =
`function FaceSecurityCard({
  navigation,
  verificationStatus,
}) {
  const verified =
    verificationStatus === 'VERIFIED';

  return (
    <>
      <Text style={styles.microHeading}>
        FACE SECURITY
      </Text>

      <View style={styles.faceSecurityCard}>
        <View style={styles.faceSecurityIcon}>
          <Ionicons
            name="scan-outline"
            size={25}
            color={colors.primary}
          />
        </View>

        <View style={styles.faceSecurityCopy}>
          <Text style={styles.faceSecurityTitle}>
            Face enrolment & liveness
          </Text>

          <Text style={styles.faceSecurityText}>
            {verified
              ? 'Open the secure camera check. Raw photographs are not stored by the Step 3B.1 screen.'
              : 'Face enrolment becomes available after administrator verification.'}
          </Text>
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.faceSecurityButton,
            !verified &&
              styles.faceSecurityButtonDisabled,
            pressed &&
              verified &&
              styles.controlPressed,
          ]}
          onPress={() =>
            navigation.navigate(
              'FaceEnrollment'
            )
          }
          disabled={!verified}
          accessibilityRole="button"
          accessibilityState={{
            disabled: !verified,
          }}
          accessibilityLabel={
            verified
              ? 'Open face enrolment'
              : 'Face enrolment requires verified voter status'
          }
        >
          <Ionicons
            name={
              verified
                ? 'chevron-forward'
                : 'lock-closed-outline'
            }
            size={20}
            color={
              verified
                ? colors.primary
                : '#8A9AAF'
            }
          />
        </Pressable>
      </View>
    </>
  );
}

`;

  dashboard = dashboard.replace(
    componentMarker,
    faceComponent + componentMarker
  );
}

if (
  !dashboard.includes(
    '<FaceSecurityCard'
  )
) {
  const renderMarker =
`        <VoterProfileCard
          voter={voter}
          compact={compact}
        />`;

  if (!dashboard.includes(renderMarker)) {
    fail(
      'Could not locate VoterProfileCard rendering block.'
    );
  }

  dashboard = dashboard.replace(
    renderMarker,
`        <FaceSecurityCard
          navigation={navigation}
          verificationStatus={
            voter.verification_status || 'PENDING'
          }
        />

${renderMarker}`
  );
}

if (
  !dashboard.includes(
    'faceSecurityCard:'
  )
) {
  const styleMarker =
`  profileCard: {`;

  if (!dashboard.includes(styleMarker)) {
    fail(
      'Could not locate profileCard styles.'
    );
  }

  const faceStyles =
`  faceSecurityCard: {
    minHeight: 82,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 16,
  },

  faceSecurityIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paleBlue,
    marginRight: 11,
  },

  faceSecurityCopy: {
    flex: 1,
    minWidth: 0,
  },

  faceSecurityTitle: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
  },

  faceSecurityText: {
    color: colors.muted,
    fontSize: 9,
    lineHeight: 14,
    marginTop: 3,
  },

  faceSecurityButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paleBlue,
    marginLeft: 9,
  },

  faceSecurityButtonDisabled: {
    backgroundColor: '#F0F3F7',
  },

`;

  dashboard = dashboard.replace(
    styleMarker,
    faceStyles + styleMarker
  );
}

fs.writeFileSync(
  dashboardPath,
  dashboard,
  'utf8'
);

console.log(
  'Updated: DashboardScreen.js'
);

console.log('\nStep 3B.1 files installed successfully.');
console.log(
  'No voting, ballot, blockchain, candidate or admin code was modified.'
);
console.log(
  'No raw-image capture code was added.'
);
console.log(
  'Next: run Expo Doctor and compile the frontend.'
);
