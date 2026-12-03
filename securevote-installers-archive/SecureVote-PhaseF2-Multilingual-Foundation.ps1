[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$project = 'C:\dev\voting-app'
$appPath = Join-Path $project 'App.js'
$i18nDir = Join-Path $project 'src\i18n'
$i18nPath = Join-Path $i18nDir 'SecureVoteI18n.js'
$backupRoot = 'C:\dev\securevote-backups'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $backupRoot "phase-f2-i18n-foundation-$stamp"

if (-not (Test-Path -LiteralPath $appPath -PathType Leaf)) {
  throw "SecureVote App.js was not found at $appPath"
}

New-Item -ItemType Directory -Path $backup -Force | Out-Null
Copy-Item -LiteralPath $appPath -Destination $backup -Force

if (Test-Path -LiteralPath $i18nPath -PathType Leaf) {
  Copy-Item -LiteralPath $i18nPath -Destination $backup -Force
}

New-Item -ItemType Directory -Path $i18nDir -Force | Out-Null

Write-Host "Backup created at: $backup"
Write-Host "Installing SecureVote Phase F2 multilingual foundation..."

$i18nSource = @'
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
    nativeLabel: 'हिन्दी',
    direction: 'ltr',
  },
  {
    code: 'kn',
    label: 'Kannada',
    nativeLabel: 'ಕನ್ನಡ',
    direction: 'ltr',
  },
  {
    code: 'ur',
    label: 'Urdu',
    nativeLabel: 'اردو',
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
      verifyYou: 'Verify it’s you',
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
      chooseLanguage: 'भाषा चुनें',
      accessibility: 'सुलभता',
      helpAccessibility: 'सहायता और सुलभता',
      continue: 'जारी रखें',
      cancel: 'रद्द करें',
      back: 'वापस',
      close: 'बंद करें',
      signOut: 'साइन आउट',
      loading: 'लोड हो रहा है...',
    },
    landing: {
      title: 'सुरक्षित मतदान अब आसान',
      subtitle:
        'अपनी पहचान सत्यापित करें, निजी रूप से मतदान करें और सुरक्षित सत्यापन रसीद प्राप्त करें।',
      voterLogin: 'मतदाता लॉगिन',
      newRegistration: 'नया मतदाता पंजीकरण',
    },
    login: {
      welcomeBack: 'फिर से स्वागत है',
      verifyYou: 'अपनी पहचान सत्यापित करें',
      identifier: 'ईमेल या मोबाइल नंबर',
      password: 'पासवर्ड',
      voterLogin: 'मतदाता लॉगिन',
      verifyContinue: 'सत्यापित करें और जारी रखें',
      otpLabel: 'छह अंकों का सत्यापन कोड',
    },
    dashboard: {
      title: 'मतदाता डैशबोर्ड',
      chooseCandidate: 'उम्मीदवार चुनें',
      viewResults: 'परिणाम देखें',
      faceSecurity: 'चेहरा सुरक्षा',
    },
    accessibility: {
      voiceGuidance: 'आवाज़ मार्गदर्शन',
      largerText: 'बड़ा पाठ',
      screenReader: 'स्क्रीन-रीडर सहायता',
    },
  },

  kn: {
    common: {
      appName: 'SecureVote',
      chooseLanguage: 'ಭಾಷೆ ಆಯ್ಕೆಮಾಡಿ',
      accessibility: 'ಪ್ರವೇಶ ಸೌಲಭ್ಯ',
      helpAccessibility: 'ಸಹಾಯ ಮತ್ತು ಪ್ರವೇಶ ಸೌಲಭ್ಯ',
      continue: 'ಮುಂದುವರಿಸಿ',
      cancel: 'ರದ್ದುಮಾಡಿ',
      back: 'ಹಿಂದೆ',
      close: 'ಮುಚ್ಚಿ',
      signOut: 'ಸೈನ್ ಔಟ್',
      loading: 'ಲೋಡ್ ಆಗುತ್ತಿದೆ...',
    },
    landing: {
      title: 'ಸುರಕ್ಷಿತ ಮತದಾನ ಈಗ ಸರಳ',
      subtitle:
        'ನಿಮ್ಮ ಗುರುತನ್ನು ಪರಿಶೀಲಿಸಿ, ಗೌಪ್ಯವಾಗಿ ಮತ ಚಲಾಯಿಸಿ ಮತ್ತು ಸುರಕ್ಷಿತ ಪರಿಶೀಲನಾ ರಸೀದಿ ಪಡೆಯಿರಿ.',
      voterLogin: 'ಮತದಾರ ಲಾಗಿನ್',
      newRegistration: 'ಹೊಸ ಮತದಾರ ನೋಂದಣಿ',
    },
    login: {
      welcomeBack: 'ಮತ್ತೆ ಸ್ವಾಗತ',
      verifyYou: 'ನಿಮ್ಮ ಗುರುತನ್ನು ಪರಿಶೀಲಿಸಿ',
      identifier: 'ಇಮೇಲ್ ಅಥವಾ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
      password: 'ಪಾಸ್‌ವರ್ಡ್',
      voterLogin: 'ಮತದಾರ ಲಾಗಿನ್',
      verifyContinue: 'ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಮುಂದುವರಿಸಿ',
      otpLabel: 'ಆರು ಅಂಕೆಯ ಪರಿಶೀಲನಾ ಕೋಡ್',
    },
    dashboard: {
      title: 'ಮತದಾರ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
      chooseCandidate: 'ಅಭ್ಯರ್ಥಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ',
      viewResults: 'ಫಲಿತಾಂಶ ನೋಡಿ',
      faceSecurity: 'ಮುಖ ಸುರಕ್ಷತೆ',
    },
    accessibility: {
      voiceGuidance: 'ಧ್ವನಿ ಮಾರ್ಗದರ್ಶನ',
      largerText: 'ದೊಡ್ಡ ಪಠ್ಯ',
      screenReader: 'ಸ್ಕ್ರೀನ್-ರೀಡರ್ ಸಹಾಯ',
    },
  },

  ur: {
    common: {
      appName: 'SecureVote',
      chooseLanguage: 'زبان منتخب کریں',
      accessibility: 'رسائی',
      helpAccessibility: 'مدد اور رسائی',
      continue: 'جاری رکھیں',
      cancel: 'منسوخ کریں',
      back: 'واپس',
      close: 'بند کریں',
      signOut: 'سائن آؤٹ',
      loading: 'لوڈ ہو رہا ہے...',
    },
    landing: {
      title: 'محفوظ ووٹنگ اب آسان',
      subtitle:
        'اپنی شناخت کی تصدیق کریں، رازداری کے ساتھ ووٹ دیں اور محفوظ تصدیقی رسید حاصل کریں۔',
      voterLogin: 'ووٹر لاگ اِن',
      newRegistration: 'نیا ووٹر رجسٹریشن',
    },
    login: {
      welcomeBack: 'دوبارہ خوش آمدید',
      verifyYou: 'اپنی شناخت کی تصدیق کریں',
      identifier: 'ای میل یا موبائل نمبر',
      password: 'پاس ورڈ',
      voterLogin: 'ووٹر لاگ اِن',
      verifyContinue: 'تصدیق کریں اور جاری رکھیں',
      otpLabel: 'چھ ہندسوں کا تصدیقی کوڈ',
    },
    dashboard: {
      title: 'ووٹر ڈیش بورڈ',
      chooseCandidate: 'امیدوار منتخب کریں',
      viewResults: 'نتائج دیکھیں',
      faceSecurity: 'چہرہ سکیورٹی',
    },
    accessibility: {
      voiceGuidance: 'آواز کی رہنمائی',
      largerText: 'بڑا متن',
      screenReader: 'اسکرین ریڈر معاونت',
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
'@

Set-Content `
  -LiteralPath $i18nPath `
  -Value $i18nSource `
  -Encoding UTF8

$app = Get-Content -LiteralPath $appPath -Raw

if (
  $app -notmatch
  "SecureVoteI18nProvider"
) {
  $importMarker = @'
import AdminBlockchainScreen from
  './src/screens/AdminBlockchainScreen';
'@

  $importReplacement = @'
import AdminBlockchainScreen from
  './src/screens/AdminBlockchainScreen';

import {
  SecureVoteI18nProvider,
} from './src/i18n/SecureVoteI18n';
'@

  if (-not $app.Contains($importMarker)) {
    throw 'Could not locate App.js import insertion point.'
  }

  $app = $app.Replace(
    $importMarker,
    $importReplacement
  )

  $returnMarker = @'
export default function App() {
  return (
    <NavigationContainer theme={navigationTheme}>
'@

  $returnReplacement = @'
export default function App() {
  return (
    <SecureVoteI18nProvider>
      <NavigationContainer theme={navigationTheme}>
'@

  if (-not $app.Contains($returnMarker)) {
    throw 'Could not locate App.js provider opening insertion point.'
  }

  $app = $app.Replace(
    $returnMarker,
    $returnReplacement
  )

  $closeMarker = @'
    </NavigationContainer>
  );
}
'@

  $closeReplacement = @'
      </NavigationContainer>
    </SecureVoteI18nProvider>
  );
}
'@

  if (-not $app.Contains($closeMarker)) {
    throw 'Could not locate App.js provider closing insertion point.'
  }

  $app = $app.Replace(
    $closeMarker,
    $closeReplacement
  )

  Set-Content `
    -LiteralPath $appPath `
    -Value $app `
    -Encoding UTF8
}

Write-Host ''
Write-Host 'Checking Phase F2 markers...' -ForegroundColor Cyan

$appUpdated = Get-Content -LiteralPath $appPath -Raw
$i18nUpdated = Get-Content -LiteralPath $i18nPath -Raw

$markers = @(
  'SecureVoteI18nProvider',
  'securevote_language_v1',
  "code: 'en'",
  "code: 'hi'",
  "code: 'kn'",
  "code: 'ur'",
  'useSecureVoteI18n'
)

foreach ($marker in $markers) {
  if (
    -not $appUpdated.Contains($marker) -and
    -not $i18nUpdated.Contains($marker)
  ) {
    throw "Phase F2 marker missing: $marker"
  }
}

Write-Host 'Phase F2 markers verified.'

Push-Location $project

try {
  Write-Host ''
  Write-Host 'Running Expo Doctor...' -ForegroundColor Cyan

  npx expo-doctor

  if ($LASTEXITCODE -ne 0) {
    throw 'Expo Doctor failed.'
  }

  $exportDir =
    Join-Path $project 'dist-phase-f2-i18n-foundation-check'

  if (Test-Path -LiteralPath $exportDir) {
    Remove-Item -LiteralPath $exportDir -Recurse -Force
  }

  Write-Host ''
  Write-Host 'Compiling SecureVote web frontend...' -ForegroundColor Cyan

  npx expo export `
    --platform web `
    --output-dir dist-phase-f2-i18n-foundation-check

  if ($LASTEXITCODE -ne 0) {
    throw 'Expo web export failed.'
  }
}
finally {
  Pop-Location
}

Write-Host ''
Write-Host 'SecureVote Phase F2 multilingual foundation installed successfully.' -ForegroundColor Green
Write-Host 'Supported language codes: en, hi, kn, ur'
Write-Host 'Language persistence via AsyncStorage: True'
Write-Host 'English fallback for missing translations: True'
Write-Host 'Current visible UI changed automatically: False'
Write-Host 'OTP / face / voting / blockchain logic changed: False'
Write-Host ''
Write-Host 'Next: Phase F3 will connect the language selector and translate the voter-facing screens one by one.'
