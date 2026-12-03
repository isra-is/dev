import {
  createContext,
  createElement,
  useContext,
  useState,
} from 'react';

import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';

import * as Speech from 'expo-speech';

import { useSecureVoteI18n } from
  '../i18n/SecureVoteI18n';

const SPEECH_LANGUAGE = {
  en: 'en-IN',
  kn: 'kn-IN',
  ur: 'ur-PK',
  hi: 'hi-IN',
  ml: 'ml-IN',
  ta: 'ta-IN',
  te: 'te-IN',
};



const SPEECH_RATE = {
  en: 0.82,
  kn: 0.68,
  hi: 0.72,
  ur: 0.68,
  ml: 0.68,
  ta: 0.68,
  te: 0.68,
};

const VOICE_ENABLED_MESSAGE = {
  en: 'Voice guidance is on.',
  kn: 'ಧ್ವನಿ ಮಾರ್ಗದರ್ಶನ ಸಕ್ರಿಯವಾಗಿದೆ.',
  hi: 'वॉइस मार्गदर्शन चालू है।',
  ur: 'صوتی رہنمائی آن ہے۔',
  ml: 'ശബ്ദ മാർഗനിർദേശം പ്രവർത്തനക്ഷമമാണ്.',
  ta: 'குரல் வழிகாட்டுதல் இயக்கப்பட்டுள்ளது.',
  te: 'వాయిస్ మార్గదర్శనం ఆన్‌లో ఉంది.',
};

const VOICE_DESCRIPTION = {
  en: 'Read important SecureVote guidance aloud in the selected language.',
  kn: 'ಆಯ್ಕೆಮಾಡಿದ ಭಾಷೆಯಲ್ಲಿ ಪ್ರಮುಖ SecureVote ಮಾರ್ಗದರ್ಶನವನ್ನು ಧ್ವನಿಯಾಗಿ ಓದಿ.',
  ur: 'منتخب زبان میں اہم SecureVote رہنمائی بلند آواز سے پڑھیں۔',
  hi: 'चुनी गई भाषा में महत्वपूर्ण SecureVote मार्गदर्शन सुनें।',
  ml: 'തിരഞ്ഞെടുത്ത ഭാഷയിൽ പ്രധാന SecureVote മാർഗനിർദേശങ്ങൾ ശബ്ദമായി കേൾക്കുക.',
  ta: 'தேர்ந்தெடுத்த மொழியில் முக்கிய SecureVote வழிகாட்டுதலைக் கேளுங்கள்.',
  te: 'ఎంచుకున్న భాషలో ముఖ్యమైన SecureVote మార్గదర్శకాన్ని వినండి.',
};

const AccessibilityContext = createContext(null);

export function AccessibilityProvider({ children }) {
  const [textScale, setTextScale] = useState(1);
  const [highContrast, setHighContrast] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [voiceGuidance, setVoiceGuidance] =
    useState(false);

  const { language, t } =
    useSecureVoteI18n();

  const ink = highContrast ? '#111111' : '#102A43';
  const accent = highContrast ? '#111111' : '#1769E8';
  const muted = highContrast ? '#333333' : '#52657B';
  const percentage = Math.round(textScale * 100);

  function changeSize(value) {
    const number = Number(value);

    if (Number.isFinite(number)) {
      setTextScale(
        Math.round(Math.min(1.6, Math.max(1, number)) * 100) / 100
      );
    }
  }

  function stopVoice() {
    Speech.stop();
  }

  function setVoiceGuidanceEnabled(value) {
    const enabled = Boolean(value);

    setVoiceGuidance(enabled);

    Speech.stop();

    if (enabled) {
      const message =
        VOICE_ENABLED_MESSAGE[language] ||
        VOICE_ENABLED_MESSAGE.en;

      Speech.speak(
        message,
        {
          language:
            SPEECH_LANGUAGE[language] ||
            'en-IN',
          rate:
            SPEECH_RATE[language] ||
            0.75,
          pitch: 0.95,
        }
      );
    }
  }

  function speakText(textToSpeak, options = {}) {
    if (
      !voiceGuidance ||
      !textToSpeak
    ) {
      return;
    }

    Speech.stop();

    Speech.speak(
      String(textToSpeak),
      {
        language:
          SPEECH_LANGUAGE[language] ||
          'en-IN',
        rate: 0.9,
        pitch: 1,
        ...options,
      }
    );
  }

  return (
    <AccessibilityContext.Provider
      value={{
        textScale,
        largeText: textScale > 1,
        highContrast,
        openAccessibility: () => setSettingsOpen(true),
      }}
    >
      {children}

      <Modal
        visible={settingsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSettingsOpen(false)}
      >
        <View style={ui.overlay}>
          <View style={ui.panel}>
            <View style={ui.header}>
              <View style={ui.headingGroup}>
                <View style={ui.iconBadge}>
                  <Ionicons
                    name="accessibility-outline"
                    size={25}
                    color={accent}
                  />
                </View>

                <View style={ui.headingCopy}>
                  <Text accessibilityRole="header" style={[ui.title, { color: ink }]}>
                    Accessibility
                  </Text>
                  <Text style={[ui.subtitle, { color: muted }]}>
                    Make SecureVote comfortable for you.
                  </Text>
                </View>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close accessibility settings"
                onPress={() => setSettingsOpen(false)}
                style={({ pressed }) => [
                  ui.closeButton,
                  pressed && ui.pressed,
                ]}
              >
                <Ionicons name="close" size={23} color={ink} />
              </Pressable>
            </View>

            <ScrollView
              style={ui.scroll}
              contentContainerStyle={ui.body}
            >
              <View style={ui.sectionHeading}>
                <Text accessibilityRole="header" style={[ui.sectionTitle, { color: ink }]}>
                  Text size
                </Text>

                <View style={ui.percentageBadge}>
                  <Text style={[ui.percentageText, { color: accent }]}>
                    {percentage}%
                  </Text>
                </View>
              </View>

              <Text style={[ui.description, { color: muted }]}>
                Drag to choose a comfortable reading size.
              </Text>

              <View style={ui.sliderRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Decrease text size"
                  accessibilityState={{ disabled: textScale <= 1 }}
                  disabled={textScale <= 1}
                  onPress={() => changeSize(textScale - 0.05)}
                  style={({ pressed }) => [
                    ui.sizeButton,
                    textScale <= 1 && ui.disabled,
                    pressed && ui.pressed,
                  ]}
                >
                  <Text style={[ui.smallA, { color: ink }]}>A</Text>
                  <Ionicons name="remove" size={12} color={ink} />
                </Pressable>

                <View style={ui.sliderTrack}>
                  {Platform.OS === 'web' ? (
                    createElement('input', {
                      type: 'range',
                      min: 100,
                      max: 160,
                      step: 5,
                      value: percentage,
                      'aria-label': 'Text size',
                      'aria-valuetext': `${percentage} percent`,
                      onChange: (event) =>
                        changeSize(Number(event.target.value) / 100),
                      style: {
                        width: '100%',
                        height: 44,
                        margin: 0,
                        accentColor: accent,
                        cursor: 'pointer',
                      },
                    })
                  ) : (
                    <Text style={[ui.nativeHint, { color: muted }]}>
                      Use − and + to adjust
                    </Text>
                  )}
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Increase text size"
                  accessibilityState={{ disabled: textScale >= 1.6 }}
                  disabled={textScale >= 1.6}
                  onPress={() => changeSize(textScale + 0.05)}
                  style={({ pressed }) => [
                    ui.sizeButton,
                    textScale >= 1.6 && ui.disabled,
                    pressed && ui.pressed,
                  ]}
                >
                  <Text style={[ui.largeA, { color: ink }]}>A</Text>
                  <Ionicons name="add" size={12} color={ink} />
                </Pressable>
              </View>

              <View style={ui.scaleLabels}>
                <Text style={[ui.scaleLabel, { color: muted }]}>Small</Text>
                <Text style={[ui.scaleLabel, { color: muted }]}>Medium</Text>
                <Text style={[ui.scaleLabel, { color: muted }]}>Large</Text>
              </View>

              <View
                style={[
                  ui.preview,
                  highContrast && {
                    backgroundColor: '#FFFFFF',
                    borderColor: '#111111',
                  },
                ]}
              >
                <Text style={[ui.previewLabel, { color: accent }]}>
                  LIVE PREVIEW
                </Text>

                <Text
                  style={{
                    color: ink,
                    fontSize: Math.round(20 * textScale),
                    lineHeight: Math.round(28 * textScale),
                    fontWeight: '700',
                    marginBottom: 8,
                  }}
                >
                  Your vote. Your voice.
                </Text>

                <Text
                  style={{
                    color: muted,
                    fontSize: Math.round(15 * textScale),
                    lineHeight: Math.round(23 * textScale),
                  }}
                >
                  Read clearly and navigate with confidence.
                </Text>
              </View>

              <View style={ui.divider} />

              <View style={ui.contrastRow}>
                <View style={ui.contrastIcon}>
                  <Ionicons
                    name="contrast-outline"
                    size={24}
                    color={ink}
                  />
                </View>

                <View style={ui.contrastCopy}>
                  <Text style={[ui.sectionTitle, { color: ink }]}>
                    High contrast
                  </Text>
                  <Text style={[ui.contrastDescription, { color: muted }]}>
                    Stronger text and borders.
                  </Text>
                </View>

                <Switch
                  accessibilityLabel="High contrast"
                  value={highContrast}
                  onValueChange={setHighContrast}
                  trackColor={{ false: '#CBD5E1', true: accent }}
                  thumbColor="#FFFFFF"
                  activeThumbColor="#FFFFFF"
                />
              </View>

              <View style={ui.divider} />

              <View style={ui.contrastRow}>
                <View style={ui.contrastIcon}>
                  <Ionicons
                    name="volume-high-outline"
                    size={24}
                    color={ink}
                  />
                </View>

                <View style={ui.contrastCopy}>
                  <Text
                    style={[
                      ui.sectionTitle,
                      { color: ink },
                    ]}
                  >
                    {t(
                      'accessibility.voiceGuidance'
                    )}
                  </Text>

                  <Text
                    style={[
                      ui.contrastDescription,
                      { color: muted },
                    ]}
                  >
                    {VOICE_DESCRIPTION[language] ||
                      VOICE_DESCRIPTION.en}
                  </Text>
                </View>

                <Switch
                  accessibilityLabel={t(
                    'accessibility.voiceGuidance'
                  )}
                  value={voiceGuidance}
                  onValueChange={
                    setVoiceGuidanceEnabled
                  }
                  trackColor={{
                    false: '#CBD5E1',
                    true: accent,
                  }}
                  thumbColor="#FFFFFF"
                  activeThumbColor="#FFFFFF"
                />
              </View>
            </ScrollView>

            <View style={ui.footer}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Reset accessibility settings to default"
                onPress={() => {
                  setTextScale(1);
                  setHighContrast(false);
                  setVoiceGuidanceEnabled(false);
                }}
                style={({ pressed }) => [
                  ui.resetButton,
                  pressed && ui.pressed,
                ]}
              >
                <Ionicons name="refresh-outline" size={18} color={ink} />
                <Text style={[ui.resetText, { color: ink }]}>Reset</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Done, close accessibility settings"
                onPress={() => setSettingsOpen(false)}
                style={({ pressed }) => [
                  ui.doneButton,
                  { backgroundColor: accent },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Ionicons name="checkmark" size={20} color="#FFFFFF" />
                <Text style={ui.doneText}>Done</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </AccessibilityContext.Provider>
  );
}

export function useAccessibility() {
  const settings = useContext(AccessibilityContext);

  if (!settings) {
    throw new Error('AccessibilityProvider is missing.');
  }

  return settings;
}

export function useAccessibleHomeStyles(baseStyles) {
  const { textScale, highContrast } = useAccessibility();
  const result = {};

  for (const [name, value] of Object.entries(baseStyles)) {
    const style = { ...StyleSheet.flatten(value) };

    if (typeof style.fontSize === 'number') {
      style.fontSize = Math.round(style.fontSize * textScale);
    }

    if (typeof style.lineHeight === 'number') {
      style.lineHeight = Math.round(style.lineHeight * textScale);
    }

    if (highContrast) {
      if (style.color) style.color = '#111111';
      if (style.backgroundColor) style.backgroundColor = '#FFFFFF';
      if (style.borderColor) style.borderColor = '#111111';

      if (
        name === 'primaryButton' ||
        name === 'primaryButtonPressed' ||
        name === 'brandShield'
      ) {
        style.backgroundColor = '#111111';
      }

      if (name === 'primaryButtonText') {
        style.color = '#FFFFFF';
      }
    }

    result[name] = style;
  }

  return result;
}

const ui = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    padding: 18,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
  },
  panel: {
    width: '100%',
    maxWidth: 500,
    maxHeight: '92%',
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#EDF1F7',
    gap: 8,
  },
  headingGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBadge: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#EDF4FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headingCopy: { flex: 1 },
  title: { fontSize: 22, fontWeight: '800' },
  subtitle: { fontSize: 13, lineHeight: 19, marginTop: 4 },
  closeButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { flexShrink: 1 },
  body: { padding: 22 },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: { fontSize: 17, fontWeight: '700' },
  percentageBadge: {
    backgroundColor: '#EDF4FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  percentageText: { fontSize: 14, fontWeight: '700' },
  description: { fontSize: 14, lineHeight: 21, marginTop: 8 },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 20,
  },
  sizeButton: {
    width: 46,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D7E1ED',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  smallA: { fontSize: 17, fontWeight: '700' },
  largeA: { fontSize: 25, fontWeight: '700' },
  sliderTrack: { flex: 1, minWidth: 0 },
  nativeHint: { textAlign: 'center', fontSize: 13 },
  scaleLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginHorizontal: 58,
    marginTop: 6,
  },
  scaleLabel: { fontSize: 12 },
  preview: {
    backgroundColor: '#F5F8FE',
    borderWidth: 1,
    borderColor: '#DCE7F6',
    borderRadius: 16,
    padding: 20,
    marginTop: 24,
  },
  previewLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 14,
  },
  divider: {
    height: 1,
    backgroundColor: '#E5EBF2',
    marginVertical: 24,
  },
  contrastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  contrastIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  contrastCopy: { flex: 1 },
  contrastDescription: { fontSize: 13, lineHeight: 19, marginTop: 4 },
  footer: {
    flexDirection: 'row',
    gap: 12,
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: '#EDF1F7',
  },
  resetButton: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  resetText: { fontSize: 16, fontWeight: '600' },
  doneButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  doneText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  pressed: { backgroundColor: '#EAF0F8' },
  disabled: { opacity: 0.4 },
});