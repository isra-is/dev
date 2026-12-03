import React, { useEffect, useState } from 'react';
import {
  Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { useSecureVoteI18n } from '../i18n/SecureVoteI18n';
import {
  useAccessibility,
  useAccessibleHomeStyles,
} from '../accessibility/AccessibilitySettings';

// One finished walkthrough video serves every language: the on-screen app UI
// in the recording is English, but each language shows its own translated
// title, guidance and controls around the player.
const tutorialVideo = require('../../assets/tutorial/demo.mp4');
const VIDEOS = {
  en: tutorialVideo,
  kn: tutorialVideo,
  hi: tutorialVideo,
  ml: tutorialVideo,
  ta: tutorialVideo,
  te: tutorialVideo,
  ur: tutorialVideo,
};

export const TUTORIAL_TITLES = {
  en: 'Watch how to vote',
  kn: 'ಮತದಾನ ಮಾಡುವ ವಿಧಾನ ನೋಡಿ',
  hi: 'वोट देने का तरीका देखें',
  ml: 'വോട്ട് ചെയ്യുന്നത് എങ്ങനെയെന്ന് കാണുക',
  ta: 'வாக்களிப்பது எப்படி என்று பாருங்கள்',
  te: 'ఓటు వేయడం ఎలాగో చూడండి',
  ur: 'ووٹ دینے کا طریقہ دیکھیں',
};

const COPY = {
  en: {
    missing: 'The video is not available in this language yet.',
    replay: 'Replay',
    error: 'The video could not play.',
    retry: 'Try again',
  },
  kn: {
    missing: 'ಈ ಭಾಷೆಯಲ್ಲಿ ವೀಡಿಯೊ ಇನ್ನೂ ಲಭ್ಯವಿಲ್ಲ.',
    replay: 'ಮತ್ತೆ ನೋಡಿ',
    error: 'ವೀಡಿಯೊ ಪ್ಲೇ ಆಗಲಿಲ್ಲ.',
    retry: 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ',
  },
  hi: {
    missing: 'इस भाषा में वीडियो अभी उपलब्ध नहीं है।',
    replay: 'फिर से देखें',
    error: 'वीडियो नहीं चल सका।',
    retry: 'फिर से कोशिश करें',
  },
  ml: {
    missing: 'ഈ ഭാഷയിൽ വീഡിയോ ഇതുവരെ ലഭ്യമല്ല.',
    replay: 'വീണ്ടും കാണുക',
    error: 'വീഡിയോ പ്ലേ ചെയ്യാനായില്ല.',
    retry: 'വീണ്ടും ശ്രമിക്കുക',
  },
  ta: {
    missing: 'இந்த மொழியில் காணொளி இன்னும் கிடைக்கவில்லை.',
    replay: 'மீண்டும் பார்க்கவும்',
    error: 'காணொளியை இயக்க முடியவில்லை.',
    retry: 'மீண்டும் முயற்சிக்கவும்',
  },
  te: {
    missing: 'ఈ భాషలో వీడియో ఇంకా అందుబాటులో లేదు.',
    replay: 'మళ్లీ చూడండి',
    error: 'వీడియో ప్లే కాలేదు.',
    retry: 'మళ్లీ ప్రయత్నించండి',
  },
  ur: {
    missing: 'اس زبان میں ویڈیو ابھی دستیاب نہیں ہے۔',
    replay: 'دوبارہ دیکھیں',
    error: 'ویڈیو نہیں چل سکی۔',
    retry: 'دوبارہ کوشش کریں',
  },
};

function TutorialPlayer({
  source, copy, styles, loadingLabel, onRetry,
}) {
  const player = useVideoPlayer(source, instance => {
    instance.loop = false;
  });

  const { status } = useEvent(player, 'statusChange', {
    status: player.status,
  });

  return (
    <View style={styles.card}>
      <VideoView
        player={player}
        style={styles.video}
        nativeControls
        playsInline
        contentFit="contain"
        allowsFullscreen
        allowsPictureInPicture={false}
      />

      {status === 'loading' && (
        <Text accessibilityLiveRegion="polite" style={styles.body}>
          {loadingLabel}
        </Text>
      )}

      {status === 'error' ? (
        <>
          <Text accessibilityRole="alert" style={styles.body}>
            {copy.error}
          </Text>

          <Pressable
            accessibilityRole="button"
            onPress={onRetry}
            style={styles.button}
          >
            <Text style={styles.buttonText}>{copy.retry}</Text>
          </Pressable>
        </>
      ) : (
        <Pressable
          accessibilityRole="button"
          disabled={status !== 'readyToPlay'}
          accessibilityState={{
            disabled: status !== 'readyToPlay',
          }}
          onPress={() => {
            player.currentTime = 0;
            player.play();
          }}
          style={[
            styles.button,
            status !== 'readyToPlay' && { opacity: 0.5 },
          ]}
        >
          <Text style={styles.buttonText}>{copy.replay}</Text>
        </Pressable>
      )}
    </View>
  );
}

export default function TutorialScreen({ navigation }) {
  const {
    language, languageInfo, languages, setLanguage, t,
  } = useSecureVoteI18n();

  const { clearVoice, settingsOpen } = useAccessibility();
  const styles = useAccessibleHomeStyles(baseStyles);
  const focused = useIsFocused();
  const [retry, setRetry] = useState(0);

  const copy = COPY[language] || COPY.en;
  const source = VIDEOS[language];
  const direction = {
    writingDirection: languageInfo.direction,
  };

  useEffect(() => {
    if (focused) clearVoice();
  }, [focused, language, clearVoice]);

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.goBack()}
          style={styles.button}
        >
          <Text style={styles.buttonText}>
            {t('common.back')}
          </Text>
        </Pressable>

        <Text
          accessibilityRole="header"
          style={[styles.title, direction]}
        >
          {TUTORIAL_TITLES[language] || TUTORIAL_TITLES.en}
        </Text>

        <Text style={[styles.body, direction]}>
          {t('common.chooseLanguage')}
        </Text>

        <View style={styles.languages}>
          {languages.map(item => (
            <Pressable
              key={item.code}
              accessibilityRole="radio"
              accessibilityLabel={item.nativeLabel}
              accessibilityState={{
                checked: language === item.code,
              }}
              onPress={() => {
                clearVoice();
                void setLanguage(item.code);
              }}
              style={[
                styles.button,
                language === item.code && styles.selected,
              ]}
            >
              <Text
                style={[
                  styles.buttonText,
                  { writingDirection: item.direction },
                ]}
              >
                {language === item.code ? '✓ ' : ''}
                {item.nativeLabel}
              </Text>
            </Pressable>
          ))}
        </View>

        {source ? (
          focused && !settingsOpen && (
            <TutorialPlayer
              key={language + '-' + retry}
              source={source}
              copy={copy}
              styles={styles}
              loadingLabel={t('common.loading')}
              onRetry={() => setRetry(value => value + 1)}
            />
          )
        ) : (
          <View style={styles.card}>
            <Ionicons
              name="videocam-outline"
              size={54}
              color="#1769E8"
              accessible={false}
            />
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.body, direction]}
            >
              {copy.missing}
            </Text>
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.replace('Login')}
          style={styles.button}
        >
          <Text style={[styles.buttonText, direction]}>
            {t('landing.voterLogin')}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.replace('Register')}
          style={styles.button}
        >
          <Text style={[styles.buttonText, direction]}>
            {t('landing.newRegistration')}
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const baseStyles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#FFFDF8',
  },
  content: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    padding: 20,
    gap: 16,
  },
  title: {
    fontSize: 27,
    fontWeight: '800',
    color: '#102A43',
  },
  body: {
    fontSize: 18,
    lineHeight: 28,
    color: '#102A43',
  },
  languages: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  button: {
    minHeight: 52,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1769E8',
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  selected: {
    borderWidth: 3,
    backgroundColor: '#EAF2FF',
  },
  buttonText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#102A43',
  },
  card: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    gap: 16,
    borderWidth: 1,
    borderColor: '#D7DEE8',
  },
  video: {
    width: '100%',
    alignSelf: 'center',
    aspectRatio: 516 / 1032,
    maxHeight: 560,
    backgroundColor: '#000000',
  },
});