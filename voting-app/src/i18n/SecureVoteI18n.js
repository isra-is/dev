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
  { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்', direction: 'ltr' },
  { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు', direction: 'ltr' },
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
  ta: {
    common: {
      appName: 'SecureVote', chooseLanguage: 'மொழியைத் தேர்ந்தெடுக்கவும்', selectLanguage: 'மொழியைத் தேர்ந்தெடுக்கவும்',
      accessibility: 'அணுகல்தன்மை', helpAccessibility: 'உதவி மற்றும் அணுகல்தன்மை', continue: 'தொடரவும்',
      cancel: 'ரத்து செய்யவும்', back: 'திரும்பு', close: 'மூடு', signOut: 'வெளியேறு', loading: 'ஏற்றுகிறது...',
    },
    landing: {
      title: 'பாதுகாப்பான வாக்களிப்பு இப்போது எளிது',
      subtitle: 'உங்கள் அடையாளத்தைச் சரிபார்த்து, தனிப்பட்ட முறையில் வாக்களித்து, பாதுகாப்பான சரிபார்ப்பு ரசீதைப் பெறுங்கள்.',
      voterLogin: 'வாக்காளர் உள்நுழைவு', newRegistration: 'புதிய வாக்காளர் பதிவு',
      assuranceOne: 'தகுதியான ஒரு வாக்காளர், ஒரு வாக்கு',
      assurancePrivacy: 'அடையாளம் வாக்குத் தேர்விலிருந்து தனியாக வைக்கப்படுகிறது',
      assuranceIntegrity: 'பதிவு மாற்றத்திலிருந்து பாதுகாக்கப்படுகிறது',
      heroAccessibility: 'சரிபார்க்கப்பட்ட வாக்குச்சீட்டுடன் பாதுகாப்பான வாக்குப்பெட்டி',
      accessibilityMessage: 'குரல் வழிகாட்டுதல், திரை வாசிப்பான் ஆதரவு மற்றும் பெரிய எழுத்துக் கட்டுப்பாடுகள் இங்கே சேர்க்கப்படும்.',
      helpMessage: 'SecureVote இந்தப் பகுதியில் படிப்படியான வாக்களிப்பு வழிமுறைகளையும் அணுகல் ஆதரவையும் வழங்கும்.',
      footer: 'கல்வி மாதிரி — இந்தியத் தேர்தல் ஆணையத்துடன் தொடர்புடையது அல்ல.',
    },
    login: { welcomeBack: 'மீண்டும் வரவேற்கிறோம்', verifyYou: 'உங்கள் அடையாளத்தைச் சரிபார்க்கவும்', identifier: 'மின்னஞ்சல் அல்லது கைப்பேசி எண்', password: 'கடவுச்சொல்', voterLogin: 'வாக்காளர் உள்நுழைவு', verifyContinue: 'சரிபார்த்து தொடரவும்', otpLabel: 'ஆறு இலக்க சரிபார்ப்புக் குறியீடு' },
    dashboard: { title: 'வாக்காளர் முகப்புப் பலகை', chooseCandidate: 'வேட்பாளரைத் தேர்ந்தெடுக்கவும்', viewResults: 'முடிவுகளைப் பார்க்கவும்', faceSecurity: 'முகப் பாதுகாப்பு' },
    accessibility: { voiceGuidance: 'குரல் வழிகாட்டுதல்', largerText: 'பெரிய எழுத்து', screenReader: 'திரை வாசிப்பான் ஆதரவு' },
  },
  te: {
    common: {
      appName: 'SecureVote', chooseLanguage: 'భాషను ఎంచుకోండి', selectLanguage: 'భాషను ఎంచుకోండి',
      accessibility: 'ప్రాప్యత', helpAccessibility: 'సహాయం మరియు ప్రాప్యత', continue: 'కొనసాగించండి',
      cancel: 'రద్దు చేయండి', back: 'వెనుకకు', close: 'మూసివేయండి', signOut: 'సైన్ అవుట్', loading: 'లోడ్ అవుతోంది...',
    },
    landing: {
      title: 'సురక్షిత ఓటింగ్ ఇప్పుడు సులభం',
      subtitle: 'మీ గుర్తింపును ధృవీకరించండి, గోప్యంగా ఓటు వేయండి మరియు సురక్షిత ధృవీకరణ రసీదును పొందండి.',
      voterLogin: 'ఓటరు లాగిన్', newRegistration: 'కొత్త ఓటరు నమోదు',
      assuranceOne: 'అర్హత గల ఒక ఓటరుకు ఒక ఓటు',
      assurancePrivacy: 'గుర్తింపు సమాచారాన్ని ఓటు ఎంపిక నుండి వేరుగా ఉంచుతాము',
      assuranceIntegrity: 'రికార్డు మార్పుల నుంచి రక్షణ',
      heroAccessibility: 'ధృవీకరించిన బ్యాలెట్‌తో సురక్షిత బ్యాలెట్ పెట్టె',
      accessibilityMessage: 'వాయిస్ మార్గదర్శనం, స్క్రీన్ రీడర్ మద్దతు మరియు పెద్ద అక్షరాల నియంత్రణలు ఇక్కడ జోడించబడతాయి.',
      helpMessage: 'SecureVote ఈ విభాగంలో దశలవారీ ఓటింగ్ సూచనలు మరియు ప్రాప్యత మద్దతును అందిస్తుంది.',
      footer: 'విద్యా నమూనా — భారత ఎన్నికల సంఘంతో అనుబంధం లేదు.',
    },
    login: { welcomeBack: 'తిరిగి స్వాగతం', verifyYou: 'మీ గుర్తింపును ధృవీకరించండి', identifier: 'ఇమెయిల్ లేదా మొబైల్ నంబర్', password: 'పాస్‌వర్డ్', voterLogin: 'ఓటరు లాగిన్', verifyContinue: 'ధృవీకరించి కొనసాగించండి', otpLabel: 'ఆరు అంకెల ధృవీకరణ కోడ్' },
    dashboard: { title: 'ఓటరు డ్యాష్‌బోర్డ్', chooseCandidate: 'అభ్యర్థిని ఎంచుకోండి', viewResults: 'ఫలితాలను చూడండి', faceSecurity: 'ముఖ భద్రత' },
    accessibility: { voiceGuidance: 'వాయిస్ మార్గదర్శనం', largerText: 'పెద్ద అక్షరాలు', screenReader: 'స్క్రీన్ రీడర్ మద్దతు' },
  },
};
const registrationTranslations = {
  en: {
    identity: 'Identity',
    fullName: 'Full name',
    fullNamePlaceholder: 'Enter your full name',
    dateOfBirth: 'Date of birth',
    voterId: 'Voter ID',
  },
  kn: {
    identity: 'ಗುರುತು',
    fullName: 'ಪೂರ್ಣ ಹೆಸರು',
    fullNamePlaceholder: 'ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರನ್ನು ನಮೂದಿಸಿ',
    dateOfBirth: 'ಜನ್ಮ ದಿನಾಂಕ',
    voterId: 'ಮತದಾರರ ಗುರುತಿನ ಸಂಖ್ಯೆ',
  },
  ur: {
    identity: 'شناخت',
    fullName: 'پورا نام',
    fullNamePlaceholder: 'اپنا پورا نام درج کریں',
    dateOfBirth: 'تاریخ پیدائش',
    voterId: 'ووٹر شناختی نمبر',
  },
  hi: {
    identity: 'पहचान',
    fullName: 'पूरा नाम',
    fullNamePlaceholder: 'अपना पूरा नाम दर्ज करें',
    dateOfBirth: 'जन्म तिथि',
    voterId: 'मतदाता पहचान संख्या',
  },
  ml: {
    identity: 'തിരിച്ചറിയൽ',
    fullName: 'പൂർണ്ണ പേര്',
    fullNamePlaceholder: 'നിങ്ങളുടെ പൂർണ്ണ പേര് നൽകുക',
    dateOfBirth: 'ജനനത്തീയതി',
    voterId: 'വോട്ടർ തിരിച്ചറിയൽ നമ്പർ',
  },
  ta: {
    identity: 'அடையாளம்',
    fullName: 'முழுப் பெயர்',
    fullNamePlaceholder: 'உங்கள் முழுப் பெயரை உள்ளிடவும்',
    dateOfBirth: 'பிறந்த தேதி',
    voterId: 'வாக்காளர் அடையாள எண்',
  },
  te: {
    identity: 'గుర్తింపు',
    fullName: 'పూర్తి పేరు',
    fullNamePlaceholder: 'మీ పూర్తి పేరు నమోదు చేయండి',
    dateOfBirth: 'పుట్టిన తేదీ',
    voterId: 'ఓటరు గుర్తింపు సంఖ్య',
  },
};

for (const [code, registration] of Object.entries(
  registrationTranslations
)) {
  translations[code].registration = registration;
}
const registrationFieldTranslations = {
  en: {
    contact: 'Contact',
    mobileNumber: 'Mobile number',
    mobilePlaceholder: '10-digit mobile number',
    emailOptional: 'Email address (optional)',
    location: 'Location',
    state: 'State or Union Territory',
    statePlaceholder: 'Enter your State or UT',
    constituency: 'Constituency',
    constituencyPlaceholder: 'Enter your constituency',
    security: 'Security',
    createPassword: 'Create password',
    passwordPlaceholder: 'Enter a strong password',
    confirmPassword: 'Confirm password',
    confirmPlaceholder: 'Re-enter your password',
  },
  kn: {
    contact: 'ಸಂಪರ್ಕ',
    mobileNumber: 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
    mobilePlaceholder: '10 ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
    emailOptional: 'ಇಮೇಲ್ ವಿಳಾಸ (ಐಚ್ಛಿಕ)',
    location: 'ಸ್ಥಳ',
    state: 'ರಾಜ್ಯ ಅಥವಾ ಕೇಂದ್ರಾಡಳಿತ ಪ್ರದೇಶ',
    statePlaceholder: 'ನಿಮ್ಮ ರಾಜ್ಯ ಅಥವಾ ಕೇಂದ್ರಾಡಳಿತ ಪ್ರದೇಶವನ್ನು ನಮೂದಿಸಿ',
    constituency: 'ಮತಕ್ಷೇತ್ರ',
    constituencyPlaceholder: 'ನಿಮ್ಮ ಮತಕ್ಷೇತ್ರವನ್ನು ನಮೂದಿಸಿ',
    security: 'ಭದ್ರತೆ',
    createPassword: 'ಪಾಸ್‌ವರ್ಡ್ ರಚಿಸಿ',
    passwordPlaceholder: 'ಬಲವಾದ ಪಾಸ್‌ವರ್ಡ್ ನಮೂದಿಸಿ',
    confirmPassword: 'ಪಾಸ್‌ವರ್ಡ್ ದೃಢೀಕರಿಸಿ',
    confirmPlaceholder: 'ನಿಮ್ಮ ಪಾಸ್‌ವರ್ಡ್ ಮತ್ತೆ ನಮೂದಿಸಿ',
  },
  ur: {
    contact: 'رابطہ',
    mobileNumber: 'موبائل نمبر',
    mobilePlaceholder: '10 ہندسوں کا موبائل نمبر',
    emailOptional: 'ای میل پتہ (اختیاری)',
    location: 'مقام',
    state: 'ریاست یا مرکز کے زیر انتظام علاقہ',
    statePlaceholder: 'اپنی ریاست یا مرکز کے زیر انتظام علاقہ درج کریں',
    constituency: 'انتخابی حلقہ',
    constituencyPlaceholder: 'اپنا انتخابی حلقہ درج کریں',
    security: 'سیکیورٹی',
    createPassword: 'پاس ورڈ بنائیں',
    passwordPlaceholder: 'مضبوط پاس ورڈ درج کریں',
    confirmPassword: 'پاس ورڈ کی تصدیق کریں',
    confirmPlaceholder: 'اپنا پاس ورڈ دوبارہ درج کریں',
  },
  hi: {
    contact: 'संपर्क',
    mobileNumber: 'मोबाइल नंबर',
    mobilePlaceholder: '10 अंकों का मोबाइल नंबर',
    emailOptional: 'ईमेल पता (वैकल्पिक)',
    location: 'स्थान',
    state: 'राज्य या केंद्र शासित प्रदेश',
    statePlaceholder: 'अपना राज्य या केंद्र शासित प्रदेश दर्ज करें',
    constituency: 'निर्वाचन क्षेत्र',
    constituencyPlaceholder: 'अपना निर्वाचन क्षेत्र दर्ज करें',
    security: 'सुरक्षा',
    createPassword: 'पासवर्ड बनाएँ',
    passwordPlaceholder: 'मज़बूत पासवर्ड दर्ज करें',
    confirmPassword: 'पासवर्ड की पुष्टि करें',
    confirmPlaceholder: 'अपना पासवर्ड दोबारा दर्ज करें',
  },
  ml: {
    contact: 'ബന്ധപ്പെടാനുള്ള വിവരങ്ങൾ',
    mobileNumber: 'മൊബൈൽ നമ്പർ',
    mobilePlaceholder: '10 അക്ക മൊബൈൽ നമ്പർ',
    emailOptional: 'ഇമെയിൽ വിലാസം (ഐച്ഛികം)',
    location: 'സ്ഥലം',
    state: 'സംസ്ഥാനം അല്ലെങ്കിൽ കേന്ദ്രഭരണ പ്രദേശം',
    statePlaceholder: 'നിങ്ങളുടെ സംസ്ഥാനമോ കേന്ദ്രഭരണ പ്രദേശമോ നൽകുക',
    constituency: 'നിയോജകമണ്ഡലം',
    constituencyPlaceholder: 'നിങ്ങളുടെ നിയോജകമണ്ഡലം നൽകുക',
    security: 'സുരക്ഷ',
    createPassword: 'പാസ്‌വേഡ് സൃഷ്ടിക്കുക',
    passwordPlaceholder: 'ശക്തമായ പാസ്‌വേഡ് നൽകുക',
    confirmPassword: 'പാസ്‌വേഡ് സ്ഥിരീകരിക്കുക',
    confirmPlaceholder: 'നിങ്ങളുടെ പാസ്‌വേഡ് വീണ്ടും നൽകുക',
  },
  ta: {
    contact: 'தொடர்பு',
    mobileNumber: 'கைப்பேசி எண்',
    mobilePlaceholder: '10 இலக்க கைப்பேசி எண்',
    emailOptional: 'மின்னஞ்சல் முகவரி (விருப்பத்தேர்வு)',
    location: 'இருப்பிடம்',
    state: 'மாநிலம் அல்லது ஒன்றியப் பிரதேசம்',
    statePlaceholder: 'உங்கள் மாநிலம் அல்லது ஒன்றியப் பிரதேசத்தை உள்ளிடவும்',
    constituency: 'தொகுதி',
    constituencyPlaceholder: 'உங்கள் தொகுதியை உள்ளிடவும்',
    security: 'பாதுகாப்பு',
    createPassword: 'கடவுச்சொல்லை உருவாக்கவும்',
    passwordPlaceholder: 'வலுவான கடவுச்சொல்லை உள்ளிடவும்',
    confirmPassword: 'கடவுச்சொல்லை உறுதிப்படுத்தவும்',
    confirmPlaceholder: 'உங்கள் கடவுச்சொல்லை மீண்டும் உள்ளிடவும்',
  },
  te: {
    contact: 'సంప్రదింపు',
    mobileNumber: 'మొబైల్ నంబర్',
    mobilePlaceholder: '10 అంకెల మొబైల్ నంబర్',
    emailOptional: 'ఇమెయిల్ చిరునామా (ఐచ్ఛికం)',
    location: 'ప్రాంతం',
    state: 'రాష్ట్రం లేదా కేంద్రపాలిత ప్రాంతం',
    statePlaceholder: 'మీ రాష్ట్రం లేదా కేంద్రపాలిత ప్రాంతాన్ని నమోదు చేయండి',
    constituency: 'నియోజకవర్గం',
    constituencyPlaceholder: 'మీ నియోజకవర్గాన్ని నమోదు చేయండి',
    security: 'భద్రత',
    createPassword: 'పాస్‌వర్డ్ సృష్టించండి',
    passwordPlaceholder: 'బలమైన పాస్‌వర్డ్ నమోదు చేయండి',
    confirmPassword: 'పాస్‌వర్డ్ నిర్ధారించండి',
    confirmPlaceholder: 'మీ పాస్‌వర్డ్ మళ్లీ నమోదు చేయండి',
  },
};

for (const [code, fields] of Object.entries(
  registrationFieldTranslations
)) {
  Object.assign(translations[code].registration, fields);
}
const registrationActionTranslations = {
  en: {
    review: 'Review',
    reviewRegistration: 'Review registration',
    submitRegistration: 'Submit registration',
    editDetails: 'Edit details',
    alreadyRegistered: 'Already registered? Log in',
  },
  kn: {
    review: 'ಪರಿಶೀಲನೆ',
    reviewRegistration: 'ನೋಂದಣಿಯನ್ನು ಪರಿಶೀಲಿಸಿ',
    submitRegistration: 'ನೋಂದಣಿಯನ್ನು ಸಲ್ಲಿಸಿ',
    editDetails: 'ವಿವರಗಳನ್ನು ತಿದ್ದಿ',
    alreadyRegistered: 'ಈಗಾಗಲೇ ನೋಂದಾಯಿಸಿದ್ದೀರಾ? ಲಾಗಿನ್ ಮಾಡಿ',
  },
  ur: {
    review: 'جائزہ',
    reviewRegistration: 'رجسٹریشن کا جائزہ لیں',
    submitRegistration: 'رجسٹریشن جمع کریں',
    editDetails: 'تفصیلات میں ترمیم کریں',
    alreadyRegistered: 'پہلے سے رجسٹرڈ ہیں؟ لاگ اِن کریں',
  },
  hi: {
    review: 'समीक्षा',
    reviewRegistration: 'पंजीकरण की समीक्षा करें',
    submitRegistration: 'पंजीकरण जमा करें',
    editDetails: 'विवरण बदलें',
    alreadyRegistered: 'पहले से पंजीकृत हैं? लॉगिन करें',
  },
  ml: {
    review: 'അവലോകനം',
    reviewRegistration: 'രജിസ്ട്രേഷൻ പരിശോധിക്കുക',
    submitRegistration: 'രജിസ്ട്രേഷൻ സമർപ്പിക്കുക',
    editDetails: 'വിവരങ്ങൾ തിരുത്തുക',
    alreadyRegistered: 'ഇതിനകം രജിസ്റ്റർ ചെയ്തിട്ടുണ്ടോ? ലോഗിൻ ചെയ്യുക',
  },
  ta: {
    review: 'மீளாய்வு',
    reviewRegistration: 'பதிவைச் சரிபார்க்கவும்',
    submitRegistration: 'பதிவைச் சமர்ப்பிக்கவும்',
    editDetails: 'விவரங்களைத் திருத்தவும்',
    alreadyRegistered: 'ஏற்கனவே பதிவு செய்துள்ளீர்களா? உள்நுழையவும்',
  },
  te: {
    review: 'సమీక్ష',
    reviewRegistration: 'నమోదు వివరాలను సమీక్షించండి',
    submitRegistration: 'నమోదు వివరాలను సమర్పించండి',
    editDetails: 'వివరాలను సవరించండి',
    alreadyRegistered: 'ఇప్పటికే నమోదు చేసుకున్నారా? లాగిన్ అవ్వండి',
  },
};

for (const [code, actions] of Object.entries(
  registrationActionTranslations
)) {
  Object.assign(translations[code].registration, actions);
}
const registrationInstructionTranslations = {
  en: {
    formSubtitle: 'Complete all sections below.',
    reviewSubtitle: 'Check each detail before creating your SecureVote account.',
    consent: 'I understand how my voter details will be used.',
  },
  kn: {
    formSubtitle: 'ಕೆಳಗಿನ ಎಲ್ಲಾ ವಿಭಾಗಗಳನ್ನು ಪೂರ್ಣಗೊಳಿಸಿ.',
    reviewSubtitle: 'ನಿಮ್ಮ SecureVote ಖಾತೆಯನ್ನು ರಚಿಸುವ ಮೊದಲು ಪ್ರತಿ ವಿವರವನ್ನು ಪರಿಶೀಲಿಸಿ.',
    consent: 'ನನ್ನ ಮತದಾರರ ವಿವರಗಳನ್ನು ಹೇಗೆ ಬಳಸಲಾಗುತ್ತದೆ ಎಂಬುದನ್ನು ನಾನು ಅರ್ಥಮಾಡಿಕೊಂಡಿದ್ದೇನೆ.',
  },
  ur: {
    formSubtitle: 'نیچے دیے گئے تمام حصے مکمل کریں۔',
    reviewSubtitle: 'اپنا SecureVote اکاؤنٹ بنانے سے پہلے ہر تفصیل چیک کریں۔',
    consent: 'میں سمجھتا/سمجھتی ہوں کہ میری ووٹر تفصیلات کیسے استعمال ہوں گی۔',
  },
  hi: {
    formSubtitle: 'नीचे दिए गए सभी अनुभाग भरें।',
    reviewSubtitle: 'अपना SecureVote खाता बनाने से पहले हर विवरण जाँचें।',
    consent: 'मैं समझता/समझती हूँ कि मेरे मतदाता विवरणों का उपयोग कैसे किया जाएगा।',
  },
  ml: {
    formSubtitle: 'താഴെയുള്ള എല്ലാ വിഭാഗങ്ങളും പൂരിപ്പിക്കുക.',
    reviewSubtitle: 'നിങ്ങളുടെ SecureVote അക്കൗണ്ട് സൃഷ്ടിക്കുന്നതിന് മുമ്പ് ഓരോ വിവരവും പരിശോധിക്കുക.',
    consent: 'എന്റെ വോട്ടർ വിവരങ്ങൾ എങ്ങനെ ഉപയോഗിക്കുമെന്ന് ഞാൻ മനസ്സിലാക്കുന്നു.',
  },
  ta: {
    formSubtitle: 'கீழே உள்ள அனைத்துப் பகுதிகளையும் நிரப்பவும்.',
    reviewSubtitle: 'உங்கள் SecureVote கணக்கை உருவாக்கும் முன் ஒவ்வொரு விவரத்தையும் சரிபார்க்கவும்.',
    consent: 'எனது வாக்காளர் விவரங்கள் எவ்வாறு பயன்படுத்தப்படும் என்பதைப் புரிந்துகொள்கிறேன்.',
  },
  te: {
    formSubtitle: 'కింద ఉన్న అన్ని విభాగాలను పూరించండి.',
    reviewSubtitle: 'మీ SecureVote ఖాతాను సృష్టించే ముందు ప్రతి వివరాన్ని తనిఖీ చేయండి.',
    consent: 'నా ఓటరు వివరాలను ఎలా ఉపయోగిస్తారో నాకు అర్థమైంది.',
  },
};

for (const [code, instructions] of Object.entries(
  registrationInstructionTranslations
)) {
  Object.assign(translations[code].registration, instructions);
}
const registrationPasswordTranslations = {
  en: {
    passwordHelp: '12+ characters, including A–Z, a–z, a number and a symbol.',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
  },
  kn: {
    passwordHelp: 'ಕನಿಷ್ಠ 12 ಅಕ್ಷರಗಳು: A–Z, a–z, ಒಂದು ಸಂಖ್ಯೆ ಮತ್ತು ಒಂದು ಚಿಹ್ನೆ ಇರಲಿ.',
    showPassword: 'ಪಾಸ್‌ವರ್ಡ್ ತೋರಿಸಿ',
    hidePassword: 'ಪಾಸ್‌ವರ್ಡ್ ಮರೆಮಾಡಿ',
  },
  ur: {
    passwordHelp: 'کم از کم 12 حروف: A–Z، a–z، ایک عدد اور ایک علامت شامل کریں۔',
    showPassword: 'پاس ورڈ دکھائیں',
    hidePassword: 'پاس ورڈ چھپائیں',
  },
  hi: {
    passwordHelp: 'कम से कम 12 अक्षर: A–Z, a–z, एक अंक और एक चिह्न शामिल करें।',
    showPassword: 'पासवर्ड दिखाएँ',
    hidePassword: 'पासवर्ड छिपाएँ',
  },
  ml: {
    passwordHelp: 'കുറഞ്ഞത് 12 പ്രതീകങ്ങൾ: A–Z, a–z, ഒരു അക്കവും ഒരു ചിഹ്നവും ഉൾപ്പെടുത്തുക.',
    showPassword: 'പാസ്‌വേഡ് കാണിക്കുക',
    hidePassword: 'പാസ്‌വേഡ് മറയ്ക്കുക',
  },
  ta: {
    passwordHelp: 'குறைந்தது 12 எழுத்துகள்: A–Z, a–z, ஓர் எண் மற்றும் ஒரு குறியீடு இருக்க வேண்டும்.',
    showPassword: 'கடவுச்சொல்லைக் காட்டு',
    hidePassword: 'கடவுச்சொல்லை மறை',
  },
  te: {
    passwordHelp: 'కనీసం 12 అక్షరాలు: A–Z, a–z, ఒక అంకె మరియు ఒక చిహ్నం ఉండాలి.',
    showPassword: 'పాస్‌వర్డ్ చూపించండి',
    hidePassword: 'పాస్‌వర్డ్ దాచండి',
  },
};

for (const [code, passwordText] of Object.entries(
  registrationPasswordTranslations
)) {
  Object.assign(translations[code].registration, passwordText);
}
const registrationValidationTranslations = {
  en: {
    nameRequired: 'Enter your full name as shown on your voter record.',
    invalidDob: 'Enter a valid date of birth. Age must be between 18 and 120.',
    invalidVoterId: 'Enter a 10-character Voter ID in the format 4DM23IC024.',
    invalidMobile: 'Enter a valid 10-digit Indian mobile number.',
    invalidEmail: 'Enter a valid email address or leave it blank.',
    stateRequired: 'Enter your State or Union Territory.',
    constituencyRequired: 'Enter your constituency.',
    invalidPassword: 'Use at least 12 characters, including A–Z, a–z, a number and a symbol.',
    passwordMismatch: 'The two passwords do not match.',
    consentRequired: 'Please confirm that you understand how your voter details will be used.',
  },
  kn: {
    nameRequired: 'ನಿಮ್ಮ ಮತದಾರರ ದಾಖಲೆಯಲ್ಲಿರುವಂತೆ ಪೂರ್ಣ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.',
    invalidDob: 'ಸರಿಯಾದ ಜನ್ಮ ದಿನಾಂಕ ನಮೂದಿಸಿ. ವಯಸ್ಸು 18 ರಿಂದ 120ರ ನಡುವೆ ಇರಬೇಕು.',
    invalidVoterId: '4DM23IC024 ಮಾದರಿಯಲ್ಲಿ 10 ಅಕ್ಷರಗಳ ಮತದಾರರ ಗುರುತಿನ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ.',
    invalidMobile: 'ಸರಿಯಾದ 10 ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ.',
    invalidEmail: 'ಸರಿಯಾದ ಇಮೇಲ್ ವಿಳಾಸ ನಮೂದಿಸಿ ಅಥವಾ ಖಾಲಿ ಬಿಡಿ.',
    stateRequired: 'ನಿಮ್ಮ ರಾಜ್ಯ ಅಥವಾ ಕೇಂದ್ರಾಡಳಿತ ಪ್ರದೇಶವನ್ನು ನಮೂದಿಸಿ.',
    constituencyRequired: 'ನಿಮ್ಮ ಮತಕ್ಷೇತ್ರವನ್ನು ನಮೂದಿಸಿ.',
    invalidPassword: 'ಕನಿಷ್ಠ 12 ಅಕ್ಷರಗಳನ್ನು ಬಳಸಿ. A–Z, a–z, ಒಂದು ಸಂಖ್ಯೆ ಮತ್ತು ಒಂದು ಚಿಹ್ನೆ ಇರಲಿ.',
    passwordMismatch: 'ಎರಡೂ ಪಾಸ್‌ವರ್ಡ್‌ಗಳು ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ.',
    consentRequired: 'ನಿಮ್ಮ ಮತದಾರರ ವಿವರಗಳನ್ನು ಹೇಗೆ ಬಳಸಲಾಗುತ್ತದೆ ಎಂಬುದನ್ನು ಅರ್ಥಮಾಡಿಕೊಂಡಿರುವುದಾಗಿ ದೃಢೀಕರಿಸಿ.',
  },
  ur: {
    nameRequired: 'ووٹر ریکارڈ کے مطابق اپنا پورا نام درج کریں۔',
    invalidDob: 'درست تاریخ پیدائش درج کریں۔ عمر 18 سے 120 سال کے درمیان ہونی چاہیے۔',
    invalidVoterId: '4DM23IC024 کی شکل میں 10 حروف کا ووٹر شناختی نمبر درج کریں۔',
    invalidMobile: 'درست 10 ہندسوں کا بھارتی موبائل نمبر درج کریں۔',
    invalidEmail: 'درست ای میل پتہ درج کریں یا اسے خالی چھوڑ دیں۔',
    stateRequired: 'اپنی ریاست یا مرکز کے زیر انتظام علاقہ درج کریں۔',
    constituencyRequired: 'اپنا انتخابی حلقہ درج کریں۔',
    invalidPassword: 'کم از کم 12 حروف استعمال کریں، جن میں A–Z، a–z، ایک عدد اور ایک علامت شامل ہوں۔',
    passwordMismatch: 'دونوں پاس ورڈ ایک جیسے نہیں ہیں۔',
    consentRequired: 'تصدیق کریں کہ آپ سمجھتے ہیں کہ آپ کی ووٹر تفصیلات کیسے استعمال ہوں گی۔',
  },
  hi: {
    nameRequired: 'मतदाता रिकॉर्ड के अनुसार अपना पूरा नाम दर्ज करें।',
    invalidDob: 'सही जन्म तिथि दर्ज करें। आयु 18 से 120 वर्ष के बीच होनी चाहिए।',
    invalidVoterId: '4DM23IC024 के प्रारूप में 10 अक्षरों की मतदाता पहचान संख्या दर्ज करें।',
    invalidMobile: 'सही 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।',
    invalidEmail: 'सही ईमेल पता दर्ज करें या इसे खाली छोड़ दें।',
    stateRequired: 'अपना राज्य या केंद्र शासित प्रदेश दर्ज करें।',
    constituencyRequired: 'अपना निर्वाचन क्षेत्र दर्ज करें।',
    invalidPassword: 'कम से कम 12 अक्षर रखें, जिनमें A–Z, a–z, एक अंक और एक चिह्न शामिल हों।',
    passwordMismatch: 'दोनों पासवर्ड मेल नहीं खाते।',
    consentRequired: 'पुष्टि करें कि आप समझते हैं कि आपके मतदाता विवरणों का उपयोग कैसे किया जाएगा।',
  },
  ml: {
    nameRequired: 'വോട്ടർ രേഖയിലുള്ളതുപോലെ നിങ്ങളുടെ പൂർണ്ണ പേര് നൽകുക.',
    invalidDob: 'ശരിയായ ജനനത്തീയതി നൽകുക. പ്രായം 18നും 120നും ഇടയിലായിരിക്കണം.',
    invalidVoterId: '4DM23IC024 എന്ന മാതൃകയിൽ 10 പ്രതീകങ്ങളുള്ള വോട്ടർ തിരിച്ചറിയൽ നമ്പർ നൽകുക.',
    invalidMobile: 'ശരിയായ 10 അക്ക ഇന്ത്യൻ മൊബൈൽ നമ്പർ നൽകുക.',
    invalidEmail: 'ശരിയായ ഇമെയിൽ വിലാസം നൽകുക അല്ലെങ്കിൽ ഒഴിച്ചിടുക.',
    stateRequired: 'നിങ്ങളുടെ സംസ്ഥാനമോ കേന്ദ്രഭരണ പ്രദേശമോ നൽകുക.',
    constituencyRequired: 'നിങ്ങളുടെ നിയോജകമണ്ഡലം നൽകുക.',
    invalidPassword: 'കുറഞ്ഞത് 12 പ്രതീകങ്ങൾ ഉപയോഗിക്കുക. A–Z, a–z, ഒരു അക്കവും ഒരു ചിഹ്നവും ഉൾപ്പെടുത്തുക.',
    passwordMismatch: 'രണ്ട് പാസ്‌വേഡുകളും പൊരുത്തപ്പെടുന്നില്ല.',
    consentRequired: 'നിങ്ങളുടെ വോട്ടർ വിവരങ്ങൾ എങ്ങനെ ഉപയോഗിക്കുമെന്ന് മനസ്സിലാക്കിയതായി സ്ഥിരീകരിക്കുക.',
  },
  ta: {
    nameRequired: 'வாக்காளர் பதிவில் உள்ளபடி உங்கள் முழுப் பெயரை உள்ளிடவும்.',
    invalidDob: 'சரியான பிறந்த தேதியை உள்ளிடவும். வயது 18 முதல் 120 வரை இருக்க வேண்டும்.',
    invalidVoterId: '4DM23IC024 வடிவத்தில் 10 எழுத்துகள் கொண்ட வாக்காளர் அடையாள எண்ணை உள்ளிடவும்.',
    invalidMobile: 'சரியான 10 இலக்க இந்தியக் கைப்பேசி எண்ணை உள்ளிடவும்.',
    invalidEmail: 'சரியான மின்னஞ்சல் முகவரியை உள்ளிடவும் அல்லது காலியாக விடவும்.',
    stateRequired: 'உங்கள் மாநிலம் அல்லது ஒன்றியப் பிரதேசத்தை உள்ளிடவும்.',
    constituencyRequired: 'உங்கள் தொகுதியை உள்ளிடவும்.',
    invalidPassword: 'குறைந்தது 12 எழுத்துகள் பயன்படுத்தவும். A–Z, a–z, ஓர் எண் மற்றும் ஒரு குறியீடு இருக்க வேண்டும்.',
    passwordMismatch: 'இரண்டு கடவுச்சொற்களும் பொருந்தவில்லை.',
    consentRequired: 'உங்கள் வாக்காளர் விவரங்கள் எவ்வாறு பயன்படுத்தப்படும் என்பதைப் புரிந்துகொண்டதாக உறுதிப்படுத்தவும்.',
  },
  te: {
    nameRequired: 'ఓటరు రికార్డులో ఉన్నట్లుగా మీ పూర్తి పేరు నమోదు చేయండి.',
    invalidDob: 'సరైన పుట్టిన తేదీ నమోదు చేయండి. వయస్సు 18 నుంచి 120 సంవత్సరాల మధ్య ఉండాలి.',
    invalidVoterId: '4DM23IC024 ఆకృతిలో 10 అక్షరాల ఓటరు గుర్తింపు సంఖ్య నమోదు చేయండి.',
    invalidMobile: 'సరైన 10 అంకెల భారతీయ మొబైల్ నంబర్ నమోదు చేయండి.',
    invalidEmail: 'సరైన ఇమెయిల్ చిరునామా నమోదు చేయండి లేదా ఖాళీగా ఉంచండి.',
    stateRequired: 'మీ రాష్ట్రం లేదా కేంద్రపాలిత ప్రాంతాన్ని నమోదు చేయండి.',
    constituencyRequired: 'మీ నియోజకవర్గాన్ని నమోదు చేయండి.',
    invalidPassword: 'కనీసం 12 అక్షరాలు ఉపయోగించండి. A–Z, a–z, ఒక అంకె మరియు ఒక చిహ్నం ఉండాలి.',
    passwordMismatch: 'రెండు పాస్‌వర్డ్‌లు సరిపోలడం లేదు.',
    consentRequired: 'మీ ఓటరు వివరాలను ఎలా ఉపయోగిస్తారో అర్థమైందని నిర్ధారించండి.',
  },
};

for (const [code, validation] of Object.entries(
  registrationValidationTranslations
)) {
  Object.assign(translations[code].registration, validation);
}
const registrationNoteTranslations = {
  en: {
    eligibilityNote: 'Used to check eligibility and prevent duplicate registration.',
    contactNote: 'Your phone receives login OTPs. Email is optional and can also be used to sign in.',
    locationNote: 'Your State/UT and constituency determine which elections are available to you. Your residential address is not requested.',
    loginNote: 'After registration, sign in with your email or mobile number, then verify the OTP sent to your registered phone.',
  },
  kn: {
    eligibilityNote: 'ಅರ್ಹತೆಯನ್ನು ಪರಿಶೀಲಿಸಲು ಮತ್ತು ಮರುನೋಂದಣಿಯನ್ನು ತಡೆಯಲು ಬಳಸಲಾಗುತ್ತದೆ.',
    contactNote: 'ಲಾಗಿನ್ OTP ನಿಮ್ಮ ಫೋನ್‌ಗೆ ಬರುತ್ತದೆ. ಇಮೇಲ್ ಐಚ್ಛಿಕವಾಗಿದ್ದು, ಲಾಗಿನ್ ಮಾಡಲು ಸಹ ಬಳಸಬಹುದು.',
    locationNote: 'ನಿಮ್ಮ ರಾಜ್ಯ ಅಥವಾ ಕೇಂದ್ರಾಡಳಿತ ಪ್ರದೇಶ ಮತ್ತು ಮತಕ್ಷೇತ್ರದ ಆಧಾರದಲ್ಲಿ ನಿಮಗೆ ಲಭ್ಯವಿರುವ ಚುನಾವಣೆಗಳನ್ನು ನಿರ್ಧರಿಸಲಾಗುತ್ತದೆ. ನಿಮ್ಮ ವಸತಿ ವಿಳಾಸವನ್ನು ಕೇಳಲಾಗುವುದಿಲ್ಲ.',
    loginNote: 'ನೋಂದಣಿಯ ನಂತರ ಇಮೇಲ್ ಅಥವಾ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯಿಂದ ಲಾಗಿನ್ ಮಾಡಿ. ನಂತರ ನಿಮ್ಮ ನೋಂದಾಯಿತ ಫೋನ್‌ಗೆ ಬಂದ OTP ಅನ್ನು ಪರಿಶೀಲಿಸಿ.',
  },
  ur: {
    eligibilityNote: 'اہلیت کی جانچ اور دوبارہ رجسٹریشن روکنے کے لیے استعمال ہوتا ہے۔',
    contactNote: 'لاگ اِن OTP آپ کے فون پر آتا ہے۔ ای میل اختیاری ہے اور لاگ اِن کے لیے بھی استعمال ہو سکتی ہے۔',
    locationNote: 'آپ کی ریاست یا مرکز کے زیر انتظام علاقے اور انتخابی حلقے کی بنیاد پر دستیاب انتخابات طے ہوتے ہیں۔ آپ کا رہائشی پتہ نہیں مانگا جاتا۔',
    loginNote: 'رجسٹریشن کے بعد ای میل یا موبائل نمبر سے لاگ اِن کریں، پھر اپنے رجسٹرڈ فون پر موصول ہونے والے OTP کی تصدیق کریں۔',
  },
  hi: {
    eligibilityNote: 'पात्रता जाँचने और दोबारा पंजीकरण रोकने के लिए उपयोग किया जाता है।',
    contactNote: 'लॉगिन OTP आपके फोन पर आता है। ईमेल वैकल्पिक है और उससे भी लॉगिन कर सकते हैं।',
    locationNote: 'आपके राज्य या केंद्र शासित प्रदेश और निर्वाचन क्षेत्र के आधार पर उपलब्ध चुनाव तय होते हैं। आपका आवासीय पता नहीं माँगा जाता।',
    loginNote: 'पंजीकरण के बाद ईमेल या मोबाइल नंबर से लॉगिन करें, फिर अपने पंजीकृत फोन पर आए OTP को सत्यापित करें।',
  },
  ml: {
    eligibilityNote: 'യോഗ്യത പരിശോധിക്കാനും ആവർത്തിച്ചുള്ള രജിസ്ട്രേഷൻ തടയാനും ഉപയോഗിക്കുന്നു.',
    contactNote: 'ലോഗിൻ OTP നിങ്ങളുടെ ഫോണിൽ ലഭിക്കും. ഇമെയിൽ ഐച്ഛികമാണ്; അതുപയോഗിച്ചും ലോഗിൻ ചെയ്യാം.',
    locationNote: 'നിങ്ങളുടെ സംസ്ഥാനം അല്ലെങ്കിൽ കേന്ദ്രഭരണ പ്രദേശം, നിയോജകമണ്ഡലം എന്നിവയുടെ അടിസ്ഥാനത്തിലാണ് ലഭ്യമായ തിരഞ്ഞെടുപ്പുകൾ നിർണ്ണയിക്കുന്നത്. താമസവിലാസം ആവശ്യപ്പെടുന്നില്ല.',
    loginNote: 'രജിസ്ട്രേഷനുശേഷം ഇമെയിൽ അല്ലെങ്കിൽ മൊബൈൽ നമ്പർ ഉപയോഗിച്ച് ലോഗിൻ ചെയ്യുക. തുടർന്ന് രജിസ്റ്റർ ചെയ്ത ഫോണിൽ ലഭിച്ച OTP സ്ഥിരീകരിക്കുക.',
  },
  ta: {
    eligibilityNote: 'தகுதியைச் சரிபார்க்கவும் மீண்டும் பதிவு செய்வதைத் தடுக்கவும் பயன்படுத்தப்படுகிறது.',
    contactNote: 'உள்நுழைவு OTP உங்கள் தொலைபேசிக்கு வரும். மின்னஞ்சல் விருப்பத்தேர்வாகும்; அதைப் பயன்படுத்தியும் உள்நுழையலாம்.',
    locationNote: 'உங்கள் மாநிலம் அல்லது ஒன்றியப் பிரதேசம் மற்றும் தொகுதியின் அடிப்படையில் கிடைக்கும் தேர்தல்கள் தீர்மானிக்கப்படுகின்றன. உங்கள் வீட்டு முகவரி கேட்கப்படுவதில்லை.',
    loginNote: 'பதிவுக்குப் பிறகு மின்னஞ்சல் அல்லது கைப்பேசி எண்ணைப் பயன்படுத்தி உள்நுழையவும். பின்னர் பதிவுசெய்த தொலைபேசிக்கு வந்த OTP-ஐச் சரிபார்க்கவும்.',
  },
  te: {
    eligibilityNote: 'అర్హతను తనిఖీ చేయడానికి మరియు మళ్లీ నమోదు చేసుకోవడాన్ని నిరోధించడానికి ఉపయోగిస్తాము.',
    contactNote: 'లాగిన్ OTP మీ ఫోన్‌కు వస్తుంది. ఇమెయిల్ ఐచ్ఛికం; దానితో కూడా లాగిన్ కావచ్చు.',
    locationNote: 'మీ రాష్ట్రం లేదా కేంద్రపాలిత ప్రాంతం మరియు నియోజకవర్గం ఆధారంగా మీకు అందుబాటులో ఉన్న ఎన్నికలను నిర్ణయిస్తాము. మీ నివాస చిరునామాను అడగము.',
    loginNote: 'నమోదు తర్వాత ఇమెయిల్ లేదా మొబైల్ నంబర్‌తో లాగిన్ అవ్వండి. ఆపై మీ నమోదిత ఫోన్‌కు వచ్చిన OTPని ధృవీకరించండి.',
  },
};

for (const [code, notes] of Object.entries(
  registrationNoteTranslations
)) {
  Object.assign(translations[code].registration, notes);
}
const registrationReviewTranslations = {
  en: {
    email: 'Email',
    notProvided: 'Not provided',
    locationConfirmation: 'Location confirmation',
  },
  kn: {
    email: 'ಇಮೇಲ್',
    notProvided: 'ಒದಗಿಸಿಲ್ಲ',
    locationConfirmation: 'ಸ್ಥಳದ ದೃಢೀಕರಣ',
  },
  ur: {
    email: 'ای میل',
    notProvided: 'فراہم نہیں کیا گیا',
    locationConfirmation: 'مقام کی تصدیق',
  },
  hi: {
    email: 'ईमेल',
    notProvided: 'नहीं दिया गया',
    locationConfirmation: 'स्थान की पुष्टि',
  },
  ml: {
    email: 'ഇമെയിൽ',
    notProvided: 'നൽകിയിട്ടില്ല',
    locationConfirmation: 'സ്ഥലം സ്ഥിരീകരിക്കൽ',
  },
  ta: {
    email: 'மின்னஞ்சல்',
    notProvided: 'வழங்கப்படவில்லை',
    locationConfirmation: 'இருப்பிட உறுதிப்படுத்தல்',
  },
  te: {
    email: 'ఇమెయిల్',
    notProvided: 'అందించలేదు',
    locationConfirmation: 'ప్రాంత నిర్ధారణ',
  },
};

for (const [code, reviewText] of Object.entries(
  registrationReviewTranslations
)) {
  Object.assign(translations[code].registration, reviewText);
}
const registrationResultTranslations = {
  en: {
    duplicateAccount: 'An account is already registered with one or more of these details.',
    registrationFailed: 'Registration could not be completed.',
    connectionFailed: 'Could not connect to SecureVote. Please try again.',
    registrationSuccess: 'Registration complete. Taking you to login…',
  },
  kn: {
    duplicateAccount: 'ಈ ವಿವರಗಳಲ್ಲಿ ಒಂದು ಅಥವಾ ಹೆಚ್ಚಿನ ವಿವರಗಳೊಂದಿಗೆ ಈಗಾಗಲೇ ಖಾತೆ ನೋಂದಾಯಿಸಲಾಗಿದೆ.',
    registrationFailed: 'ನೋಂದಣಿಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
    connectionFailed: 'SecureVote ಸಂಪರ್ಕಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
    registrationSuccess: 'ನೋಂದಣಿ ಪೂರ್ಣಗೊಂಡಿದೆ. ಲಾಗಿನ್ ಪುಟಕ್ಕೆ ಕರೆದೊಯ್ಯಲಾಗುತ್ತಿದೆ…',
  },
  ur: {
    duplicateAccount: 'ان میں سے ایک یا زیادہ تفصیلات کے ساتھ اکاؤنٹ پہلے سے رجسٹرڈ ہے۔',
    registrationFailed: 'رجسٹریشن مکمل نہیں ہو سکی۔',
    connectionFailed: 'SecureVote سے رابطہ نہیں ہو سکا۔ دوبارہ کوشش کریں۔',
    registrationSuccess: 'رجسٹریشن مکمل ہو گئی۔ لاگ اِن صفحے پر لے جا رہے ہیں…',
  },
  hi: {
    duplicateAccount: 'इनमें से एक या अधिक विवरणों के साथ खाता पहले से पंजीकृत है।',
    registrationFailed: 'पंजीकरण पूरा नहीं हो सका।',
    connectionFailed: 'SecureVote से जुड़ नहीं सके। कृपया दोबारा प्रयास करें।',
    registrationSuccess: 'पंजीकरण पूरा हुआ। लॉगिन पृष्ठ पर ले जा रहे हैं…',
  },
  ml: {
    duplicateAccount: 'ഈ വിവരങ്ങളിൽ ഒന്നോ അതിലധികമോ ഉപയോഗിച്ച് ഒരു അക്കൗണ്ട് ഇതിനകം രജിസ്റ്റർ ചെയ്തിട്ടുണ്ട്.',
    registrationFailed: 'രജിസ്ട്രേഷൻ പൂർത്തിയാക്കാൻ കഴിഞ്ഞില്ല.',
    connectionFailed: 'SecureVote-ലേക്ക് ബന്ധിപ്പിക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കുക.',
    registrationSuccess: 'രജിസ്ട്രേഷൻ പൂർത്തിയായി. ലോഗിൻ പേജിലേക്ക് പോകുന്നു…',
  },
  ta: {
    duplicateAccount: 'இந்த விவரங்களில் ஒன்று அல்லது அதற்கு மேற்பட்டவற்றுடன் ஏற்கனவே ஒரு கணக்கு பதிவு செய்யப்பட்டுள்ளது.',
    registrationFailed: 'பதிவை முடிக்க முடியவில்லை.',
    connectionFailed: 'SecureVote உடன் இணைக்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்.',
    registrationSuccess: 'பதிவு முடிந்தது. உள்நுழைவுப் பக்கத்திற்குச் செல்கிறது…',
  },
  te: {
    duplicateAccount: 'ఈ వివరాలలో ఒకటి లేదా అంతకంటే ఎక్కువ వివరాలతో ఇప్పటికే ఖాతా నమోదైంది.',
    registrationFailed: 'నమోదును పూర్తి చేయలేకపోయాము.',
    connectionFailed: 'SecureVoteకి కనెక్ట్ కాలేకపోయాము. మళ్లీ ప్రయత్నించండి.',
    registrationSuccess: 'నమోదు పూర్తయింది. లాగిన్ పేజీకి తీసుకెళ్తున్నాము…',
  },
};

for (const [code, resultText] of Object.entries(
  registrationResultTranslations
)) {
  Object.assign(translations[code].registration, resultText);
}

const dashboardTranslations = {
  en: {
    title: 'Voter Dashboard',
    welcome: 'Welcome',
    commandCenter: 'Your secure election command center',
    active: 'ACTIVE',

    votingJourney: 'Voting journey',
    accountVerified: 'Account verified',
    accountReady: 'You are ready to vote.',
    electionStatus: 'Election status',
    pollsOpen: 'Polls are open.',
    chooseCandidate: 'Choose candidate',
    reviewVote: 'Review your vote',
    castVote: 'Cast your vote',

    officialResults: 'Official results',
    resultsAvailable: 'Available when published by the election authority.',
    viewResults: 'View results',
    locked: 'Locked',

    security: 'Security',
    faceSecurity: 'Face security',
    faceSecurityDescription: 'Open the secure face verification and enrolment tools.',

    voterProfile: 'My voter profile',
    email: 'Email',
    mobile: 'Mobile',
    state: 'State',
    constituency: 'Constituency',
    viewAllDetails: 'View all details',

    profileTitle: 'Your voter profile',
    profileSubtitle: 'Contact details can be updated. Identity details are protected.',
    fullName: 'Full name',
    voterId: 'Voter ID',
    dateOfBirth: 'Date of birth',
    verification: 'Verification',
    notProvided: 'Not provided',
    notAvailable: 'Not available',

    editable: 'EDITABLE',
    edit: 'Edit',
    saveEmail: 'Save email',
    cancel: 'Cancel',
    close: 'Close',
    emailPlaceholder: 'Enter email address',
    emailHint: 'Leave blank if you prefer not to provide an email.',
    emailUpdated: 'Email updated successfully.',
    emailRemoved: 'Email removed successfully.',

    otpRequired: 'OTP REQUIRED',
    change: 'Change',
    newMobile: 'New mobile number',
    currentPassword: 'Current password',
    sendOtp: 'Send OTP',
    verifyOtp: 'Verify OTP',
    otpPlaceholder: '6-digit OTP',
    mobileHint: 'Enter the new number with country code. The number changes only after OTP verification.',
    otpSent: 'Verification code sent to the new mobile number.',
    otpExpires: 'It expires in 5 minutes.',
    mobileUpdated: 'Mobile number updated successfully.',

    logout: 'Log out securely',
    academicPrototype: 'Academic prototype',
    electionInformation: 'Election information',
    loadingDashboard: 'Loading voter dashboard...',
    noElections: 'No eligible elections are currently available.',
    retry: 'Try again',
  },

  kn: {
    title: 'ಮತದಾರರ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
    welcome: 'ಸ್ವಾಗತ',
    commandCenter: 'ನಿಮ್ಮ ಸುರಕ್ಷಿತ ಚುನಾವಣಾ ನಿಯಂತ್ರಣ ಕೇಂದ್ರ',
    active: 'ಸಕ್ರಿಯ',

    votingJourney: 'ಮತದಾನದ ಹಂತಗಳು',
    accountVerified: 'ಖಾತೆ ಪರಿಶೀಲಿಸಲಾಗಿದೆ',
    accountReady: 'ನೀವು ಮತ ಚಲಾಯಿಸಲು ಸಿದ್ಧರಾಗಿದ್ದೀರಿ.',
    electionStatus: 'ಚುನಾವಣೆ ಸ್ಥಿತಿ',
    pollsOpen: 'ಮತದಾನ ತೆರೆದಿದೆ.',
    chooseCandidate: 'ಅಭ್ಯರ್ಥಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ',
    reviewVote: 'ನಿಮ್ಮ ಮತವನ್ನು ಪರಿಶೀಲಿಸಿ',
    castVote: 'ನಿಮ್ಮ ಮತವನ್ನು ಚಲಾಯಿಸಿ',

    officialResults: 'ಅಧಿಕೃತ ಫಲಿತಾಂಶಗಳು',
    resultsAvailable: 'ಚುನಾವಣಾ ಪ್ರಾಧಿಕಾರ ಪ್ರಕಟಿಸಿದ ನಂತರ ಲಭ್ಯವಾಗುತ್ತದೆ.',
    viewResults: 'ಫಲಿತಾಂಶಗಳನ್ನು ನೋಡಿ',
    locked: 'ಲಾಕ್ ಮಾಡಲಾಗಿದೆ',

    security: 'ಭದ್ರತೆ',
    faceSecurity: 'ಮುಖ ಭದ್ರತೆ',
    faceSecurityDescription: 'ಸುರಕ್ಷಿತ ಮುಖ ಪರಿಶೀಲನೆ ಮತ್ತು ನೋಂದಣಿ ಸಾಧನಗಳನ್ನು ತೆರೆಯಿರಿ.',

    voterProfile: 'ನನ್ನ ಮತದಾರರ ಪ್ರೊಫೈಲ್',
    email: 'ಇಮೇಲ್',
    mobile: 'ಮೊಬೈಲ್',
    state: 'ರಾಜ್ಯ',
    constituency: 'ಮತಕ್ಷೇತ್ರ',
    viewAllDetails: 'ಎಲ್ಲ ವಿವರಗಳನ್ನು ನೋಡಿ',

    profileTitle: 'ನಿಮ್ಮ ಮತದಾರರ ಪ್ರೊಫೈಲ್',
    profileSubtitle: 'ಸಂಪರ್ಕ ವಿವರಗಳನ್ನು ನವೀಕರಿಸಬಹುದು. ಗುರುತು ವಿವರಗಳು ರಕ್ಷಿತವಾಗಿವೆ.',
    fullName: 'ಪೂರ್ಣ ಹೆಸರು',
    voterId: 'ಮತದಾರರ ಐಡಿ',
    dateOfBirth: 'ಹುಟ್ಟಿದ ದಿನಾಂಕ',
    verification: 'ಪರಿಶೀಲನೆ',
    notProvided: 'ನೀಡಲಾಗಿಲ್ಲ',
    notAvailable: 'ಲಭ್ಯವಿಲ್ಲ',

    editable: 'ತಿದ್ದುಪಡಿ ಸಾಧ್ಯ',
    edit: 'ತಿದ್ದುಪಡಿ',
    saveEmail: 'ಇಮೇಲ್ ಉಳಿಸಿ',
    cancel: 'ರದ್ದುಮಾಡಿ',
    close: 'ಮುಚ್ಚಿ',
    emailPlaceholder: 'ಇಮೇಲ್ ವಿಳಾಸ ನಮೂದಿಸಿ',
    emailHint: 'ಇಮೇಲ್ ನೀಡಲು ಇಷ್ಟವಿಲ್ಲದಿದ್ದರೆ ಖಾಲಿ ಬಿಡಿ.',
    emailUpdated: 'ಇಮೇಲ್ ಯಶಸ್ವಿಯಾಗಿ ನವೀಕರಿಸಲಾಗಿದೆ.',
    emailRemoved: 'ಇಮೇಲ್ ಯಶಸ್ವಿಯಾಗಿ ತೆಗೆದುಹಾಕಲಾಗಿದೆ.',

    otpRequired: 'OTP ಅಗತ್ಯ',
    change: 'ಬದಲಿಸಿ',
    newMobile: 'ಹೊಸ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
    currentPassword: 'ಪ್ರಸ್ತುತ ಪಾಸ್‌ವರ್ಡ್',
    sendOtp: 'OTP ಕಳುಹಿಸಿ',
    verifyOtp: 'OTP ಪರಿಶೀಲಿಸಿ',
    otpPlaceholder: '6 ಅಂಕಿಯ OTP',
    mobileHint: 'ದೇಶದ ಕೋಡ್ ಜೊತೆಗೆ ಹೊಸ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ. OTP ಪರಿಶೀಲನೆಯ ನಂತರ ಮಾತ್ರ ಸಂಖ್ಯೆ ಬದಲಾಗುತ್ತದೆ.',
    otpSent: 'ಹೊಸ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಗೆ ಪರಿಶೀಲನಾ ಕೋಡ್ ಕಳುಹಿಸಲಾಗಿದೆ.',
    otpExpires: 'ಇದು 5 ನಿಮಿಷಗಳಲ್ಲಿ ಅವಧಿ ಮುಗಿಯುತ್ತದೆ.',
    mobileUpdated: 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಯಶಸ್ವಿಯಾಗಿ ನವೀಕರಿಸಲಾಗಿದೆ.',

    logout: 'ಸುರಕ್ಷಿತವಾಗಿ ಲಾಗ್ ಔಟ್ ಮಾಡಿ',
    academicPrototype: 'ಶೈಕ್ಷಣಿಕ ಮಾದರಿ',
    electionInformation: 'ಚುನಾವಣಾ ಮಾಹಿತಿ',
    loadingDashboard: 'ಮತದಾರರ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಲೋಡ್ ಆಗುತ್ತಿದೆ...',
    noElections: 'ಪ್ರಸ್ತುತ ಅರ್ಹ ಚುನಾವಣೆಗಳು ಲಭ್ಯವಿಲ್ಲ.',
    retry: 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ',
  },

  hi: {
    title: 'मतदाता डैशबोर्ड',
    welcome: 'स्वागत है',
    commandCenter: 'आपका सुरक्षित चुनाव नियंत्रण केंद्र',
    active: 'सक्रिय',

    votingJourney: 'मतदान प्रक्रिया',
    accountVerified: 'खाता सत्यापित',
    accountReady: 'आप मतदान के लिए तैयार हैं।',
    electionStatus: 'चुनाव की स्थिति',
    pollsOpen: 'मतदान खुला है।',
    chooseCandidate: 'उम्मीदवार चुनें',
    reviewVote: 'अपने मत की समीक्षा करें',
    castVote: 'अपना मत दर्ज करें',

    officialResults: 'आधिकारिक परिणाम',
    resultsAvailable: 'चुनाव प्राधिकरण द्वारा प्रकाशित होने पर उपलब्ध होंगे।',
    viewResults: 'परिणाम देखें',
    locked: 'लॉक',

    security: 'सुरक्षा',
    faceSecurity: 'चेहरा सुरक्षा',
    faceSecurityDescription: 'सुरक्षित चेहरा सत्यापन और नामांकन उपकरण खोलें।',

    voterProfile: 'मेरी मतदाता प्रोफ़ाइल',
    email: 'ईमेल',
    mobile: 'मोबाइल',
    state: 'राज्य',
    constituency: 'निर्वाचन क्षेत्र',
    viewAllDetails: 'सभी विवरण देखें',

    profileTitle: 'आपकी मतदाता प्रोफ़ाइल',
    profileSubtitle: 'संपर्क विवरण बदले जा सकते हैं। पहचान विवरण सुरक्षित हैं।',
    fullName: 'पूरा नाम',
    voterId: 'मतदाता आईडी',
    dateOfBirth: 'जन्म तिथि',
    verification: 'सत्यापन',
    notProvided: 'प्रदान नहीं किया गया',
    notAvailable: 'उपलब्ध नहीं',

    editable: 'संपादन योग्य',
    edit: 'संपादित करें',
    saveEmail: 'ईमेल सहेजें',
    cancel: 'रद्द करें',
    close: 'बंद करें',
    emailPlaceholder: 'ईमेल पता दर्ज करें',
    emailHint: 'यदि आप ईमेल नहीं देना चाहते तो इसे खाली छोड़ दें।',
    emailUpdated: 'ईमेल सफलतापूर्वक अपडेट किया गया।',
    emailRemoved: 'ईमेल सफलतापूर्वक हटाया गया।',

    otpRequired: 'OTP आवश्यक',
    change: 'बदलें',
    newMobile: 'नया मोबाइल नंबर',
    currentPassword: 'वर्तमान पासवर्ड',
    sendOtp: 'OTP भेजें',
    verifyOtp: 'OTP सत्यापित करें',
    otpPlaceholder: '6-अंकीय OTP',
    mobileHint: 'देश कोड के साथ नया नंबर दर्ज करें। OTP सत्यापन के बाद ही नंबर बदलेगा।',
    otpSent: 'नए मोबाइल नंबर पर सत्यापन कोड भेजा गया है।',
    otpExpires: 'यह 5 मिनट में समाप्त हो जाएगा।',
    mobileUpdated: 'मोबाइल नंबर सफलतापूर्वक अपडेट किया गया।',

    logout: 'सुरक्षित रूप से लॉग आउट करें',
    academicPrototype: 'शैक्षणिक प्रोटोटाइप',
    electionInformation: 'चुनाव जानकारी',
    loadingDashboard: 'मतदाता डैशबोर्ड लोड हो रहा है...',
    noElections: 'अभी कोई योग्य चुनाव उपलब्ध नहीं है।',
    retry: 'फिर प्रयास करें',
  },

  ur: {
    title: 'ووٹر ڈیش بورڈ',
    welcome: 'خوش آمدید',
    commandCenter: 'آپ کا محفوظ انتخابی کنٹرول مرکز',
    active: 'فعال',

    votingJourney: 'ووٹنگ کا سفر',
    accountVerified: 'اکاؤنٹ کی تصدیق ہو گئی',
    accountReady: 'آپ ووٹ دینے کے لیے تیار ہیں۔',
    electionStatus: 'انتخاب کی حیثیت',
    pollsOpen: 'پولنگ کھلی ہے۔',
    chooseCandidate: 'امیدوار منتخب کریں',
    reviewVote: 'اپنے ووٹ کا جائزہ لیں',
    castVote: 'اپنا ووٹ درج کریں',

    officialResults: 'سرکاری نتائج',
    resultsAvailable: 'انتخابی ادارے کی اشاعت کے بعد دستیاب ہوں گے۔',
    viewResults: 'نتائج دیکھیں',
    locked: 'مقفل',

    security: 'سیکیورٹی',
    faceSecurity: 'چہرے کی حفاظت',
    faceSecurityDescription: 'محفوظ چہرہ تصدیق اور اندراج کے آلات کھولیں۔',

    voterProfile: 'میرا ووٹر پروفائل',
    email: 'ای میل',
    mobile: 'موبائل',
    state: 'ریاست',
    constituency: 'حلقہ انتخاب',
    viewAllDetails: 'تمام تفصیلات دیکھیں',

    profileTitle: 'آپ کا ووٹر پروفائل',
    profileSubtitle: 'رابطے کی تفصیلات اپ ڈیٹ کی جا سکتی ہیں۔ شناختی معلومات محفوظ ہیں۔',
    fullName: 'پورا نام',
    voterId: 'ووٹر آئی ڈی',
    dateOfBirth: 'تاریخ پیدائش',
    verification: 'تصدیق',
    notProvided: 'فراہم نہیں کیا گیا',
    notAvailable: 'دستیاب نہیں',

    editable: 'قابل ترمیم',
    edit: 'ترمیم کریں',
    saveEmail: 'ای میل محفوظ کریں',
    cancel: 'منسوخ کریں',
    close: 'بند کریں',
    emailPlaceholder: 'ای میل پتہ درج کریں',
    emailHint: 'اگر آپ ای میل فراہم نہیں کرنا چاہتے تو اسے خالی چھوڑ دیں۔',
    emailUpdated: 'ای میل کامیابی سے اپ ڈیٹ ہو گئی۔',
    emailRemoved: 'ای میل کامیابی سے ہٹا دی گئی۔',

    otpRequired: 'OTP درکار',
    change: 'تبدیل کریں',
    newMobile: 'نیا موبائل نمبر',
    currentPassword: 'موجودہ پاس ورڈ',
    sendOtp: 'OTP بھیجیں',
    verifyOtp: 'OTP کی تصدیق کریں',
    otpPlaceholder: '6 ہندسوں کا OTP',
    mobileHint: 'ملکی کوڈ کے ساتھ نیا نمبر درج کریں۔ OTP کی تصدیق کے بعد ہی نمبر تبدیل ہوگا۔',
    otpSent: 'نئے موبائل نمبر پر تصدیقی کوڈ بھیج دیا گیا ہے۔',
    otpExpires: 'یہ 5 منٹ میں ختم ہو جائے گا۔',
    mobileUpdated: 'موبائل نمبر کامیابی سے اپ ڈیٹ ہو گیا۔',

    logout: 'محفوظ طریقے سے سائن آؤٹ کریں',
    academicPrototype: 'تعلیمی پروٹوٹائپ',
    electionInformation: 'انتخابی معلومات',
    loadingDashboard: 'ووٹر ڈیش بورڈ لوڈ ہو رہا ہے...',
    noElections: 'فی الحال کوئی اہل انتخاب دستیاب نہیں ہے۔',
    retry: 'دوبارہ کوشش کریں',
  },

  ml: {
    title: 'വോട്ടർ ഡാഷ്ബോർഡ്',
    welcome: 'സ്വാഗതം',
    commandCenter: 'നിങ്ങളുടെ സുരക്ഷിത തിരഞ്ഞെടുപ്പ് നിയന്ത്രണ കേന്ദ്രം',
    active: 'സജീവം',

    votingJourney: 'വോട്ടിംഗ് ഘട്ടങ്ങൾ',
    accountVerified: 'അക്കൗണ്ട് സ്ഥിരീകരിച്ചു',
    accountReady: 'നിങ്ങൾ വോട്ട് ചെയ്യാൻ തയ്യാറാണ്.',
    electionStatus: 'തിരഞ്ഞെടുപ്പ് നില',
    pollsOpen: 'വോട്ടെടുപ്പ് തുറന്നിരിക്കുന്നു.',
    chooseCandidate: 'സ്ഥാനാർത്ഥിയെ തിരഞ്ഞെടുക്കുക',
    reviewVote: 'നിങ്ങളുടെ വോട്ട് പരിശോധിക്കുക',
    castVote: 'നിങ്ങളുടെ വോട്ട് രേഖപ്പെടുത്തുക',

    officialResults: 'ഔദ്യോഗിക ഫലങ്ങൾ',
    resultsAvailable: 'തിരഞ്ഞെടുപ്പ് അധികാരികൾ പ്രസിദ്ധീകരിച്ചതിന് ശേഷം ലഭ്യമാകും.',
    viewResults: 'ഫലങ്ങൾ കാണുക',
    locked: 'ലോക്ക് ചെയ്തു',

    security: 'സുരക്ഷ',
    faceSecurity: 'മുഖ സുരക്ഷ',
    faceSecurityDescription: 'സുരക്ഷിത മുഖ പരിശോധനയും എൻറോൾമെന്റ് ഉപകരണങ്ങളും തുറക്കുക.',

    voterProfile: 'എന്റെ വോട്ടർ പ്രൊഫൈൽ',
    email: 'ഇമെയിൽ',
    mobile: 'മൊബൈൽ',
    state: 'സംസ്ഥാനം',
    constituency: 'നിയോജക മണ്ഡലം',
    viewAllDetails: 'എല്ലാ വിവരങ്ങളും കാണുക',

    profileTitle: 'നിങ്ങളുടെ വോട്ടർ പ്രൊഫൈൽ',
    profileSubtitle: 'ബന്ധപ്പെടാനുള്ള വിവരങ്ങൾ പുതുക്കാം. തിരിച്ചറിയൽ വിവരങ്ങൾ സംരക്ഷിച്ചിരിക്കുന്നു.',
    fullName: 'പൂർണ്ണ പേര്',
    voterId: 'വോട്ടർ ഐഡി',
    dateOfBirth: 'ജനന തീയതി',
    verification: 'സ്ഥിരീകരണം',
    notProvided: 'നൽകിയിട്ടില്ല',
    notAvailable: 'ലഭ്യമല്ല',

    editable: 'തിരുത്താവുന്നത്',
    edit: 'തിരുത്തുക',
    saveEmail: 'ഇമെയിൽ സംരക്ഷിക്കുക',
    cancel: 'റദ്ദാക്കുക',
    close: 'അടയ്ക്കുക',
    emailPlaceholder: 'ഇമെയിൽ വിലാസം നൽകുക',
    emailHint: 'ഇമെയിൽ നൽകാൻ ആഗ്രഹിക്കുന്നില്ലെങ്കിൽ ഒഴിവാക്കാം.',
    emailUpdated: 'ഇമെയിൽ വിജയകരമായി പുതുക്കി.',
    emailRemoved: 'ഇമെയിൽ വിജയകരമായി നീക്കി.',

    otpRequired: 'OTP ആവശ്യമാണ്',
    change: 'മാറ്റുക',
    newMobile: 'പുതിയ മൊബൈൽ നമ്പർ',
    currentPassword: 'നിലവിലെ പാസ്‌വേഡ്',
    sendOtp: 'OTP അയയ്ക്കുക',
    verifyOtp: 'OTP സ്ഥിരീകരിക്കുക',
    otpPlaceholder: '6 അക്ക OTP',
    mobileHint: 'രാജ്യ കോഡോടെ പുതിയ നമ്പർ നൽകുക. OTP സ്ഥിരീകരിച്ചതിന് ശേഷം മാത്രമേ നമ്പർ മാറൂ.',
    otpSent: 'പുതിയ മൊബൈൽ നമ്പറിലേക്ക് സ്ഥിരീകരണ കോഡ് അയച്ചു.',
    otpExpires: 'ഇത് 5 മിനിറ്റിൽ കാലഹരണപ്പെടും.',
    mobileUpdated: 'മൊബൈൽ നമ്പർ വിജയകരമായി പുതുക്കി.',

    logout: 'സുരക്ഷിതമായി ലോഗ് ഔട്ട് ചെയ്യുക',
    academicPrototype: 'അക്കാദമിക് പ്രോട്ടോടൈപ്പ്',
    electionInformation: 'തിരഞ്ഞെടുപ്പ് വിവരങ്ങൾ',
    loadingDashboard: 'വോട്ടർ ഡാഷ്ബോർഡ് ലോഡ് ചെയ്യുന്നു...',
    noElections: 'ഇപ്പോൾ യോഗ്യമായ തിരഞ്ഞെടുപ്പുകൾ ലഭ്യമല്ല.',
    retry: 'വീണ്ടും ശ്രമിക്കുക',
  },

  ta: {
    title: 'வாக்காளர் முகப்புப் பலகை',
    welcome: 'வரவேற்கிறோம்',
    commandCenter: 'உங்கள் பாதுகாப்பான தேர்தல் கட்டுப்பாட்டு மையம்',
    active: 'செயலில்',

    votingJourney: 'வாக்களிப்பு நடைமுறை',
    accountVerified: 'கணக்கு சரிபார்க்கப்பட்டது',
    accountReady: 'நீங்கள் வாக்களிக்க தயாராக உள்ளீர்கள்.',
    electionStatus: 'தேர்தல் நிலை',
    pollsOpen: 'வாக்குப்பதிவு திறந்துள்ளது.',
    chooseCandidate: 'வேட்பாளரைத் தேர்ந்தெடுக்கவும்',
    reviewVote: 'உங்கள் வாக்கை மதிப்பாய்வு செய்யவும்',
    castVote: 'உங்கள் வாக்கை பதிவு செய்யவும்',

    officialResults: 'அதிகாரப்பூர்வ முடிவுகள்',
    resultsAvailable: 'தேர்தல் அதிகாரம் வெளியிட்ட பிறகு கிடைக்கும்.',
    viewResults: 'முடிவுகளைப் பார்க்கவும்',
    locked: 'பூட்டப்பட்டது',

    security: 'பாதுகாப்பு',
    faceSecurity: 'முகப் பாதுகாப்பு',
    faceSecurityDescription: 'பாதுகாப்பான முக சரிபார்ப்பு மற்றும் பதிவு கருவிகளைத் திறக்கவும்.',

    voterProfile: 'என் வாக்காளர் சுயவிவரம்',
    email: 'மின்னஞ்சல்',
    mobile: 'மொபைல்',
    state: 'மாநிலம்',
    constituency: 'தொகுதி',
    viewAllDetails: 'அனைத்து விவரங்களையும் பார்க்கவும்',

    profileTitle: 'உங்கள் வாக்காளர் சுயவிவரம்',
    profileSubtitle: 'தொடர்பு விவரங்களை புதுப்பிக்கலாம். அடையாள விவரங்கள் பாதுகாக்கப்பட்டுள்ளன.',
    fullName: 'முழுப் பெயர்',
    voterId: 'வாக்காளர் ஐடி',
    dateOfBirth: 'பிறந்த தேதி',
    verification: 'சரிபார்ப்பு',
    notProvided: 'வழங்கப்படவில்லை',
    notAvailable: 'கிடைக்கவில்லை',

    editable: 'திருத்தக்கூடியது',
    edit: 'திருத்து',
    saveEmail: 'மின்னஞ்சலை சேமிக்கவும்',
    cancel: 'ரத்து செய்யவும்',
    close: 'மூடு',
    emailPlaceholder: 'மின்னஞ்சல் முகவரியை உள்ளிடவும்',
    emailHint: 'மின்னஞ்சல் வழங்க விரும்பவில்லை என்றால் காலியாக விடவும்.',
    emailUpdated: 'மின்னஞ்சல் வெற்றிகரமாக புதுப்பிக்கப்பட்டது.',
    emailRemoved: 'மின்னஞ்சல் வெற்றிகரமாக நீக்கப்பட்டது.',

    otpRequired: 'OTP தேவை',
    change: 'மாற்று',
    newMobile: 'புதிய மொபைல் எண்',
    currentPassword: 'தற்போதைய கடவுச்சொல்',
    sendOtp: 'OTP அனுப்பு',
    verifyOtp: 'OTP சரிபார்க்கவும்',
    otpPlaceholder: '6 இலக்க OTP',
    mobileHint: 'நாட்டு குறியீட்டுடன் புதிய எண்ணை உள்ளிடவும். OTP சரிபார்ப்புக்குப் பிறகே எண் மாறும்.',
    otpSent: 'புதிய மொபைல் எண்ணிற்கு சரிபார்ப்பு குறியீடு அனுப்பப்பட்டது.',
    otpExpires: 'இது 5 நிமிடங்களில் காலாவதியாகும்.',
    mobileUpdated: 'மொபைல் எண் வெற்றிகரமாக புதுப்பிக்கப்பட்டது.',

    logout: 'பாதுகாப்பாக வெளியேறு',
    academicPrototype: 'கல்வி முன்மாதிரி',
    electionInformation: 'தேர்தல் தகவல்',
    loadingDashboard: 'வாக்காளர் முகப்புப் பலகை ஏற்றப்படுகிறது...',
    noElections: 'தற்போது தகுதியான தேர்தல்கள் எதுவும் இல்லை.',
    retry: 'மீண்டும் முயற்சிக்கவும்',
  },

  te: {
    title: 'ఓటరు డ్యాష్‌బోర్డ్',
    welcome: 'స్వాగతం',
    commandCenter: 'మీ సురక్షిత ఎన్నికల నియంత్రణ కేంద్రం',
    active: 'సక్రియం',

    votingJourney: 'ఓటింగ్ దశలు',
    accountVerified: 'ఖాతా ధృవీకరించబడింది',
    accountReady: 'మీరు ఓటు వేయడానికి సిద్ధంగా ఉన్నారు.',
    electionStatus: 'ఎన్నిక స్థితి',
    pollsOpen: 'పోలింగ్ తెరిచి ఉంది.',
    chooseCandidate: 'అభ్యర్థిని ఎంచుకోండి',
    reviewVote: 'మీ ఓటును సమీక్షించండి',
    castVote: 'మీ ఓటును నమోదు చేయండి',

    officialResults: 'అధికారిక ఫలితాలు',
    resultsAvailable: 'ఎన్నికల అధికారం ప్రచురించిన తర్వాత అందుబాటులో ఉంటాయి.',
    viewResults: 'ఫలితాలను చూడండి',
    locked: 'లాక్ చేయబడింది',

    security: 'భద్రత',
    faceSecurity: 'ముఖ భద్రత',
    faceSecurityDescription: 'సురక్షిత ముఖ ధృవీకరణ మరియు నమోదు సాధనాలను తెరవండి.',

    voterProfile: 'నా ఓటరు ప్రొఫైల్',
    email: 'ఇమెయిల్',
    mobile: 'మొబైల్',
    state: 'రాష్ట్రం',
    constituency: 'నియోజకవర్గం',
    viewAllDetails: 'అన్ని వివరాలను చూడండి',

    profileTitle: 'మీ ఓటరు ప్రొఫైల్',
    profileSubtitle: 'సంప్రదింపు వివరాలను నవీకరించవచ్చు. గుర్తింపు వివరాలు రక్షించబడ్డాయి.',
    fullName: 'పూర్తి పేరు',
    voterId: 'ఓటరు ఐడి',
    dateOfBirth: 'పుట్టిన తేదీ',
    verification: 'ధృవీకరణ',
    notProvided: 'అందించలేదు',
    notAvailable: 'అందుబాటులో లేదు',

    editable: 'సవరించవచ్చు',
    edit: 'సవరించు',
    saveEmail: 'ఇమెయిల్ సేవ్ చేయండి',
    cancel: 'రద్దు చేయండి',
    close: 'మూసివేయండి',
    emailPlaceholder: 'ఇమెయిల్ చిరునామాను నమోదు చేయండి',
    emailHint: 'ఇమెయిల్ ఇవ్వకూడదనుకుంటే ఖాళీగా ఉంచండి.',
    emailUpdated: 'ఇమెయిల్ విజయవంతంగా నవీకరించబడింది.',
    emailRemoved: 'ఇమెయిల్ విజయవంతంగా తొలగించబడింది.',

    otpRequired: 'OTP అవసరం',
    change: 'మార్చండి',
    newMobile: 'కొత్త మొబైల్ నంబర్',
    currentPassword: 'ప్రస్తుత పాస్‌వర్డ్',
    sendOtp: 'OTP పంపండి',
    verifyOtp: 'OTP ధృవీకరించండి',
    otpPlaceholder: '6 అంకెల OTP',
    mobileHint: 'దేశ కోడ్‌తో కొత్త నంబర్‌ను నమోదు చేయండి. OTP ధృవీకరణ తర్వాత మాత్రమే నంబర్ మారుతుంది.',
    otpSent: 'కొత్త మొబైల్ నంబర్‌కు ధృవీకరణ కోడ్ పంపబడింది.',
    otpExpires: 'ఇది 5 నిమిషాల్లో గడువు ముగుస్తుంది.',
    mobileUpdated: 'మొబైల్ నంబర్ విజయవంతంగా నవీకరించబడింది.',

    logout: 'సురక్షితంగా లాగ్ అవుట్ చేయండి',
    academicPrototype: 'విద్యా ప్రోటోటైప్',
    electionInformation: 'ఎన్నికల సమాచారం',
    loadingDashboard: 'ఓటరు డ్యాష్‌బోర్డ్ లోడ్ అవుతోంది...',
    noElections: 'ప్రస్తుతం అర్హమైన ఎన్నికలు అందుబాటులో లేవు.',
    retry: 'మళ్లీ ప్రయత్నించండి',
  },
};

for (const [code, dashboardText] of Object.entries(dashboardTranslations)) {
  translations[code].dashboard = {
    ...translations[code].dashboard,
    ...dashboardText,
  };
}


const dashboardRemainingTranslations = {
  en: {
    verificationRejected: "Verification rejected",
    verificationPending: "Verification pending",
    votingAccessBlocked: "Voting access is blocked",
    adminReviewRequired: "Administrator review required",
    candidateSelected: "Candidate selected",
    selectCandidate: "Select a candidate",
    reviewAndVote: "Review and cast your vote",
    yourVoteRecorded: "Your vote is recorded",
    voteRecorded: "Vote recorded",
    verificationRequired: "Verification required",
    voteSecurelyRecorded: "Your vote has been securely recorded.",
    votingLockedUntilVerified: "Voting remains locked until your eligibility is verified.",
    duplicateVotingBlocked: "Duplicate voting is blocked for this election.",
    adminMustCompleteReview: "An election administrator must complete the review.",
    checkAnnouncements: "Check official announcements for poll closing updates.",
    verificationRejectedTitle: "Voter verification was not approved",
    verificationPendingTitle: "Voter verification is pending",
    verificationRejectedDetail: "Voting access is blocked. Contact the election administrator if your registration details need correction.",
    verificationPendingDetail: "Your account is registered, but an election administrator must verify your eligibility before you can view candidates or vote.",
    publishedAfterBallotVerification: "Published after ballot verification",
    resultsPublishedText: "Verified vote totals and the official outcome are now available.",
    resultsPendingText: "Results will be published here once counting is complete.",
    faceEnrollmentTitle: "Face enrolment & liveness",
    faceEnrollmentPending: "Face enrolment becomes available after administrator verification.",
    openFaceEnrollment: "Open face enrolment",
    faceEnrollmentRequiresVerified: "Face enrolment requires verified voter status",
    noActiveElections: "No active elections",
    footerDisclaimer: "Academic prototype - not affiliated with the Election Commission of India.",
    asOf: "As of",
    voteRecordedFor: "Vote recorded for",
    verificationRequiredBeforeCandidates: "Verification required before viewing candidates",
    viewCandidatesFor: "View candidates for"
  },

  kn: {
    verificationRejected: "ಪರಿಶೀಲನೆ ತಿರಸ್ಕರಿಸಲಾಗಿದೆ",
    verificationPending: "ಪರಿಶೀಲನೆ ಬಾಕಿಯಿದೆ",
    votingAccessBlocked: "ಮತದಾನ ಪ್ರವೇಶ ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ",
    adminReviewRequired: "ನಿರ್ವಾಹಕರ ಪರಿಶೀಲನೆ ಅಗತ್ಯವಿದೆ",
    candidateSelected: "ಅಭ್ಯರ್ಥಿ ಆಯ್ಕೆ ಮಾಡಲಾಗಿದೆ",
    selectCandidate: "ಅಭ್ಯರ್ಥಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ",
    reviewAndVote: "ಪರಿಶೀಲಿಸಿ ಮತ ಚಲಾಯಿಸಿ",
    yourVoteRecorded: "ನಿಮ್ಮ ಮತ ದಾಖಲಾಗಿದೆ",
    voteRecorded: "ಮತ ದಾಖಲಾಗಿದೆ",
    verificationRequired: "ಪರಿಶೀಲನೆ ಅಗತ್ಯ",
    voteSecurelyRecorded: "ನಿಮ್ಮ ಮತವನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ದಾಖಲಿಸಲಾಗಿದೆ.",
    votingLockedUntilVerified: "ನಿಮ್ಮ ಅರ್ಹತೆ ಪರಿಶೀಲಿಸುವವರೆಗೆ ಮತದಾನ ಲಾಕ್ ಆಗಿರುತ್ತದೆ.",
    duplicateVotingBlocked: "ಈ ಚುನಾವಣೆಯಲ್ಲಿ ಮರುಮತದಾನವನ್ನು ತಡೆಯಲಾಗಿದೆ.",
    adminMustCompleteReview: "ಚುನಾವಣಾ ನಿರ್ವಾಹಕರು ಪರಿಶೀಲನೆಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಬೇಕು.",
    checkAnnouncements: "ಮತದಾನ ಮುಕ್ತಾಯದ ಮಾಹಿತಿಗಾಗಿ ಅಧಿಕೃತ ಪ್ರಕಟಣೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.",
    verificationRejectedTitle: "ಮತದಾರರ ಪರಿಶೀಲನೆ ಅನುಮೋದಿಸಲಿಲ್ಲ",
    verificationPendingTitle: "ಮತದಾರರ ಪರಿಶೀಲನೆ ಬಾಕಿಯಿದೆ",
    verificationRejectedDetail: "ಮತದಾನ ಪ್ರವೇಶ ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ. ನೋಂದಣಿ ವಿವರಗಳಲ್ಲಿ ತಿದ್ದುಪಡಿ ಬೇಕಿದ್ದರೆ ಚುನಾವಣಾ ನಿರ್ವಾಹಕರನ್ನು ಸಂಪರ್ಕಿಸಿ.",
    verificationPendingDetail: "ನಿಮ್ಮ ಖಾತೆ ನೋಂದಾಯಿಸಲಾಗಿದೆ, ಆದರೆ ಅಭ್ಯರ್ಥಿಗಳನ್ನು ನೋಡುವ ಅಥವಾ ಮತ ಚಲಾಯಿಸುವ ಮೊದಲು ಚುನಾವಣಾ ನಿರ್ವಾಹಕರು ನಿಮ್ಮ ಅರ್ಹತೆಯನ್ನು ಪರಿಶೀಲಿಸಬೇಕು.",
    publishedAfterBallotVerification: "ಬ್ಯಾಲೆಟ್ ಪರಿಶೀಲನೆಯ ನಂತರ ಪ್ರಕಟಿಸಲಾಗಿದೆ",
    resultsPublishedText: "ಪರಿಶೀಲಿಸಿದ ಮತ ಎಣಿಕೆ ಮತ್ತು ಅಧಿಕೃತ ಫಲಿತಾಂಶ ಈಗ ಲಭ್ಯವಿದೆ.",
    resultsPendingText: "ಎಣಿಕೆ ಪೂರ್ಣಗೊಂಡ ನಂತರ ಫಲಿತಾಂಶಗಳನ್ನು ಇಲ್ಲಿ ಪ್ರಕಟಿಸಲಾಗುತ್ತದೆ.",
    faceEnrollmentTitle: "ಮುಖ ನೋಂದಣಿ ಮತ್ತು ಜೀವಂತಿಕೆ ಪರಿಶೀಲನೆ",
    faceEnrollmentPending: "ನಿರ್ವಾಹಕರ ಪರಿಶೀಲನೆಯ ನಂತರ ಮುಖ ನೋಂದಣಿ ಲಭ್ಯವಾಗುತ್ತದೆ.",
    openFaceEnrollment: "ಮುಖ ನೋಂದಣಿ ತೆರೆಯಿರಿ",
    faceEnrollmentRequiresVerified: "ಮುಖ ನೋಂದಣಿಗೆ ಪರಿಶೀಲಿತ ಮತದಾರರ ಸ್ಥಿತಿ ಅಗತ್ಯ",
    noActiveElections: "ಸಕ್ರಿಯ ಚುನಾವಣೆಗಳಿಲ್ಲ",
    footerDisclaimer: "ಶೈಕ್ಷಣಿಕ ಮಾದರಿ - ಭಾರತದ ಚುನಾವಣಾ ಆಯೋಗದೊಂದಿಗೆ ಸಂಬಂಧ ಹೊಂದಿಲ್ಲ.",
    asOf: "ಸ್ಥಿತಿ ದಿನಾಂಕ:",
    voteRecordedFor: "ಮತ ದಾಖಲಾಗಿದೆ:",
    verificationRequiredBeforeCandidates: "ಅಭ್ಯರ್ಥಿಗಳನ್ನು ನೋಡುವ ಮೊದಲು ಪರಿಶೀಲನೆ ಅಗತ್ಯ",
    viewCandidatesFor: "ಅಭ್ಯರ್ಥಿಗಳನ್ನು ನೋಡಿ:"
  },

  hi: {
    verificationRejected: "सत्यापन अस्वीकृत",
    verificationPending: "सत्यापन लंबित",
    votingAccessBlocked: "मतदान की अनुमति अवरुद्ध है",
    adminReviewRequired: "प्रशासक की समीक्षा आवश्यक है",
    candidateSelected: "उम्मीदवार चुना गया",
    selectCandidate: "उम्मीदवार चुनें",
    reviewAndVote: "समीक्षा करें और मतदान करें",
    yourVoteRecorded: "आपका मत दर्ज हो चुका है",
    voteRecorded: "मत दर्ज हुआ",
    verificationRequired: "सत्यापन आवश्यक",
    voteSecurelyRecorded: "आपका मत सुरक्षित रूप से दर्ज किया गया है।",
    votingLockedUntilVerified: "आपकी पात्रता सत्यापित होने तक मतदान बंद रहेगा।",
    duplicateVotingBlocked: "इस चुनाव में दोबारा मतदान रोका गया है।",
    adminMustCompleteReview: "चुनाव प्रशासक को समीक्षा पूरी करनी होगी।",
    checkAnnouncements: "मतदान बंद होने की जानकारी के लिए आधिकारिक घोषणाएँ देखें।",
    verificationRejectedTitle: "मतदाता सत्यापन स्वीकृत नहीं हुआ",
    verificationPendingTitle: "मतदाता सत्यापन लंबित है",
    verificationRejectedDetail: "मतदान की अनुमति अवरुद्ध है। यदि पंजीकरण विवरण में सुधार चाहिए तो चुनाव प्रशासक से संपर्क करें।",
    verificationPendingDetail: "आपका खाता पंजीकृत है, लेकिन उम्मीदवार देखने या मतदान करने से पहले चुनाव प्रशासक को आपकी पात्रता सत्यापित करनी होगी।",
    publishedAfterBallotVerification: "मतपत्र सत्यापन के बाद प्रकाशित",
    resultsPublishedText: "सत्यापित मत संख्या और आधिकारिक परिणाम अब उपलब्ध हैं।",
    resultsPendingText: "मतगणना पूरी होने के बाद परिणाम यहाँ प्रकाशित किए जाएंगे।",
    faceEnrollmentTitle: "चेहरा पंजीकरण और जीवंतता जांच",
    faceEnrollmentPending: "प्रशासक सत्यापन के बाद चेहरा पंजीकरण उपलब्ध होगा।",
    openFaceEnrollment: "चेहरा पंजीकरण खोलें",
    faceEnrollmentRequiresVerified: "चेहरा पंजीकरण के लिए सत्यापित मतदाता स्थिति आवश्यक है",
    noActiveElections: "कोई सक्रिय चुनाव नहीं",
    footerDisclaimer: "शैक्षणिक प्रोटोटाइप - भारत निर्वाचन आयोग से संबद्ध नहीं है।",
    asOf: "स्थिति दिनांक:",
    voteRecordedFor: "मत दर्ज हुआ:",
    verificationRequiredBeforeCandidates: "उम्मीदवार देखने से पहले सत्यापन आवश्यक",
    viewCandidatesFor: "उम्मीदवार देखें:"
  },

  ur: {
    verificationRejected: "تصدیق مسترد",
    verificationPending: "تصدیق زیر التوا",
    votingAccessBlocked: "ووٹنگ کی رسائی مسدود ہے",
    adminReviewRequired: "منتظم کی جانچ ضروری ہے",
    candidateSelected: "امیدوار منتخب ہو گیا",
    selectCandidate: "امیدوار منتخب کریں",
    reviewAndVote: "جائزہ لیں اور ووٹ دیں",
    yourVoteRecorded: "آپ کا ووٹ درج ہو گیا ہے",
    voteRecorded: "ووٹ درج ہو گیا",
    verificationRequired: "تصدیق ضروری ہے",
    voteSecurelyRecorded: "آپ کا ووٹ محفوظ طریقے سے درج ہو گیا ہے۔",
    votingLockedUntilVerified: "آپ کی اہلیت کی تصدیق تک ووٹنگ بند رہے گی۔",
    duplicateVotingBlocked: "اس انتخاب میں دوبارہ ووٹ دینا روکا گیا ہے۔",
    adminMustCompleteReview: "انتخابی منتظم کو جانچ مکمل کرنا ہوگی۔",
    checkAnnouncements: "پولنگ بند ہونے کی معلومات کے لیے سرکاری اعلانات دیکھیں۔",
    verificationRejectedTitle: "ووٹر کی تصدیق منظور نہیں ہوئی",
    verificationPendingTitle: "ووٹر کی تصدیق زیر التوا ہے",
    verificationRejectedDetail: "ووٹنگ کی رسائی مسدود ہے۔ اگر رجسٹریشن کی معلومات میں درستگی درکار ہو تو انتخابی منتظم سے رابطہ کریں۔",
    verificationPendingDetail: "آپ کا اکاؤنٹ رجسٹر ہے، لیکن امیدوار دیکھنے یا ووٹ دینے سے پہلے انتخابی منتظم کو آپ کی اہلیت کی تصدیق کرنی ہوگی۔",
    publishedAfterBallotVerification: "بیلٹ کی تصدیق کے بعد شائع",
    resultsPublishedText: "تصدیق شدہ ووٹوں کی تعداد اور سرکاری نتیجہ اب دستیاب ہے۔",
    resultsPendingText: "گنتی مکمل ہونے کے بعد نتائج یہاں شائع کیے جائیں گے۔",
    faceEnrollmentTitle: "چہرہ اندراج اور لائیونس جانچ",
    faceEnrollmentPending: "منتظم کی تصدیق کے بعد چہرہ اندراج دستیاب ہوگا۔",
    openFaceEnrollment: "چہرہ اندراج کھولیں",
    faceEnrollmentRequiresVerified: "چہرہ اندراج کے لیے تصدیق شدہ ووٹر حیثیت ضروری ہے",
    noActiveElections: "کوئی فعال انتخاب نہیں",
    footerDisclaimer: "تعلیمی پروٹوٹائپ - الیکشن کمیشن آف انڈیا سے وابستہ نہیں ہے۔",
    asOf: "تاریخ:",
    voteRecordedFor: "ووٹ درج ہوا:",
    verificationRequiredBeforeCandidates: "امیدوار دیکھنے سے پہلے تصدیق ضروری ہے",
    viewCandidatesFor: "امیدوار دیکھیں:"
  },

  ml: {
    verificationRejected: "സ്ഥിരീകരണം നിരസിച്ചു",
    verificationPending: "സ്ഥിരീകരണം ബാക്കിയുണ്ട്",
    votingAccessBlocked: "വോട്ടിംഗ് പ്രവേശനം തടഞ്ഞിരിക്കുന്നു",
    adminReviewRequired: "അഡ്മിനിസ്ട്രേറ്റർ പരിശോധന ആവശ്യമാണ്",
    candidateSelected: "സ്ഥാനാർത്ഥിയെ തിരഞ്ഞെടുത്തു",
    selectCandidate: "സ്ഥാനാർത്ഥിയെ തിരഞ്ഞെടുക്കുക",
    reviewAndVote: "പരിശോധിച്ച് വോട്ട് ചെയ്യുക",
    yourVoteRecorded: "നിങ്ങളുടെ വോട്ട് രേഖപ്പെടുത്തി",
    voteRecorded: "വോട്ട് രേഖപ്പെടുത്തി",
    verificationRequired: "സ്ഥിരീകരണം ആവശ്യമാണ്",
    voteSecurelyRecorded: "നിങ്ങളുടെ വോട്ട് സുരക്ഷിതമായി രേഖപ്പെടുത്തി.",
    votingLockedUntilVerified: "നിങ്ങളുടെ യോഗ്യത സ്ഥിരീകരിക്കുന്നതുവരെ വോട്ടിംഗ് ലോക്കായിരിക്കും.",
    duplicateVotingBlocked: "ഈ തിരഞ്ഞെടുപ്പിൽ വീണ്ടും വോട്ട് ചെയ്യുന്നത് തടഞ്ഞിരിക്കുന്നു.",
    adminMustCompleteReview: "തിരഞ്ഞെടുപ്പ് അഡ്മിനിസ്ട്രേറ്റർ പരിശോധന പൂർത്തിയാക്കണം.",
    checkAnnouncements: "വോട്ടെടുപ്പ് അവസാനിക്കുന്ന വിവരങ്ങൾക്ക് ഔദ്യോഗിക അറിയിപ്പുകൾ പരിശോധിക്കുക.",
    verificationRejectedTitle: "വോട്ടർ സ്ഥിരീകരണം അംഗീകരിച്ചില്ല",
    verificationPendingTitle: "വോട്ടർ സ്ഥിരീകരണം ബാക്കിയുണ്ട്",
    verificationRejectedDetail: "വോട്ടിംഗ് പ്രവേശനം തടഞ്ഞിരിക്കുന്നു. രജിസ്ട്രേഷൻ വിവരങ്ങൾ തിരുത്തേണ്ടതുണ്ടെങ്കിൽ തിരഞ്ഞെടുപ്പ് അഡ്മിനിസ്ട്രേറ്ററെ ബന്ധപ്പെടുക.",
    verificationPendingDetail: "നിങ്ങളുടെ അക്കൗണ്ട് രജിസ്റ്റർ ചെയ്തിട്ടുണ്ട്, പക്ഷേ സ്ഥാനാർത്ഥികളെ കാണാനോ വോട്ട് ചെയ്യാനോ മുമ്പ് തിരഞ്ഞെടുപ്പ് അഡ്മിനിസ്ട്രേറ്റർ നിങ്ങളുടെ യോഗ്യത സ്ഥിരീകരിക്കണം.",
    publishedAfterBallotVerification: "ബാലറ്റ് പരിശോധനയ്ക്ക് ശേഷം പ്രസിദ്ധീകരിച്ചു",
    resultsPublishedText: "സ്ഥിരീകരിച്ച വോട്ടെണ്ണവും ഔദ്യോഗിക ഫലവും ഇപ്പോൾ ലഭ്യമാണ്.",
    resultsPendingText: "എണ്ണൽ പൂർത്തിയായ ശേഷം ഫലങ്ങൾ ഇവിടെ പ്രസിദ്ധീകരിക്കും.",
    faceEnrollmentTitle: "മുഖ എൻറോൾമെന്റും ലൈവ്നസ് പരിശോധനയും",
    faceEnrollmentPending: "അഡ്മിനിസ്ട്രേറ്റർ സ്ഥിരീകരണത്തിന് ശേഷം മുഖ എൻറോൾമെന്റ് ലഭ്യമാകും.",
    openFaceEnrollment: "മുഖ എൻറോൾമെന്റ് തുറക്കുക",
    faceEnrollmentRequiresVerified: "മുഖ എൻറോൾമെന്റിന് സ്ഥിരീകരിച്ച വോട്ടർ നില ആവശ്യമാണ്",
    noActiveElections: "സജീവ തിരഞ്ഞെടുപ്പുകളില്ല",
    footerDisclaimer: "അക്കാദമിക് പ്രോട്ടോടൈപ്പ് - ഇന്ത്യയുടെ തിരഞ്ഞെടുപ്പ് കമ്മീഷനുമായി ബന്ധമില്ല.",
    asOf: "സ്ഥിതി തീയതി:",
    voteRecordedFor: "വോട്ട് രേഖപ്പെടുത്തി:",
    verificationRequiredBeforeCandidates: "സ്ഥാനാർത്ഥികളെ കാണുന്നതിന് മുമ്പ് സ്ഥിരീകരണം ആവശ്യമാണ്",
    viewCandidatesFor: "സ്ഥാനാർത്ഥികളെ കാണുക:"
  },

  ta: {
    verificationRejected: "சரிபார்ப்பு நிராகரிக்கப்பட்டது",
    verificationPending: "சரிபார்ப்பு நிலுவையில் உள்ளது",
    votingAccessBlocked: "வாக்களிப்பு அணுகல் தடுக்கப்பட்டுள்ளது",
    adminReviewRequired: "நிர்வாகி மதிப்பாய்வு தேவை",
    candidateSelected: "வேட்பாளர் தேர்ந்தெடுக்கப்பட்டார்",
    selectCandidate: "வேட்பாளரைத் தேர்ந்தெடுக்கவும்",
    reviewAndVote: "மதிப்பாய்வு செய்து வாக்களிக்கவும்",
    yourVoteRecorded: "உங்கள் வாக்கு பதிவு செய்யப்பட்டது",
    voteRecorded: "வாக்கு பதிவு செய்யப்பட்டது",
    verificationRequired: "சரிபார்ப்பு தேவை",
    voteSecurelyRecorded: "உங்கள் வாக்கு பாதுகாப்பாக பதிவு செய்யப்பட்டுள்ளது.",
    votingLockedUntilVerified: "உங்கள் தகுதி சரிபார்க்கப்படும் வரை வாக்களிப்பு பூட்டப்பட்டிருக்கும்.",
    duplicateVotingBlocked: "இந்தத் தேர்தலில் மீண்டும் வாக்களிப்பது தடுக்கப்பட்டுள்ளது.",
    adminMustCompleteReview: "தேர்தல் நிர்வாகி மதிப்பாய்வை முடிக்க வேண்டும்.",
    checkAnnouncements: "வாக்குப்பதிவு முடியும் தகவல்களுக்கு அதிகாரப்பூர்வ அறிவிப்புகளைப் பார்க்கவும்.",
    verificationRejectedTitle: "வாக்காளர் சரிபார்ப்பு அங்கீகரிக்கப்படவில்லை",
    verificationPendingTitle: "வாக்காளர் சரிபார்ப்பு நிலுவையில் உள்ளது",
    verificationRejectedDetail: "வாக்களிப்பு அணுகல் தடுக்கப்பட்டுள்ளது. பதிவு விவரங்களில் திருத்தம் தேவைப்பட்டால் தேர்தல் நிர்வாகியைத் தொடர்புகொள்ளவும்.",
    verificationPendingDetail: "உங்கள் கணக்கு பதிவு செய்யப்பட்டுள்ளது, ஆனால் வேட்பாளர்களைப் பார்க்க அல்லது வாக்களிக்க முன் தேர்தல் நிர்வாகி உங்கள் தகுதியை சரிபார்க்க வேண்டும்.",
    publishedAfterBallotVerification: "வாக்குச்சீட்டு சரிபார்ப்புக்குப் பிறகு வெளியிடப்பட்டது",
    resultsPublishedText: "சரிபார்க்கப்பட்ட வாக்கு எண்ணிக்கையும் அதிகாரப்பூர்வ முடிவும் இப்போது கிடைக்கின்றன.",
    resultsPendingText: "எண்ணிக்கை முடிந்ததும் முடிவுகள் இங்கே வெளியிடப்படும்.",
    faceEnrollmentTitle: "முகப் பதிவு மற்றும் உயிர்மைச் சரிபார்ப்பு",
    faceEnrollmentPending: "நிர்வாகி சரிபார்ப்பிற்குப் பிறகு முகப் பதிவு கிடைக்கும்.",
    openFaceEnrollment: "முகப் பதிவைத் திறக்கவும்",
    faceEnrollmentRequiresVerified: "முகப் பதிவுக்கு சரிபார்க்கப்பட்ட வாக்காளர் நிலை தேவை",
    noActiveElections: "செயலில் உள்ள தேர்தல்கள் இல்லை",
    footerDisclaimer: "கல்வி முன்மாதிரி - இந்திய தேர்தல் ஆணையத்துடன் தொடர்பில்லை.",
    asOf: "நிலை தேதி:",
    voteRecordedFor: "வாக்கு பதிவு:",
    verificationRequiredBeforeCandidates: "வேட்பாளர்களைப் பார்ப்பதற்கு முன் சரிபார்ப்பு தேவை",
    viewCandidatesFor: "வேட்பாளர்களைப் பார்க்கவும்:"
  },

  te: {
    verificationRejected: "ధృవీకరణ తిరస్కరించబడింది",
    verificationPending: "ధృవీకరణ పెండింగ్‌లో ఉంది",
    votingAccessBlocked: "ఓటింగ్ ప్రాప్యత నిరోధించబడింది",
    adminReviewRequired: "నిర్వాహక సమీక్ష అవసరం",
    candidateSelected: "అభ్యర్థి ఎంపికయ్యారు",
    selectCandidate: "అభ్యర్థిని ఎంచుకోండి",
    reviewAndVote: "సమీక్షించి ఓటు వేయండి",
    yourVoteRecorded: "మీ ఓటు నమోదు చేయబడింది",
    voteRecorded: "ఓటు నమోదు చేయబడింది",
    verificationRequired: "ధృవీకరణ అవసరం",
    voteSecurelyRecorded: "మీ ఓటు సురక్షితంగా నమోదు చేయబడింది.",
    votingLockedUntilVerified: "మీ అర్హత ధృవీకరించబడే వరకు ఓటింగ్ లాక్‌లో ఉంటుంది.",
    duplicateVotingBlocked: "ఈ ఎన్నికలో మళ్లీ ఓటు వేయడం నిరోధించబడింది.",
    adminMustCompleteReview: "ఎన్నికల నిర్వాహకుడు సమీక్షను పూర్తి చేయాలి.",
    checkAnnouncements: "పోలింగ్ ముగింపు సమాచారం కోసం అధికారిక ప్రకటనలను చూడండి.",
    verificationRejectedTitle: "ఓటరు ధృవీకరణ ఆమోదించబడలేదు",
    verificationPendingTitle: "ఓటరు ధృవీకరణ పెండింగ్‌లో ఉంది",
    verificationRejectedDetail: "ఓటింగ్ ప్రాప్యత నిరోధించబడింది. నమోదు వివరాలకు సవరణ అవసరమైతే ఎన్నికల నిర్వాహకుడిని సంప్రదించండి.",
    verificationPendingDetail: "మీ ఖాతా నమోదు చేయబడింది, కానీ అభ్యర్థులను చూడటానికి లేదా ఓటు వేయటానికి ముందు ఎన్నికల నిర్వాహకుడు మీ అర్హతను ధృవీకరించాలి.",
    publishedAfterBallotVerification: "బ్యాలెట్ ధృవీకరణ తర్వాత ప్రచురించబడింది",
    resultsPublishedText: "ధృవీకరించిన ఓట్ల సంఖ్య మరియు అధికారిక ఫలితం ఇప్పుడు అందుబాటులో ఉన్నాయి.",
    resultsPendingText: "లెక్కింపు పూర్తైన తర్వాత ఫలితాలు ఇక్కడ ప్రచురించబడతాయి.",
    faceEnrollmentTitle: "ముఖ నమోదు మరియు లైవ్‌నెస్ ధృవీకరణ",
    faceEnrollmentPending: "నిర్వాహక ధృవీకరణ తర్వాత ముఖ నమోదు అందుబాటులో ఉంటుంది.",
    openFaceEnrollment: "ముఖ నమోదు తెరవండి",
    faceEnrollmentRequiresVerified: "ముఖ నమోదుకు ధృవీకరించబడిన ఓటరు స్థితి అవసరం",
    noActiveElections: "సక్రియ ఎన్నికలు లేవు",
    footerDisclaimer: "విద్యా ప్రోటోటైప్ - భారత ఎన్నికల సంఘంతో అనుబంధం లేదు.",
    asOf: "స్థితి తేదీ:",
    voteRecordedFor: "ఓటు నమోదు:",
    verificationRequiredBeforeCandidates: "అభ్యర్థులను చూడటానికి ముందు ధృవీకరణ అవసరం",
    viewCandidatesFor: "అభ్యర్థులను చూడండి:"
  }
};

for (
  const [code, dashboardText]
  of Object.entries(
    dashboardRemainingTranslations
  )
) {
  translations[code].dashboard = {
    ...translations[code].dashboard,
    ...dashboardText,
  };
}



const dashboardVoiceTranslations = {
  en: {
    readPage: 'Read this page',
    stopVoice: 'Stop voice',
  },

  kn: {
    readPage: 'ಈ ಪುಟವನ್ನು ಓದಿ',
    stopVoice: 'ಧ್ವನಿ ನಿಲ್ಲಿಸಿ',
  },

  hi: {
    readPage: 'इस पेज को पढ़ें',
    stopVoice: 'आवाज़ रोकें',
  },

  ur: {
    readPage: 'یہ صفحہ پڑھیں',
    stopVoice: 'آواز روکیں',
  },

  ml: {
    readPage: 'ഈ പേജ് വായിക്കുക',
    stopVoice: 'ശബ്ദം നിർത്തുക',
  },

  ta: {
    readPage: 'இந்தப் பக்கத்தை வாசிக்கவும்',
    stopVoice: 'குரலை நிறுத்தவும்',
  },

  te: {
    readPage: 'ఈ పేజీని చదవండి',
    stopVoice: 'వాయిస్ ఆపండి',
  },
};

for (
  const [code, voiceText]
  of Object.entries(
    dashboardVoiceTranslations
  )
) {
  translations[code].dashboard = {
    ...translations[code].dashboard,
    ...voiceText,
  };
}

const candidateTranslations = {
  en: {
    chooseTitle: 'Choose your candidate',
    selectOne: 'Select one candidate to continue.',
    viewProfile: 'View profile',
    reviewSelection: 'Review selection',
    choicePrivate: 'Your choice stays private. You will review it before casting your vote.',
    profileTitle: 'Candidate profile',
    candidateInformation: 'Candidate information',
    background: 'Background',
    informationAreas: 'Information areas',
    compareCandidates: 'Compare candidates',
    compareIntro: 'Review the same information for every candidate before making your selection.',
    compareNeutral: 'Candidates are displayed using the same information fields. SecureVote does not rank or recommend candidates.',
    closeComparison: 'Close candidate comparison',
    select: 'Select',
    candidatePhoto: 'Candidate photo',
    activeElection: 'Active election',
    yourConstituency: 'Your constituency',
    reviewBeforeCast: 'Review before you cast. Your choice remains private.',
    comparePrivacy: 'Your candidate choice remains private. You can review your selection before casting your vote.',
    startSecureVoting: 'Start secure voting',
    secureIdentityCheck: 'Secure identity check in progress',
    cameraPrivacy: 'Your camera will remain active while you review candidates and cast your vote. Face analysis stays in this browser; video and photographs are not recorded or stored.',
    choicesNeverSent: 'Candidate choices are never sent to the face-verification endpoint.',
    blinkInstruction: 'Look at the camera and blink once naturally.',
    correctCamera: 'Correct the camera warning to continue.',
    restartSession: 'Cancel and restart the secure session.',
    preparingModels: 'Please keep this page open while the local models prepare.',
    cancelSecureSession: 'Cancel secure session',
    returnDashboard: 'Return to dashboard',
    loadingCandidates: 'Loading candidates...',
  },

  kn: {
    chooseTitle: 'ನಿಮ್ಮ ಅಭ್ಯರ್ಥಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ',
    selectOne: 'ಮುಂದುವರಿಸಲು ಒಬ್ಬ ಅಭ್ಯರ್ಥಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.',
    viewProfile: 'ಪ್ರೊಫೈಲ್ ನೋಡಿ',
    reviewSelection: 'ಆಯ್ಕೆಯನ್ನು ಪರಿಶೀಲಿಸಿ',
    choicePrivate: 'ನಿಮ್ಮ ಆಯ್ಕೆ ಖಾಸಗಿಯಾಗಿದೆ. ಮತ ಚಲಾಯಿಸುವ ಮೊದಲು ನೀವು ಅದನ್ನು ಪರಿಶೀಲಿಸಬಹುದು.',
    profileTitle: 'ಅಭ್ಯರ್ಥಿಯ ಪ್ರೊಫೈಲ್',
    candidateInformation: 'ಅಭ್ಯರ್ಥಿಯ ಮಾಹಿತಿ',
    background: 'ಹಿನ್ನೆಲೆ',
    informationAreas: 'ಮಾಹಿತಿ ವಿಭಾಗಗಳು',
    compareCandidates: 'ಅಭ್ಯರ್ಥಿಗಳನ್ನು ಹೋಲಿಸಿ',
    compareIntro: 'ಆಯ್ಕೆ ಮಾಡುವ ಮೊದಲು ಪ್ರತಿಯೊಬ್ಬ ಅಭ್ಯರ್ಥಿಯ ಒಂದೇ ರೀತಿಯ ಮಾಹಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಿ.',
    compareNeutral: 'ಎಲ್ಲಾ ಅಭ್ಯರ್ಥಿಗಳಿಗೆ ಒಂದೇ ಮಾಹಿತಿ ವಿಭಾಗಗಳನ್ನು ತೋರಿಸಲಾಗುತ್ತದೆ. SecureVote ಯಾವುದೇ ಅಭ್ಯರ್ಥಿಯನ್ನು ಶ್ರೇಣೀಕರಿಸುವುದಿಲ್ಲ ಅಥವಾ ಶಿಫಾರಸು ಮಾಡುವುದಿಲ್ಲ.',
    closeComparison: 'ಅಭ್ಯರ್ಥಿ ಹೋಲಿಕೆಯನ್ನು ಮುಚ್ಚಿ',
    select: 'ಆಯ್ಕೆಮಾಡಿ',
    candidatePhoto: 'ಅಭ್ಯರ್ಥಿಯ ಚಿತ್ರ',
    activeElection: 'ಸಕ್ರಿಯ ಚುನಾವಣೆ',
    yourConstituency: 'ನಿಮ್ಮ ಮತಕ್ಷೇತ್ರ',
    reviewBeforeCast: 'ಮತ ಚಲಾಯಿಸುವ ಮೊದಲು ಪರಿಶೀಲಿಸಿ. ನಿಮ್ಮ ಆಯ್ಕೆ ಖಾಸಗಿಯಾಗಿದೆ.',
    comparePrivacy: 'ನಿಮ್ಮ ಅಭ್ಯರ್ಥಿ ಆಯ್ಕೆ ಖಾಸಗಿಯಾಗಿದೆ. ಮತ ಚಲಾಯಿಸುವ ಮೊದಲು ಅದನ್ನು ಪರಿಶೀಲಿಸಬಹುದು.',
    startSecureVoting: 'ಸುರಕ್ಷಿತ ಮತದಾನ ಪ್ರಾರಂಭಿಸಿ',
    secureIdentityCheck: 'ಸುರಕ್ಷಿತ ಗುರುತು ಪರಿಶೀಲನೆ ನಡೆಯುತ್ತಿದೆ',
    cameraPrivacy: 'ಅಭ್ಯರ್ಥಿಗಳನ್ನು ಪರಿಶೀಲಿಸುವಾಗ ಮತ್ತು ಮತ ಚಲಾಯಿಸುವಾಗ ನಿಮ್ಮ ಕ್ಯಾಮೆರಾ ಸಕ್ರಿಯವಾಗಿರುತ್ತದೆ. ಮುಖ ವಿಶ್ಲೇಷಣೆ ಈ ಬ್ರೌಸರ್‌ನಲ್ಲೇ ನಡೆಯುತ್ತದೆ; ವೀಡಿಯೊ ಅಥವಾ ಚಿತ್ರಗಳನ್ನು ಸಂಗ್ರಹಿಸಲಾಗುವುದಿಲ್ಲ.',
    choicesNeverSent: 'ಅಭ್ಯರ್ಥಿ ಆಯ್ಕೆಗಳು ಮುಖ ಪರಿಶೀಲನಾ ಸೇವೆಗೆ ಕಳುಹಿಸಲಾಗುವುದಿಲ್ಲ.',
    blinkInstruction: 'ಕ್ಯಾಮೆರಾವನ್ನು ನೋಡಿ ಮತ್ತು ಸಹಜವಾಗಿ ಒಮ್ಮೆ ಕಣ್ಣು ಮಿಟುಕಿಸಿ.',
    correctCamera: 'ಮುಂದುವರಿಸಲು ಕ್ಯಾಮೆರಾ ಎಚ್ಚರಿಕೆಯನ್ನು ಸರಿಪಡಿಸಿ.',
    restartSession: 'ಸುರಕ್ಷಿತ ಸೆಷನ್ ರದ್ದು ಮಾಡಿ ಮತ್ತೆ ಪ್ರಾರಂಭಿಸಿ.',
    preparingModels: 'ಸ್ಥಳೀಯ ಮಾದರಿಗಳು ಸಿದ್ಧವಾಗುವವರೆಗೆ ಈ ಪುಟವನ್ನು ತೆರೆದಿಡಿ.',
    cancelSecureSession: 'ಸುರಕ್ಷಿತ ಸೆಷನ್ ರದ್ದುಮಾಡಿ',
    returnDashboard: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗೆ ಹಿಂತಿರುಗಿ',
    loadingCandidates: 'ಅಭ್ಯರ್ಥಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...',
  },

  hi: {
    chooseTitle: 'अपना उम्मीदवार चुनें',
    selectOne: 'आगे बढ़ने के लिए एक उम्मीदवार चुनें।',
    viewProfile: 'प्रोफ़ाइल देखें',
    reviewSelection: 'चयन की समीक्षा करें',
    choicePrivate: 'आपका चयन निजी रहता है। वोट डालने से पहले आप इसकी समीक्षा करेंगे।',
    profileTitle: 'उम्मीदवार प्रोफ़ाइल',
    candidateInformation: 'उम्मीदवार की जानकारी',
    background: 'पृष्ठभूमि',
    informationAreas: 'जानकारी के क्षेत्र',
    compareCandidates: 'उम्मीदवारों की तुलना करें',
    compareIntro: 'अपना चयन करने से पहले प्रत्येक उम्मीदवार की समान जानकारी देखें।',
    compareNeutral: 'सभी उम्मीदवारों के लिए समान जानकारी दिखाई जाती है। SecureVote किसी उम्मीदवार को रैंक या सुझाता नहीं है।',
    closeComparison: 'उम्मीदवार तुलना बंद करें',
    select: 'चुनें',
    candidatePhoto: 'उम्मीदवार की तस्वीर',
    activeElection: 'सक्रिय चुनाव',
    yourConstituency: 'आपका निर्वाचन क्षेत्र',
    reviewBeforeCast: 'वोट डालने से पहले समीक्षा करें। आपका चयन निजी रहता है।',
    comparePrivacy: 'आपका उम्मीदवार चयन निजी रहता है। वोट डालने से पहले आप इसकी समीक्षा कर सकते हैं।',
    startSecureVoting: 'सुरक्षित मतदान शुरू करें',
    secureIdentityCheck: 'सुरक्षित पहचान जाँच जारी है',
    cameraPrivacy: 'उम्मीदवारों की समीक्षा और मतदान के दौरान आपका कैमरा सक्रिय रहेगा। चेहरे का विश्लेषण इसी ब्राउज़र में होता है; वीडियो या तस्वीरें रिकॉर्ड या संग्रहीत नहीं की जातीं।',
    choicesNeverSent: 'उम्मीदवार चयन कभी भी चेहरा-सत्यापन सेवा को नहीं भेजे जाते।',
    blinkInstruction: 'कैमरे की ओर देखें और स्वाभाविक रूप से एक बार पलक झपकाएँ।',
    correctCamera: 'आगे बढ़ने के लिए कैमरा चेतावनी ठीक करें।',
    restartSession: 'सुरक्षित सत्र रद्द करके दोबारा शुरू करें।',
    preparingModels: 'स्थानीय मॉडल तैयार होने तक इस पेज को खुला रखें।',
    cancelSecureSession: 'सुरक्षित सत्र रद्द करें',
    returnDashboard: 'डैशबोर्ड पर वापस जाएँ',
    loadingCandidates: 'उम्मीदवार लोड हो रहे हैं...',
  },

  ur: {
    chooseTitle: 'اپنا امیدوار منتخب کریں',
    selectOne: 'جاری رکھنے کے لیے ایک امیدوار منتخب کریں۔',
    viewProfile: 'پروفائل دیکھیں',
    reviewSelection: 'انتخاب کا جائزہ لیں',
    choicePrivate: 'آپ کا انتخاب نجی رہتا ہے۔ ووٹ ڈالنے سے پہلے آپ اس کا جائزہ لیں گے۔',
    profileTitle: 'امیدوار کا پروفائل',
    candidateInformation: 'امیدوار کی معلومات',
    background: 'پس منظر',
    informationAreas: 'معلومات کے شعبے',
    compareCandidates: 'امیدواروں کا موازنہ کریں',
    compareIntro: 'انتخاب کرنے سے پہلے ہر امیدوار کی یکساں معلومات کا جائزہ لیں۔',
    compareNeutral: 'تمام امیدواروں کے لیے ایک جیسے معلوماتی شعبے دکھائے جاتے ہیں۔ SecureVote کسی امیدوار کی درجہ بندی یا سفارش نہیں کرتا۔',
    closeComparison: 'امیدواروں کا موازنہ بند کریں',
    select: 'منتخب کریں',
    candidatePhoto: 'امیدوار کی تصویر',
    activeElection: 'فعال انتخاب',
    yourConstituency: 'آپ کا حلقہ',
    reviewBeforeCast: 'ووٹ ڈالنے سے پہلے جائزہ لیں۔ آپ کا انتخاب نجی رہتا ہے۔',
    comparePrivacy: 'آپ کا امیدوار کا انتخاب نجی رہتا ہے۔ ووٹ ڈالنے سے پہلے آپ اس کا جائزہ لے سکتے ہیں۔',
    startSecureVoting: 'محفوظ ووٹنگ شروع کریں',
    secureIdentityCheck: 'محفوظ شناخت کی جانچ جاری ہے',
    cameraPrivacy: 'امیدواروں کا جائزہ لینے اور ووٹ ڈالنے کے دوران کیمرا فعال رہے گا۔ چہرے کا تجزیہ اسی براؤزر میں ہوتا ہے؛ ویڈیو یا تصاویر ریکارڈ یا محفوظ نہیں کی جاتیں۔',
    choicesNeverSent: 'امیدوار کا انتخاب چہرے کی تصدیق کے نظام کو نہیں بھیجا جاتا۔',
    blinkInstruction: 'کیمرا کی طرف دیکھیں اور قدرتی طور پر ایک بار پلک جھپکائیں۔',
    correctCamera: 'جاری رکھنے کے لیے کیمرا انتباہ درست کریں۔',
    restartSession: 'محفوظ سیشن منسوخ کرکے دوبارہ شروع کریں۔',
    preparingModels: 'مقامی ماڈلز تیار ہونے تک یہ صفحہ کھلا رکھیں۔',
    cancelSecureSession: 'محفوظ سیشن منسوخ کریں',
    returnDashboard: 'ڈیش بورڈ پر واپس جائیں',
    loadingCandidates: 'امیدوار لوڈ ہو رہے ہیں...',
  },

  ml: {
    chooseTitle: 'നിങ്ങളുടെ സ്ഥാനാർത്ഥിയെ തിരഞ്ഞെടുക്കുക',
    selectOne: 'തുടരാൻ ഒരു സ്ഥാനാർത്ഥിയെ തിരഞ്ഞെടുക്കുക.',
    viewProfile: 'പ്രൊഫൈൽ കാണുക',
    reviewSelection: 'തിരഞ്ഞെടുപ്പ് പരിശോധിക്കുക',
    choicePrivate: 'നിങ്ങളുടെ തിരഞ്ഞെടുപ്പ് സ്വകാര്യമാണ്. വോട്ട് രേഖപ്പെടുത്തുന്നതിന് മുമ്പ് അത് പരിശോധിക്കാം.',
    profileTitle: 'സ്ഥാനാർത്ഥിയുടെ പ്രൊഫൈൽ',
    candidateInformation: 'സ്ഥാനാർത്ഥിയുടെ വിവരം',
    background: 'പശ്ചാത്തലം',
    informationAreas: 'വിവര മേഖലകൾ',
    compareCandidates: 'സ്ഥാനാർത്ഥികളെ താരതമ്യം ചെയ്യുക',
    compareIntro: 'തിരഞ്ഞെടുക്കുന്നതിന് മുമ്പ് ഓരോ സ്ഥാനാർത്ഥിയുടെയും ഒരേ രീതിയിലുള്ള വിവരങ്ങൾ പരിശോധിക്കുക.',
    compareNeutral: 'എല്ലാ സ്ഥാനാർത്ഥികൾക്കും ഒരേ വിവരവിഭാഗങ്ങളാണ് കാണിക്കുന്നത്. SecureVote ആരെയും റാങ്ക് ചെയ്യുകയോ ശുപാർശ ചെയ്യുകയോ ചെയ്യുന്നില്ല.',
    closeComparison: 'സ്ഥാനാർത്ഥി താരതമ്യം അടയ്ക്കുക',
    select: 'തിരഞ്ഞെടുക്കുക',
    candidatePhoto: 'സ്ഥാനാർത്ഥിയുടെ ചിത്രം',
    activeElection: 'സജീവ തിരഞ്ഞെടുപ്പ്',
    yourConstituency: 'നിങ്ങളുടെ നിയോജകമണ്ഡലം',
    reviewBeforeCast: 'വോട്ട് ചെയ്യുന്നതിന് മുമ്പ് പരിശോധിക്കുക. നിങ്ങളുടെ തിരഞ്ഞെടുപ്പ് സ്വകാര്യമാണ്.',
    comparePrivacy: 'നിങ്ങളുടെ സ്ഥാനാർത്ഥി തിരഞ്ഞെടുപ്പ് സ്വകാര്യമാണ്. വോട്ട് ചെയ്യുന്നതിന് മുമ്പ് അത് പരിശോധിക്കാം.',
    startSecureVoting: 'സുരക്ഷിത വോട്ടിംഗ് ആരംഭിക്കുക',
    secureIdentityCheck: 'സുരക്ഷിത തിരിച്ചറിയൽ പരിശോധന പുരോഗമിക്കുന്നു',
    cameraPrivacy: 'സ്ഥാനാർത്ഥികളെ പരിശോധിക്കുകയും വോട്ട് ചെയ്യുകയും ചെയ്യുമ്പോൾ ക്യാമറ സജീവമായിരിക്കും. മുഖ വിശകലനം ഈ ബ്രൗസറിനുള്ളിൽ നടക്കുന്നു; വീഡിയോയോ ചിത്രങ്ങളോ സൂക്ഷിക്കില്ല.',
    choicesNeverSent: 'സ്ഥാനാർത്ഥി തിരഞ്ഞെടുപ്പുകൾ മുഖ പരിശോധന സംവിധാനത്തിലേക്ക് അയക്കില്ല.',
    blinkInstruction: 'ക്യാമറയിലേക്ക് നോക്കി സ്വാഭാവികമായി ഒരിക്കൽ കണ്ണടയ്ക്കുക.',
    correctCamera: 'തുടരാൻ ക്യാമറ മുന്നറിയിപ്പ് പരിഹരിക്കുക.',
    restartSession: 'സുരക്ഷിത സെഷൻ റദ്ദാക്കി വീണ്ടും ആരംഭിക്കുക.',
    preparingModels: 'ലോക്കൽ മോഡലുകൾ തയ്യാറാകുന്നതുവരെ ഈ പേജ് തുറന്നുവയ്ക്കുക.',
    cancelSecureSession: 'സുരക്ഷിത സെഷൻ റദ്ദാക്കുക',
    returnDashboard: 'ഡാഷ്ബോർഡിലേക്ക് മടങ്ങുക',
    loadingCandidates: 'സ്ഥാനാർത്ഥികളെ ലോഡ് ചെയ്യുന്നു...',
  },

  ta: {
    chooseTitle: 'உங்கள் வேட்பாளரைத் தேர்ந்தெடுக்கவும்',
    selectOne: 'தொடர ஒரு வேட்பாளரைத் தேர்ந்தெடுக்கவும்.',
    viewProfile: 'சுயவிவரத்தைப் பார்க்கவும்',
    reviewSelection: 'தேர்வை மதிப்பாய்வு செய்யவும்',
    choicePrivate: 'உங்கள் தேர்வு தனிப்பட்டதாக இருக்கும். வாக்களிப்பதற்கு முன் அதை மதிப்பாய்வு செய்யலாம்.',
    profileTitle: 'வேட்பாளர் சுயவிவரம்',
    candidateInformation: 'வேட்பாளர் தகவல்',
    background: 'பின்னணி',
    informationAreas: 'தகவல் பகுதிகள்',
    compareCandidates: 'வேட்பாளர்களை ஒப்பிடவும்',
    compareIntro: 'தேர்வு செய்வதற்கு முன் ஒவ்வொரு வேட்பாளரின் ஒரே வகையான தகவல்களைப் பாருங்கள்.',
    compareNeutral: 'அனைத்து வேட்பாளர்களுக்கும் ஒரே தகவல் பகுதிகள் காட்டப்படும். SecureVote யாரையும் தரவரிசைப்படுத்தவோ பரிந்துரைக்கவோாது.',
    closeComparison: 'வேட்பாளர் ஒப்பீட்டை மூடவும்',
    select: 'தேர்ந்தெடுக்கவும்',
    candidatePhoto: 'வேட்பாளர் படம்',
    activeElection: 'செயலில் உள்ள தேர்தல்',
    yourConstituency: 'உங்கள் தொகுதி',
    reviewBeforeCast: 'வாக்களிப்பதற்கு முன் மதிப்பாய்வு செய்யவும். உங்கள் தேர்வு தனிப்பட்டதாக இருக்கும்.',
    comparePrivacy: 'உங்கள் வேட்பாளர் தேர்வு தனிப்பட்டதாக இருக்கும். வாக்களிப்பதற்கு முன் அதை மதிப்பாய்வு செய்யலாம்.',
    startSecureVoting: 'பாதுகாப்பான வாக்களிப்பை தொடங்கவும்',
    secureIdentityCheck: 'பாதுகாப்பான அடையாளச் சரிபார்ப்பு நடைபெறுகிறது',
    cameraPrivacy: 'வேட்பாளர்களைப் பார்ப்பதும் வாக்களிப்பதும் நடைபெறும் போது கேமரா செயலில் இருக்கும். முகப் பகுப்பாய்வு இந்த உலாவியிலேயே நடக்கும்; வீடியோ அல்லது புகைப்படங்கள் சேமிக்கப்படாது.',
    choicesNeverSent: 'வேட்பாளர் தேர்வுகள் முகச் சரிபார்ப்பு சேவைக்கு அனுப்பப்படாது.',
    blinkInstruction: 'கேமராவைப் பார்த்து இயல்பாக ஒருமுறை கண் சிமிட்டவும்.',
    correctCamera: 'தொடர கேமரா எச்சரிக்கையை சரிசெய்யவும்.',
    restartSession: 'பாதுகாப்பான அமர்வை ரத்து செய்து மீண்டும் தொடங்கவும்.',
    preparingModels: 'உள்ளூர் மாதிரிகள் தயாராகும் வரை இந்தப் பக்கத்தை திறந்தவாறு வைத்திருங்கள்.',
    cancelSecureSession: 'பாதுகாப்பான அமர்வை ரத்து செய்யவும்',
    returnDashboard: 'டாஷ்போர்டுக்கு திரும்பவும்',
    loadingCandidates: 'வேட்பாளர்கள் ஏற்றப்படுகின்றனர்...',
  },

  te: {
    chooseTitle: 'మీ అభ్యర్థిని ఎంచుకోండి',
    selectOne: 'కొనసాగడానికి ఒక అభ్యర్థిని ఎంచుకోండి.',
    viewProfile: 'ప్రొఫైల్ చూడండి',
    reviewSelection: 'ఎంపికను సమీక్షించండి',
    choicePrivate: 'మీ ఎంపిక గోప్యంగా ఉంటుంది. ఓటు వేయడానికి ముందు దాన్ని సమీక్షించవచ్చు.',
    profileTitle: 'అభ్యర్థి ప్రొఫైల్',
    candidateInformation: 'అభ్యర్థి సమాచారం',
    background: 'నేపథ్యం',
    informationAreas: 'సమాచార విభాగాలు',
    compareCandidates: 'అభ్యర్థులను పోల్చండి',
    compareIntro: 'ఎంపిక చేయడానికి ముందు ప్రతి అభ్యర్థికి సంబంధించిన ఒకే విధమైన సమాచారాన్ని పరిశీలించండి.',
    compareNeutral: 'అందరు అభ్యర్థులకు ఒకే సమాచార విభాగాలు చూపబడతాయి. SecureVote ఎవరినీ ర్యాంక్ చేయదు లేదా సిఫార్సు చేయదు.',
    closeComparison: 'అభ్యర్థుల పోలికను మూసివేయండి',
    select: 'ఎంచుకోండి',
    candidatePhoto: 'అభ్యర్థి చిత్రం',
    activeElection: 'సక్రియ ఎన్నిక',
    yourConstituency: 'మీ నియోజకవర్గం',
    reviewBeforeCast: 'ఓటు వేయడానికి ముందు సమీక్షించండి. మీ ఎంపిక గోప్యంగా ఉంటుంది.',
    comparePrivacy: 'మీ అభ్యర్థి ఎంపిక గోప్యంగా ఉంటుంది. ఓటు వేయడానికి ముందు దాన్ని సమీక్షించవచ్చు.',
    startSecureVoting: 'సురక్షిత ఓటింగ్ ప్రారంభించండి',
    secureIdentityCheck: 'సురక్షిత గుర్తింపు తనిఖీ కొనసాగుతోంది',
    cameraPrivacy: 'అభ్యర్థులను పరిశీలించేటప్పుడు మరియు ఓటు వేస్తున్నప్పుడు కెమెరా సక్రియంగా ఉంటుంది. ముఖ విశ్లేషణ ఈ బ్రౌజర్‌లోనే జరుగుతుంది; వీడియోలు లేదా చిత్రాలు నిల్వ చేయబడవు.',
    choicesNeverSent: 'అభ్యర్థి ఎంపికలు ముఖ ధృవీకరణ సేవకు పంపబడవు.',
    blinkInstruction: 'కెమెరాను చూసి సహజంగా ఒకసారి కన్ను మూసి తెరవండి.',
    correctCamera: 'కొనసాగడానికి కెమెరా హెచ్చరికను సరిచేయండి.',
    restartSession: 'సురక్షిత సెషన్‌ను రద్దు చేసి మళ్లీ ప్రారంభించండి.',
    preparingModels: 'స్థానిక మోడళ్లు సిద్ధమయ్యే వరకు ఈ పేజీని తెరిచి ఉంచండి.',
    cancelSecureSession: 'సురక్షిత సెషన్ రద్దు చేయండి',
    returnDashboard: 'డాష్‌బోర్డ్‌కు తిరిగి వెళ్లండి',
    loadingCandidates: 'అభ్యర్థులు లోడ్ అవుతున్నారు...',
  },
};

for (const [code, candidateText] of Object.entries(candidateTranslations)) {
  translations[code].candidates = candidateText;
}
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
