import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import AsyncStorage from
  '@react-native-async-storage/async-storage';

const STORAGE_KEY =
  'securevote_language_v1';

export const SUPPORTED_LANGUAGES = [
  {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    direction: 'ltr',
  },
  {
    code: 'hi',
    label: 'Hindi',
    nativeLabel: 'à¤¹à¤¿à¤¨à¥à¤¦à¥€',
    direction: 'ltr',
  },
  {
    code: 'kn',
    label: 'Kannada',
    nativeLabel: 'à²•à²¨à³à²¨à²¡',
    direction: 'ltr',
  },
  {
    code: 'ur',
    label: 'Urdu',
    nativeLabel: 'Ø§Ø±Ø¯Ùˆ',
    direction: 'rtl',
  },
];

const translations = {
  en: {
    common: {
      appName: 'SecureVote',
      chooseLanguage: 'Choose language',
      accessibility: 'Accessibility',
      helpAccessibility: 'Help & Accessibility',
      continue: 'Continue',
      cancel: 'Cancel',
      back: 'Back',
      close: 'Close',
      signOut: 'Sign out',
      loading: 'Loading...',
    },
    landing: {
      title: 'Secure voting made simple',
      subtitle:
        'Verify your identity, cast your vote privately, and receive a secure verification receipt.',
      voterLogin: 'Voter Login',
      newRegistration: 'New Voter Registration',
    },
    login: {
      welcomeBack: 'Welcome back',
      verifyYou: 'Verify itâ€™s you',
      identifier: 'Email or mobile number',
      password: 'Password',
      voterLogin: 'Voter Login',
      verifyContinue: 'Verify and Continue',
      otpLabel: 'Six-digit verification code',
    },
    dashboard: {
      title: 'Voter Dashboard',
      chooseCandidate: 'Choose candidate',
      viewResults: 'View results',
      faceSecurity: 'Face security',
    },
    accessibility: {
      voiceGuidance: 'Voice guidance',
      largerText: 'Larger text',
      screenReader: 'Screen-reader support',
    },
  },

  hi: {
    common: {
      appName: 'SecureVote',
      chooseLanguage: 'à¤­à¤¾à¤·à¤¾ à¤šà¥à¤¨à¥‡à¤‚',
      accessibility: 'à¤¸à¥à¤²à¤­à¤¤à¤¾',
      helpAccessibility: 'à¤¸à¤¹à¤¾à¤¯à¤¤à¤¾ à¤”à¤° à¤¸à¥à¤²à¤­à¤¤à¤¾',
      continue: 'à¤œà¤¾à¤°à¥€ à¤°à¤–à¥‡à¤‚',
      cancel: 'à¤°à¤¦à¥à¤¦ à¤•à¤°à¥‡à¤‚',
      back: 'à¤µà¤¾à¤ªà¤¸',
      close: 'à¤¬à¤‚à¤¦ à¤•à¤°à¥‡à¤‚',
      signOut: 'à¤¸à¤¾à¤‡à¤¨ à¤†à¤‰à¤Ÿ',
      loading: 'à¤²à¥‹à¤¡ à¤¹à¥‹ à¤°à¤¹à¤¾ à¤¹à¥ˆ...',
    },
    landing: {
      title: 'à¤¸à¥à¤°à¤•à¥à¤·à¤¿à¤¤ à¤®à¤¤à¤¦à¤¾à¤¨ à¤…à¤¬ à¤†à¤¸à¤¾à¤¨',
      subtitle:
        'à¤…à¤ªà¤¨à¥€ à¤ªà¤¹à¤šà¤¾à¤¨ à¤¸à¤¤à¥à¤¯à¤¾à¤ªà¤¿à¤¤ à¤•à¤°à¥‡à¤‚, à¤¨à¤¿à¤œà¥€ à¤°à¥‚à¤ª à¤¸à¥‡ à¤®à¤¤à¤¦à¤¾à¤¨ à¤•à¤°à¥‡à¤‚ à¤”à¤° à¤¸à¥à¤°à¤•à¥à¤·à¤¿à¤¤ à¤¸à¤¤à¥à¤¯à¤¾à¤ªà¤¨ à¤°à¤¸à¥€à¤¦ à¤ªà¥à¤°à¤¾à¤ªà¥à¤¤ à¤•à¤°à¥‡à¤‚à¥¤',
      voterLogin: 'à¤®à¤¤à¤¦à¤¾à¤¤à¤¾ à¤²à¥‰à¤—à¤¿à¤¨',
      newRegistration: 'à¤¨à¤¯à¤¾ à¤®à¤¤à¤¦à¤¾à¤¤à¤¾ à¤ªà¤‚à¤œà¥€à¤•à¤°à¤£',
    },
    login: {
      welcomeBack: 'à¤«à¤¿à¤° à¤¸à¥‡ à¤¸à¥à¤µà¤¾à¤—à¤¤ à¤¹à¥ˆ',
      verifyYou: 'à¤…à¤ªà¤¨à¥€ à¤ªà¤¹à¤šà¤¾à¤¨ à¤¸à¤¤à¥à¤¯à¤¾à¤ªà¤¿à¤¤ à¤•à¤°à¥‡à¤‚',
      identifier: 'à¤ˆà¤®à¥‡à¤² à¤¯à¤¾ à¤®à¥‹à¤¬à¤¾à¤‡à¤² à¤¨à¤‚à¤¬à¤°',
      password: 'à¤ªà¤¾à¤¸à¤µà¤°à¥à¤¡',
      voterLogin: 'à¤®à¤¤à¤¦à¤¾à¤¤à¤¾ à¤²à¥‰à¤—à¤¿à¤¨',
      verifyContinue: 'à¤¸à¤¤à¥à¤¯à¤¾à¤ªà¤¿à¤¤ à¤•à¤°à¥‡à¤‚ à¤”à¤° à¤œà¤¾à¤°à¥€ à¤°à¤–à¥‡à¤‚',
      otpLabel: 'à¤›à¤¹ à¤…à¤‚à¤•à¥‹à¤‚ à¤•à¤¾ à¤¸à¤¤à¥à¤¯à¤¾à¤ªà¤¨ à¤•à¥‹à¤¡',
    },
    dashboard: {
      title: 'à¤®à¤¤à¤¦à¤¾à¤¤à¤¾ à¤¡à¥ˆà¤¶à¤¬à¥‹à¤°à¥à¤¡',
      chooseCandidate: 'à¤‰à¤®à¥à¤®à¥€à¤¦à¤µà¤¾à¤° à¤šà¥à¤¨à¥‡à¤‚',
      viewResults: 'à¤ªà¤°à¤¿à¤£à¤¾à¤® à¤¦à¥‡à¤–à¥‡à¤‚',
      faceSecurity: 'à¤šà¥‡à¤¹à¤°à¤¾ à¤¸à¥à¤°à¤•à¥à¤·à¤¾',
    },
    accessibility: {
      voiceGuidance: 'à¤†à¤µà¤¾à¤œà¤¼ à¤®à¤¾à¤°à¥à¤—à¤¦à¤°à¥à¤¶à¤¨',
      largerText: 'à¤¬à¤¡à¤¼à¤¾ à¤ªà¤¾à¤ ',
      screenReader: 'à¤¸à¥à¤•à¥à¤°à¥€à¤¨-à¤°à¥€à¤¡à¤° à¤¸à¤¹à¤¾à¤¯à¤¤à¤¾',
    },
  },

  kn: {
    common: {
      appName: 'SecureVote',
      chooseLanguage: 'à²­à²¾à²·à³† à²†à²¯à³à²•à³†à²®à²¾à²¡à²¿',
      accessibility: 'à²ªà³à²°à²µà³‡à²¶ à²¸à³Œà²²à²­à³à²¯',
      helpAccessibility: 'à²¸à²¹à²¾à²¯ à²®à²¤à³à²¤à³ à²ªà³à²°à²µà³‡à²¶ à²¸à³Œà²²à²­à³à²¯',
      continue: 'à²®à³à²‚à²¦à³à²µà²°à²¿à²¸à²¿',
      cancel: 'à²°à²¦à³à²¦à³à²®à²¾à²¡à²¿',
      back: 'à²¹à²¿à²‚à²¦à³†',
      close: 'à²®à³à²šà³à²šà²¿',
      signOut: 'à²¸à³ˆà²¨à³ à²”à²Ÿà³',
      loading: 'à²²à³‹à²¡à³ à²†à²—à³à²¤à³à²¤à²¿à²¦à³†...',
    },
    landing: {
      title: 'à²¸à³à²°à²•à³à²·à²¿à²¤ à²®à²¤à²¦à²¾à²¨ à²ˆà²— à²¸à²°à²³',
      subtitle:
        'à²¨à²¿à²®à³à²® à²—à³à²°à³à²¤à²¨à³à²¨à³ à²ªà²°à²¿à²¶à³€à²²à²¿à²¸à²¿, à²—à³Œà²ªà³à²¯à²µà²¾à²—à²¿ à²®à²¤ à²šà²²à²¾à²¯à²¿à²¸à²¿ à²®à²¤à³à²¤à³ à²¸à³à²°à²•à³à²·à²¿à²¤ à²ªà²°à²¿à²¶à³€à²²à²¨à²¾ à²°à²¸à³€à²¦à²¿ à²ªà²¡à³†à²¯à²¿à²°à²¿.',
      voterLogin: 'à²®à²¤à²¦à²¾à²° à²²à²¾à²—à²¿à²¨à³',
      newRegistration: 'à²¹à³Šà²¸ à²®à²¤à²¦à²¾à²° à²¨à³‹à²‚à²¦à²£à²¿',
    },
    login: {
      welcomeBack: 'à²®à²¤à³à²¤à³† à²¸à³à²µà²¾à²—à²¤',
      verifyYou: 'à²¨à²¿à²®à³à²® à²—à³à²°à³à²¤à²¨à³à²¨à³ à²ªà²°à²¿à²¶à³€à²²à²¿à²¸à²¿',
      identifier: 'à²‡à²®à³‡à²²à³ à²…à²¥à²µà²¾ à²®à³Šà²¬à³ˆà²²à³ à²¸à²‚à²–à³à²¯à³†',
      password: 'à²ªà²¾à²¸à³â€Œà²µà²°à³à²¡à³',
      voterLogin: 'à²®à²¤à²¦à²¾à²° à²²à²¾à²—à²¿à²¨à³',
      verifyContinue: 'à²ªà²°à²¿à²¶à³€à²²à²¿à²¸à²¿ à²®à²¤à³à²¤à³ à²®à³à²‚à²¦à³à²µà²°à²¿à²¸à²¿',
      otpLabel: 'à²†à²°à³ à²…à²‚à²•à³†à²¯ à²ªà²°à²¿à²¶à³€à²²à²¨à²¾ à²•à³‹à²¡à³',
    },
    dashboard: {
      title: 'à²®à²¤à²¦à²¾à²° à²¡à³à²¯à²¾à²¶à³â€Œà²¬à³‹à²°à³à²¡à³',
      chooseCandidate: 'à²…à²­à³à²¯à²°à³à²¥à²¿à²¯à²¨à³à²¨à³ à²†à²¯à³à²•à³†à²®à²¾à²¡à²¿',
      viewResults: 'à²«à²²à²¿à²¤à²¾à²‚à²¶ à²¨à³‹à²¡à²¿',
      faceSecurity: 'à²®à³à²– à²¸à³à²°à²•à³à²·à²¤à³†',
    },
    accessibility: {
      voiceGuidance: 'à²§à³à²µà²¨à²¿ à²®à²¾à²°à³à²—à²¦à²°à³à²¶à²¨',
      largerText: 'à²¦à³Šà²¡à³à²¡ à²ªà² à³à²¯',
      screenReader: 'à²¸à³à²•à³à²°à³€à²¨à³-à²°à³€à²¡à²°à³ à²¸à²¹à²¾à²¯',
    },
  },

  ur: {
    common: {
      appName: 'SecureVote',
      chooseLanguage: 'Ø²Ø¨Ø§Ù† Ù…Ù†ØªØ®Ø¨ Ú©Ø±ÛŒÚº',
      accessibility: 'Ø±Ø³Ø§Ø¦ÛŒ',
      helpAccessibility: 'Ù…Ø¯Ø¯ Ø§ÙˆØ± Ø±Ø³Ø§Ø¦ÛŒ',
      continue: 'Ø¬Ø§Ø±ÛŒ Ø±Ú©Ú¾ÛŒÚº',
      cancel: 'Ù…Ù†Ø³ÙˆØ® Ú©Ø±ÛŒÚº',
      back: 'ÙˆØ§Ù¾Ø³',
      close: 'Ø¨Ù†Ø¯ Ú©Ø±ÛŒÚº',
      signOut: 'Ø³Ø§Ø¦Ù† Ø¢Ø¤Ù¹',
      loading: 'Ù„ÙˆÚˆ ÛÙˆ Ø±ÛØ§ ÛÛ’...',
    },
    landing: {
      title: 'Ù…Ø­ÙÙˆØ¸ ÙˆÙˆÙ¹Ù†Ú¯ Ø§Ø¨ Ø¢Ø³Ø§Ù†',
      subtitle:
        'Ø§Ù¾Ù†ÛŒ Ø´Ù†Ø§Ø®Øª Ú©ÛŒ ØªØµØ¯ÛŒÙ‚ Ú©Ø±ÛŒÚºØŒ Ø±Ø§Ø²Ø¯Ø§Ø±ÛŒ Ú©Û’ Ø³Ø§ØªÚ¾ ÙˆÙˆÙ¹ Ø¯ÛŒÚº Ø§ÙˆØ± Ù…Ø­ÙÙˆØ¸ ØªØµØ¯ÛŒÙ‚ÛŒ Ø±Ø³ÛŒØ¯ Ø­Ø§ØµÙ„ Ú©Ø±ÛŒÚºÛ”',
      voterLogin: 'ÙˆÙˆÙ¹Ø± Ù„Ø§Ú¯ Ø§ÙÙ†',
      newRegistration: 'Ù†ÛŒØ§ ÙˆÙˆÙ¹Ø± Ø±Ø¬Ø³Ù¹Ø±ÛŒØ´Ù†',
    },
    login: {
      welcomeBack: 'Ø¯ÙˆØ¨Ø§Ø±Û Ø®ÙˆØ´ Ø¢Ù…Ø¯ÛŒØ¯',
      verifyYou: 'Ø§Ù¾Ù†ÛŒ Ø´Ù†Ø§Ø®Øª Ú©ÛŒ ØªØµØ¯ÛŒÙ‚ Ú©Ø±ÛŒÚº',
      identifier: 'Ø§ÛŒ Ù…ÛŒÙ„ ÛŒØ§ Ù…ÙˆØ¨Ø§Ø¦Ù„ Ù†Ù…Ø¨Ø±',
      password: 'Ù¾Ø§Ø³ ÙˆØ±Úˆ',
      voterLogin: 'ÙˆÙˆÙ¹Ø± Ù„Ø§Ú¯ Ø§ÙÙ†',
      verifyContinue: 'ØªØµØ¯ÛŒÙ‚ Ú©Ø±ÛŒÚº Ø§ÙˆØ± Ø¬Ø§Ø±ÛŒ Ø±Ú©Ú¾ÛŒÚº',
      otpLabel: 'Ú†Ú¾ ÛÙ†Ø¯Ø³ÙˆÚº Ú©Ø§ ØªØµØ¯ÛŒÙ‚ÛŒ Ú©ÙˆÚˆ',
    },
    dashboard: {
      title: 'ÙˆÙˆÙ¹Ø± ÚˆÛŒØ´ Ø¨ÙˆØ±Úˆ',
      chooseCandidate: 'Ø§Ù…ÛŒØ¯ÙˆØ§Ø± Ù…Ù†ØªØ®Ø¨ Ú©Ø±ÛŒÚº',
      viewResults: 'Ù†ØªØ§Ø¦Ø¬ Ø¯ÛŒÚ©Ú¾ÛŒÚº',
      faceSecurity: 'Ú†ÛØ±Û Ø³Ú©ÛŒÙˆØ±Ù¹ÛŒ',
    },
    accessibility: {
      voiceGuidance: 'Ø¢ÙˆØ§Ø² Ú©ÛŒ Ø±ÛÙ†Ù…Ø§Ø¦ÛŒ',
      largerText: 'Ø¨Ú‘Ø§ Ù…ØªÙ†',
      screenReader: 'Ø§Ø³Ú©Ø±ÛŒÙ† Ø±ÛŒÚˆØ± Ù…Ø¹Ø§ÙˆÙ†Øª',
    },
  },
};

function readNestedValue(
  object,
  dottedKey
) {
  return dottedKey
    .split('.')
    .reduce(
      (value, key) =>
        value &&
        Object.prototype.hasOwnProperty.call(
          value,
          key
        )
          ? value[key]
          : undefined,
      object
    );
}

function applyParameters(
  value,
  parameters
) {
  if (
    typeof value !== 'string' ||
    !parameters
  ) {
    return value;
  }

  return Object.entries(parameters).reduce(
    (text, [key, replacement]) =>
      text.replaceAll(
        `{${key}}`,
        String(replacement)
      ),
    value
  );
}

const SecureVoteI18nContext =
  createContext(null);

export function SecureVoteI18nProvider({
  children,
}) {
  const [language, setLanguageState] =
    useState('en');

  const [ready, setReady] =
    useState(false);

  useEffect(() => {
    let mounted = true;

    AsyncStorage.getItem(STORAGE_KEY)
      .then((savedLanguage) => {
        if (!mounted) {
          return;
        }

        const supported =
          SUPPORTED_LANGUAGES.some(
            (item) =>
              item.code === savedLanguage
          );

        if (supported) {
          setLanguageState(savedLanguage);
        }
      })
      .finally(() => {
        if (mounted) {
          setReady(true);
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  async function setLanguage(
    nextLanguage
  ) {
    const supported =
      SUPPORTED_LANGUAGES.some(
        (item) =>
          item.code === nextLanguage
      );

    if (!supported) {
      throw new Error(
        'Unsupported SecureVote language.'
      );
    }

    setLanguageState(nextLanguage);

    await AsyncStorage.setItem(
      STORAGE_KEY,
      nextLanguage
    );
  }

  const languageInfo =
    SUPPORTED_LANGUAGES.find(
      (item) =>
        item.code === language
    ) || SUPPORTED_LANGUAGES[0];

  function t(
    key,
    parameters = null
  ) {
    const localized =
      readNestedValue(
        translations[language],
        key
      );

    const fallback =
      readNestedValue(
        translations.en,
        key
      );

    const value =
      localized ??
      fallback ??
      key;

    return applyParameters(
      value,
      parameters
    );
  }

  const contextValue =
    useMemo(
      () => ({
        language,
        languageInfo,
        languages:
          SUPPORTED_LANGUAGES,
        ready,
        setLanguage,
        t,
      }),
      [
        language,
        languageInfo,
        ready,
      ]
    );

  return (
    <SecureVoteI18nContext.Provider
      value={contextValue}
    >
      {children}
    </SecureVoteI18nContext.Provider>
  );
}

export function useSecureVoteI18n() {
  const value =
    useContext(
      SecureVoteI18nContext
    );

  if (!value) {
    throw new Error(
      'useSecureVoteI18n must be used inside SecureVoteI18nProvider.'
    );
  }

  return value;
}
