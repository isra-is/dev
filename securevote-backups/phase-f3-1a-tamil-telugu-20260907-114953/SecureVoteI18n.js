import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import AsyncStorage from
  '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'securevote_language_v1';

export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English', nativeLabel: 'English', direction: 'ltr' },
  { code: 'kn', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ', direction: 'ltr' },
  { code: 'ur', label: 'Urdu', nativeLabel: 'اردو', direction: 'rtl' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', direction: 'ltr' },
  { code: 'ml', label: 'Malayalam', nativeLabel: 'മലയാളം', direction: 'ltr' },
];

const translations = {
  en: {
    common: {
      appName: 'SecureVote', chooseLanguage: 'Choose language', selectLanguage: 'Select language',
      accessibility: 'Accessibility', helpAccessibility: 'Help & Accessibility', continue: 'Continue',
      cancel: 'Cancel', back: 'Back', close: 'Close', signOut: 'Sign out', loading: 'Loading...',
    },
    landing: {
      title: 'Secure voting made simple',
      subtitle: 'Verify your identity, cast your vote privately, and receive a secure verification receipt.',
      voterLogin: 'Voter Login', newRegistration: 'New Voter Registration',
      assuranceOne: 'One eligible voter, one vote',
      assurancePrivacy: 'Identity separated from vote choice',
      assuranceIntegrity: 'Protected against record alteration',
      heroAccessibility: 'Secure ballot box with a verified ballot',
      accessibilityMessage: 'Voice guidance, screen-reader support and larger-text controls will be connected here.',
      helpMessage: 'SecureVote will provide guided voting instructions and accessibility support from this section.',
      footer: 'Academic prototype — not affiliated with the Election Commission of India.',
    },
    login: { welcomeBack: 'Welcome back', verifyYou: 'Verify it’s you', identifier: 'Email or mobile number', password: 'Password', voterLogin: 'Voter Login', verifyContinue: 'Verify and Continue', otpLabel: 'Six-digit verification code' },
    dashboard: { title: 'Voter Dashboard', chooseCandidate: 'Choose candidate', viewResults: 'View results', faceSecurity: 'Face security' },
    accessibility: { voiceGuidance: 'Voice guidance', largerText: 'Larger text', screenReader: 'Screen-reader support' },
  },
  kn: {
    common: {
      appName: 'SecureVote', chooseLanguage: 'ಭಾಷೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ', selectLanguage: 'ಭಾಷೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ',
      accessibility: 'ಪ್ರವೇಶ ಸೌಲಭ್ಯ', helpAccessibility: 'ಸಹಾಯ ಮತ್ತು ಪ್ರವೇಶ ಸೌಲಭ್ಯ', continue: 'ಮುಂದುವರಿಸಿ',
      cancel: 'ರದ್ದುಮಾಡಿ', back: 'ಹಿಂದೆ', close: 'ಮುಚ್ಚಿ', signOut: 'ಸೈನ್ ಔಟ್', loading: 'ಲೋಡ್ ಆಗುತ್ತಿದೆ...',
    },
    landing: {
      title: 'ಸುರಕ್ಷಿತ ಮತದಾನ ಈಗ ಸರಳವಾಗಿದೆ',
      subtitle: 'ನಿಮ್ಮ ಗುರುತನ್ನು ಪರಿಶೀಲಿಸಿ, ನಿಮ್ಮ ಮತವನ್ನು ಗೌಪ್ಯವಾಗಿ ಚಲಾಯಿಸಿ ಮತ್ತು ಸುರಕ್ಷಿತ ಪರಿಶೀಲನಾ ರಸೀದಿಯನ್ನು ಪಡೆಯಿರಿ.',
      voterLogin: 'ಮತದಾರರ ಲಾಗಿನ್', newRegistration: 'ಹೊಸ ಮತದಾರರ ನೋಂದಣಿ',
      assuranceOne: 'ಅರ್ಹ ಮತದಾರನಿಗೆ ಒಂದೇ ಮತ',
      assurancePrivacy: 'ಗುರುತಿನ ಮಾಹಿತಿ ಮತದ ಆಯ್ಕೆಯಿಂದ ಪ್ರತ್ಯೇಕವಾಗಿದೆ',
      assuranceIntegrity: 'ದಾಖಲೆ ಬದಲಾವಣೆಯಿಂದ ರಕ್ಷಿಸಲಾಗಿದೆ',
      heroAccessibility: 'ಪರಿಶೀಲಿತ ಮತಪತ್ರದೊಂದಿಗೆ ಸುರಕ್ಷಿತ ಮತಪೆಟ್ಟಿಗೆ',
      accessibilityMessage: 'ಧ್ವನಿ ಮಾರ್ಗದರ್ಶನ, ಸ್ಕ್ರೀನ್ ರೀಡರ್ ಬೆಂಬಲ ಮತ್ತು ದೊಡ್ಡ ಅಕ್ಷರಗಳ ನಿಯಂತ್ರಣವನ್ನು ಇಲ್ಲಿ ಸೇರಿಸಲಾಗುತ್ತದೆ.',
      helpMessage: 'SecureVote ಈ ವಿಭಾಗದಲ್ಲಿ ಮಾರ್ಗದರ್ಶಿತ ಮತದಾನ ಸೂಚನೆಗಳು ಮತ್ತು ಪ್ರವೇಶ ಸೌಲಭ್ಯವನ್ನು ಒದಗಿಸುತ್ತದೆ.',
      footer: 'ಶೈಕ್ಷಣಿಕ ಮಾದರಿ — ಭಾರತದ ಚುನಾವಣಾ ಆಯೋಗದೊಂದಿಗೆ ಸಂಬಂಧ ಹೊಂದಿಲ್ಲ.',
    },
    login: { welcomeBack: 'ಮತ್ತೆ ಸ್ವಾಗತ', verifyYou: 'ನಿಮ್ಮ ಗುರುತನ್ನು ಪರಿಶೀಲಿಸಿ', identifier: 'ಇಮೇಲ್ ಅಥವಾ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ', password: 'ಪಾಸ್‌ವರ್ಡ್', voterLogin: 'ಮತದಾರರ ಲಾಗಿನ್', verifyContinue: 'ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಮುಂದುವರಿಸಿ', otpLabel: 'ಆರು ಅಂಕೆಯ ಪರಿಶೀಲನಾ ಕೋಡ್' },
    dashboard: { title: 'ಮತದಾರರ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್', chooseCandidate: 'ಅಭ್ಯರ್ಥಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ', viewResults: 'ಫಲಿತಾಂಶಗಳನ್ನು ನೋಡಿ', faceSecurity: 'ಮುಖ ಭದ್ರತೆ' },
    accessibility: { voiceGuidance: 'ಧ್ವನಿ ಮಾರ್ಗದರ್ಶನ', largerText: 'ದೊಡ್ಡ ಅಕ್ಷರಗಳು', screenReader: 'ಸ್ಕ್ರೀನ್ ರೀಡರ್ ಬೆಂಬಲ' },
  },
  ur: {
    common: {
      appName: 'SecureVote', chooseLanguage: 'زبان منتخب کریں', selectLanguage: 'زبان منتخب کریں',
      accessibility: 'رسائی', helpAccessibility: 'مدد اور رسائی', continue: 'جاری رکھیں',
      cancel: 'منسوخ کریں', back: 'واپس', close: 'بند کریں', signOut: 'سائن آؤٹ', loading: 'لوڈ ہو رہا ہے...',
    },
    landing: {
      title: 'محفوظ ووٹنگ اب آسان ہے',
      subtitle: 'اپنی شناخت کی تصدیق کریں، رازداری کے ساتھ ووٹ دیں اور محفوظ تصدیقی رسید حاصل کریں۔',
      voterLogin: 'ووٹر لاگ اِن', newRegistration: 'نئے ووٹر کی رجسٹریشن',
      assuranceOne: 'ایک اہل ووٹر، ایک ووٹ',
      assurancePrivacy: 'شناخت کو ووٹ کے انتخاب سے الگ رکھا گیا ہے',
      assuranceIntegrity: 'ریکارڈ میں تبدیلی سے محفوظ',
      heroAccessibility: 'تصدیق شدہ بیلٹ کے ساتھ محفوظ بیلٹ باکس',
      accessibilityMessage: 'صوتی رہنمائی، اسکرین ریڈر معاونت اور بڑے متن کے کنٹرول یہاں شامل کیے جائیں گے۔',
      helpMessage: 'SecureVote اس حصے میں مرحلہ وار ووٹنگ ہدایات اور رسائی کی سہولت فراہم کرے گا۔',
      footer: 'تعلیمی نمونہ — الیکشن کمیشن آف انڈیا سے وابستہ نہیں۔',
    },
    login: { welcomeBack: 'دوبارہ خوش آمدید', verifyYou: 'اپنی شناخت کی تصدیق کریں', identifier: 'ای میل یا موبائل نمبر', password: 'پاس ورڈ', voterLogin: 'ووٹر لاگ اِن', verifyContinue: 'تصدیق کریں اور جاری رکھیں', otpLabel: 'چھ ہندسوں کا تصدیقی کوڈ' },
    dashboard: { title: 'ووٹر ڈیش بورڈ', chooseCandidate: 'امیدوار منتخب کریں', viewResults: 'نتائج دیکھیں', faceSecurity: 'چہرے کی حفاظت' },
    accessibility: { voiceGuidance: 'صوتی رہنمائی', largerText: 'بڑا متن', screenReader: 'اسکرین ریڈر معاونت' },
  },
  hi: {
    common: {
      appName: 'SecureVote', chooseLanguage: 'भाषा चुनें', selectLanguage: 'भाषा चुनें',
      accessibility: 'सुगम्यता', helpAccessibility: 'सहायता और सुगम्यता', continue: 'जारी रखें',
      cancel: 'रद्द करें', back: 'वापस', close: 'बंद करें', signOut: 'साइन आउट', loading: 'लोड हो रहा है...',
    },
    landing: {
      title: 'सुरक्षित मतदान अब आसान है',
      subtitle: 'अपनी पहचान सत्यापित करें, निजी रूप से मतदान करें और सुरक्षित सत्यापन रसीद प्राप्त करें।',
      voterLogin: 'मतदाता लॉगिन', newRegistration: 'नया मतदाता पंजीकरण',
      assuranceOne: 'एक पात्र मतदाता, एक वोट',
      assurancePrivacy: 'पहचान को वोट के चयन से अलग रखा गया है',
      assuranceIntegrity: 'रिकॉर्ड में बदलाव से सुरक्षित',
      heroAccessibility: 'सत्यापित मतपत्र के साथ सुरक्षित मतपेटी',
      accessibilityMessage: 'वॉइस मार्गदर्शन, स्क्रीन-रीडर सहायता और बड़े अक्षरों के नियंत्रण यहाँ जोड़े जाएंगे।',
      helpMessage: 'SecureVote इस भाग में चरणबद्ध मतदान निर्देश और सुगम्यता सहायता प्रदान करेगा।',
      footer: 'शैक्षणिक नमूना — भारत निर्वाचन आयोग से संबद्ध नहीं है।',
    },
    login: { welcomeBack: 'फिर से स्वागत है', verifyYou: 'अपनी पहचान सत्यापित करें', identifier: 'ईमेल या मोबाइल नंबर', password: 'पासवर्ड', voterLogin: 'मतदाता लॉगिन', verifyContinue: 'सत्यापित करें और जारी रखें', otpLabel: 'छह अंकों का सत्यापन कोड' },
    dashboard: { title: 'मतदाता डैशबोर्ड', chooseCandidate: 'उम्मीदवार चुनें', viewResults: 'परिणाम देखें', faceSecurity: 'चेहरा सुरक्षा' },
    accessibility: { voiceGuidance: 'वॉइस मार्गदर्शन', largerText: 'बड़े अक्षर', screenReader: 'स्क्रीन-रीडर सहायता' },
  },
  ml: {
    common: {
      appName: 'SecureVote', chooseLanguage: 'ഭാഷ തിരഞ്ഞെടുക്കുക', selectLanguage: 'ഭാഷ തിരഞ്ഞെടുക്കുക',
      accessibility: 'പ്രവേശനക്ഷമത', helpAccessibility: 'സഹായവും പ്രവേശനക്ഷമതയും', continue: 'തുടരുക',
      cancel: 'റദ്ദാക്കുക', back: 'തിരികെ', close: 'അടയ്ക്കുക', signOut: 'സൈൻ ഔട്ട്', loading: 'ലോഡ് ചെയ്യുന്നു...',
    },
    landing: {
      title: 'സുരക്ഷിതമായ വോട്ടിംഗ് ഇനി ലളിതം',
      subtitle: 'നിങ്ങളുടെ തിരിച്ചറിയൽ സ്ഥിരീകരിക്കുക, സ്വകാര്യമായി വോട്ട് രേഖപ്പെടുത്തുക, സുരക്ഷിതമായ സ്ഥിരീകരണ രസീത് നേടുക.',
      voterLogin: 'വോട്ടർ ലോഗിൻ', newRegistration: 'പുതിയ വോട്ടർ രജിസ്ട്രേഷൻ',
      assuranceOne: 'യോഗ്യനായ ഒരു വോട്ടർക്ക് ഒരു വോട്ട്',
      assurancePrivacy: 'തിരിച്ചറിയൽ വിവരങ്ങൾ വോട്ട് തിരഞ്ഞെടുപ്പിൽ നിന്ന് വേർതിരിച്ചിരിക്കുന്നു',
      assuranceIntegrity: 'രേഖ മാറ്റുന്നതിൽ നിന്ന് സംരക്ഷിച്ചിരിക്കുന്നു',
      heroAccessibility: 'സ്ഥിരീകരിച്ച ബാലറ്റോടുകൂടിയ സുരക്ഷിത ബാലറ്റ് പെട്ടി',
      accessibilityMessage: 'ശബ്ദ മാർഗനിർദേശം, സ്ക്രീൻ റീഡർ പിന്തുണ, വലിയ അക്ഷര നിയന്ത്രണം എന്നിവ ഇവിടെ ചേർക്കും.',
      helpMessage: 'SecureVote ഈ വിഭാഗത്തിൽ ഘട്ടംഘട്ടമായ വോട്ടിംഗ് നിർദേശങ്ങളും പ്രവേശനക്ഷമതാ പിന്തുണയും നൽകും.',
      footer: 'വിദ്യാഭ്യാസ മാതൃക — ഇന്ത്യൻ തിരഞ്ഞെടുപ്പ് കമ്മീഷനുമായി ബന്ധമില്ല.',
    },
    login: { welcomeBack: 'വീണ്ടും സ്വാഗതം', verifyYou: 'നിങ്ങളുടെ തിരിച്ചറിയൽ സ്ഥിരീകരിക്കുക', identifier: 'ഇമെയിൽ അല്ലെങ്കിൽ മൊബൈൽ നമ്പർ', password: 'പാസ്‌വേഡ്', voterLogin: 'വോട്ടർ ലോഗിൻ', verifyContinue: 'സ്ഥിരീകരിച്ച് തുടരുക', otpLabel: 'ആറ് അക്ക സ്ഥിരീകരണ കോഡ്' },
    dashboard: { title: 'വോട്ടർ ഡാഷ്ബോർഡ്', chooseCandidate: 'സ്ഥാനാർത്ഥിയെ തിരഞ്ഞെടുക്കുക', viewResults: 'ഫലങ്ങൾ കാണുക', faceSecurity: 'മുഖ സുരക്ഷ' },
    accessibility: { voiceGuidance: 'ശബ്ദ മാർഗനിർദേശം', largerText: 'വലിയ അക്ഷരങ്ങൾ', screenReader: 'സ്ക്രീൻ റീഡർ പിന്തുണ' },
  },
};

function readNestedValue(object, dottedKey) {
  return dottedKey.split('.').reduce(
    (value, key) => value && Object.prototype.hasOwnProperty.call(value, key) ? value[key] : undefined,
    object
  );
}

function applyParameters(value, parameters) {
  if (typeof value !== 'string' || !parameters) return value;
  return Object.entries(parameters).reduce(
    (text, [key, replacement]) => text.replaceAll(`{${key}}`, String(replacement)),
    value
  );
}

const SecureVoteI18nContext = createContext(null);

export function SecureVoteI18nProvider({ children }) {
  const [language, setLanguageState] = useState('en');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((savedLanguage) => {
        if (!mounted) return;
        if (SUPPORTED_LANGUAGES.some((item) => item.code === savedLanguage)) {
          setLanguageState(savedLanguage);
        }
      })
      .finally(() => { if (mounted) setReady(true); });
    return () => { mounted = false; };
  }, []);

  async function setLanguage(nextLanguage) {
    if (!SUPPORTED_LANGUAGES.some((item) => item.code === nextLanguage)) {
      throw new Error('Unsupported SecureVote language.');
    }
    setLanguageState(nextLanguage);
    await AsyncStorage.setItem(STORAGE_KEY, nextLanguage);
  }

  const languageInfo = SUPPORTED_LANGUAGES.find((item) => item.code === language)
    || SUPPORTED_LANGUAGES[0];

  function t(key, parameters = null) {
    const localized = readNestedValue(translations[language], key);
    const fallback = readNestedValue(translations.en, key);
    return applyParameters(localized ?? fallback ?? key, parameters);
  }

  const contextValue = useMemo(() => ({
    language, languageInfo, languages: SUPPORTED_LANGUAGES, ready, setLanguage, t,
  }), [language, languageInfo, ready]);

  return (
    <SecureVoteI18nContext.Provider value={contextValue}>
      {children}
    </SecureVoteI18nContext.Provider>
  );
}

export function useSecureVoteI18n() {
  const value = useContext(SecureVoteI18nContext);
  if (!value) throw new Error('useSecureVoteI18n must be used inside SecureVoteI18nProvider.');
  return value;
}
