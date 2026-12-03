import useBlindMode from './useBlindMode';
import BlindModeSetup from './BlindModeSetup';
import { canSpeak } from './BlindPolicy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createVoiceEngine, matchingVoices } from './VoiceEngine';
import { VOICE_COPY } from './VoiceCopy';
import React, {
  useEffect,
  useRef,
  useCallback,
  createContext,
  createElement,
  useContext,
  useState,
} from 'react';

import {
  AccessibilityInfo,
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



const VOICE_DESCRIPTION = {
  en: 'Read important SecureVote guidance aloud in the selected language.',
  kn: 'ಆಯ್ಕೆಮಾಡಿದ ಭಾಷೆಯಲ್ಲಿ ಪ್ರಮುಖ SecureVote ಮಾರ್ಗದರ್ಶನವನ್ನು ಧ್ವನಿಯಾಗಿ ಓದಿ.',
  ur: 'منتخب زبان میں اہم SecureVote رہنمائی بلند آواز سے پڑھیں۔',
  hi: 'चुनी गई भाषा में महत्वपूर्ण SecureVote मार्गदर्शन सुनें।',
  ml: 'തിരഞ്ഞെടുത്ത ഭാഷയിൽ പ്രധാന SecureVote മാർഗനിർദേശങ്ങൾ ശബ്ദമായി കേൾക്കുക.',
  ta: 'தேர்ந்தெடுத்த மொழியில் முக்கிய SecureVote வழிகாட்டுதலைக் கேளுங்கள்.',
  te: 'ఎంచుకున్న భాషలో ముఖ్యమైన SecureVote మార్గదర్శకాన్ని వినండి.',
};

const KANNADA_SAMPLE = 'ಸಿಕ್ಯೂರ್ ವೋಟ್‌ಗೆ ಸ್ವಾಗತ. ಈ ಆಪ್ ಬಳಸಲು ನಾನು ನಿಮಗೆ ಸಹಾಯ ಮಾಡುತ್ತೇನೆ. ಸೂಚನೆಗಳನ್ನು ಮತ್ತೆ ಕೇಳಬಹುದು ಅಥವಾ ನಿಲ್ಲಿಸಬಹುದು. ನಿಮ್ಮ ಪಾಸ್‌ವರ್ಡ್ ಮತ್ತು ಒಟಿಪಿಯನ್ನು ಯಾರಿಗೂ ಹೇಳಬೇಡಿ.';
const AccessibilityContext = createContext(null);

export function AccessibilityProvider({ children }) {
  const [textScale, setTextScale] = useState(1);
  const [highContrast, setHighContrast] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pageReaderOwner,setPageReaderOwner] = useState(null);
  const [guideEnabled,setGuideEnabled] = useState(false);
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

  const copy = VOICE_COPY[language] || VOICE_COPY.en;
  const [voices, setVoices] = useState([]);
  const [voiceIds, setVoiceIds] = useState({});
  const [speechRate, setSpeechRate] = useState(.9);
  const [speechState, setSpeechState] = useState({status:'idle',error:''});
  const [preferencesReady, setPreferencesReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const mounted = useRef(true);
  const lastSpoken = useRef('');
  const speechInline = useRef(false);
  const preferencesChanged = useRef(false);
  const engine = useRef(null);
  const current = useRef({});
  current.current = {language, voiceGuidance, voiceIds, speechRate};
  if (!engine.current) engine.current = createVoiceEngine({...Speech, createAudio: Platform.OS === 'web' ? url => new globalThis.Audio(url) : undefined}, value => {
    if(mounted.current) setSpeechState(value);
  });
  const refreshVoices = useCallback(async () => {
    try { const list=await Speech.getAvailableVoicesAsync(); if(mounted.current)setVoices(list || []); }
    catch { if(mounted.current)setSpeechState({status:'error',error:'playbackFailed'}); }
  }, []);
  const stopVoice = useCallback(() => { void engine.current.stop(); }, []);
  const clearVoice = useCallback(() => { lastSpoken.current=''; void engine.current.clear(); }, []);
  const blind = useBlindMode(clearVoice);
  const speakText = useCallback((text, options = {}) => {
    const value=current.current;
    const b=blind.state.current;
    if(!canSpeak(b.route,b.enabled||b.setup,b.reader,options))return Promise.resolve(false);
    if(!value.voiceGuidance && !options.force) return Promise.resolve(false);
    if(!text) return Promise.resolve(false);
    lastSpoken.current=String(text);
    speechInline.current=options.inline===true;
    return engine.current.speak(String(text), {
      language:options.language || SPEECH_LANGUAGE[value.language] || 'en-IN',
      voice:value.voiceIds[value.language], rate:value.speechRate,
      audioUrl: Platform.OS==='web' && value.language==='kn' && String(text)===KANNADA_SAMPLE ? '/audio/kn-welcome.mp3' : undefined,
    });
  }, []);
  const repeatVoice = useCallback(() => speakText(lastSpoken.current, {force:true,inline:speechInline.current}), [speakText]);
  const setVoiceGuidanceEnabled = useCallback(value => {
    const enabled=Boolean(value);
    preferencesChanged.current=true;
    current.current.voiceGuidance=enabled;
    setVoiceGuidance(enabled); stopVoice();
    // Speech begins only after the voter presses a test/read button.
  }, [stopVoice]);
  useEffect(() => {
    mounted.current=true;
    void refreshVoices();
    const onVoices=()=>void refreshVoices();
    if(Platform.OS==='web') globalThis.speechSynthesis?.addEventListener?.('voiceschanged',onVoices);
    AsyncStorage.getItem('securevote_voice_preferences_v2').then(raw=>{
      if(!mounted.current || !raw || preferencesChanged.current)return;
      const value=JSON.parse(raw);
      setVoiceGuidance(value.enabled===true);
      if([.75,.9,1].includes(value.rate))setSpeechRate(value.rate);
      if(value.voices && typeof value.voices==='object' && !Array.isArray(value.voices))setVoiceIds(value.voices);
    }).catch(()=>{if(mounted.current)setStorageError(true);}).finally(()=>{if(mounted.current)setPreferencesReady(true);});
    return()=>{mounted.current=false;lastSpoken.current='';void engine.current.clear();if(Platform.OS==='web')globalThis.speechSynthesis?.removeEventListener?.('voiceschanged',onVoices);};
  }, [refreshVoices]);
  useEffect(()=>{
    if(preferencesReady)void AsyncStorage.setItem('securevote_voice_preferences_v2',JSON.stringify({enabled:voiceGuidance,rate:speechRate,voices:voiceIds})).catch(()=>setStorageError(true));
  },[preferencesReady,voiceGuidance,speechRate,voiceIds]);
  useEffect(()=>{lastSpoken.current='';void engine.current.clear();},[language]);
  const speakGuide=useCallback((text,options={})=>{
    const b=blind.state.current;
    if(!b.enabled&&!b.setup)return Promise.resolve(false);
    if(b.paused&&!options.manual)return Promise.resolve(false);
    if(options.manual)blind.resume();
    blind.setCaption(String(text||''));
    if(b.reader){if(Platform.OS==='ios')AccessibilityInfo.announceForAccessibility(String(text||''));return Promise.resolve(true);}
    return speakText(text,{force:true,inline:true,blind:true});
  },[speakText,blind.resume]);
  useEffect(()=>{setSettingsOpen(false);},[blind.route]);
  const availableVoices=matchingVoices(voices,language);
  const hasRecordedSample = Platform.OS==='web' && language==='kn';
  const sampleText = hasRecordedSample ? KANNADA_SAMPLE : copy.sample;
  function testVoice(){void speakText(sampleText,{force:true});}
  function changeRate(rate){preferencesChanged.current=true;stopVoice();setSpeechRate(rate);}
  function chooseVoice(id){preferencesChanged.current=true;stopVoice();setVoiceIds(previous=>({...previous,[language]:id}));}

  return (
    <AccessibilityContext.Provider
      value={{
        blind,speakGuide,
        pageReaderOwner,setPageReaderOwner,guideEnabled,setGuideEnabled,settingsOpen,
        textScale,
        largeText: textScale > 1,
        highContrast,
        voiceGuidance, speakText, stopVoice, clearVoice, repeatVoice, setVoiceGuidanceEnabled,
        speechStatus: speechState.status,
        speechProgress: speechState,
        voiceError: speechState.error ? copy[speechState.error] : '',
        openAccessibility: () => { void refreshVoices(); setSettingsOpen(true); },
      }}
    >
      <View style={{flex:1}}>
      {children}
      {!blind.enabled && !blind.setup && !String(blind.route||'').startsWith('Admin') && (voiceGuidance || speechState.error || (!speechInline.current && (speechState.status==='speaking' || speechState.status==='loading'))) && !settingsOpen && !pageReaderOwner ? (
        <View style={{padding:10,borderTopWidth:1,borderColor:'#D7E1ED',backgroundColor:'#FFFFFF'}}>
          {speechState.error ? <Text accessibilityRole="alert" style={{color:'#B42318',marginBottom:8}}>{copy[speechState.error]}</Text> : null}
          <View style={{flexDirection:'row',flexWrap:'wrap',gap:8,justifyContent:'center'}}>
            <Pressable accessibilityRole="button" onPress={stopVoice} style={ui.voiceControl}><Text>{copy.stop}</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={repeatVoice} style={ui.voiceControl}><Text>{copy.repeat}</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={()=>{void refreshVoices();setSettingsOpen(true);}} style={ui.voiceControl}><Text>{copy.title}</Text></Pressable>
          </View>
        </View>
      ) : null}
      </View>

      <BlindModeSetup blind={blind} language={language} speakGuide={speakGuide} voiceError={speechState.error?copy[speechState.error]:null}/>
      <Modal
        visible={settingsOpen && !String(blind.route||'').startsWith('Admin')}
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

              <View style={{marginTop:20,gap:12}}>
                <Text accessibilityRole="header" style={[ui.sectionTitle,{color:ink}]}>{copy.title}</Text>
                <Text style={[ui.description,{color:muted}]}>{copy.note}</Text>
                <Text style={[ui.description,{color:muted}]}>{copy.language}</Text>
                <Text style={[ui.sectionTitle,{color:ink}]}>{copy.speed}</Text>
                <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
                  {[[.75,'slow'],[.9,'normal'],[1,'fast']].map(([rate,label])=><Pressable key={rate} accessibilityRole="radio" accessibilityState={{checked:speechRate===rate}} onPress={()=>changeRate(rate)} style={[ui.voiceControl,speechRate===rate&&{borderWidth:2,borderColor:accent}]}><Text>{copy[label]}</Text></Pressable>)}
                </View>
                <Text style={[ui.sectionTitle,{color:ink}]}>{copy.voice}</Text>
                <Pressable accessibilityRole="radio" accessibilityState={{checked:!voiceIds[language]}} onPress={()=>chooseVoice('')} style={ui.voiceControl}><Text>{copy.automatic}</Text></Pressable>
                {availableVoices.map(voice=><Pressable key={voice.identifier} accessibilityRole="radio" accessibilityState={{checked:voiceIds[language]===voice.identifier}} onPress={()=>chooseVoice(voice.identifier)} style={[ui.voiceControl,voiceIds[language]===voice.identifier&&{borderWidth:2,borderColor:accent}]}><Text>{voice.name || voice.identifier} ({voice.language})</Text></Pressable>)}
                {!availableVoices.length && !hasRecordedSample ? <Text style={{color:'#B42318'}}>{copy.missingVoice}</Text> : null}
                <Pressable accessibilityRole="button" onPress={refreshVoices} style={ui.voiceControl}><Text>{copy.refresh}</Text></Pressable>
                <Text style={[ui.description,{color:muted}]}>{sampleText}</Text>
                {hasRecordedSample ? <Text style={{color:muted}}>ಕನ್ನಡ ಸ್ವಾಗತ ಧ್ವನಿ ಸಿದ್ಧವಾಗಿದೆ. ಇತರ ಪುಟಗಳ ಧ್ವನಿ ಸೂಚನೆಗಳು ಇನ್ನೂ ಲಭ್ಯವಿಲ್ಲ.</Text> : null}
                <Pressable accessibilityRole="button" onPress={testVoice} style={[ui.voiceControl,{backgroundColor:accent}]}><Text style={{color:'white',fontWeight:'700'}}>{copy.test}</Text></Pressable>
                <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
                  <Pressable accessibilityRole="button" onPress={stopVoice} style={ui.voiceControl}><Text>{copy.stop}</Text></Pressable>
                  <Pressable accessibilityRole="button" onPress={repeatVoice} style={ui.voiceControl}><Text>{copy.repeat}</Text></Pressable>
                </View>
                <Text accessibilityLiveRegion="polite">{speechState.status==='speaking'?copy.speaking:speechState.status==='loading'?copy.loading:copy.ready}</Text>
                {speechState.error ? <Text accessibilityRole="alert" style={{color:'#B42318'}}>{copy[speechState.error]}</Text> : null}
                {storageError ? <Text accessibilityRole="alert">Settings work for this session, but could not be saved on this device.</Text> : null}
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
                  setSpeechRate(.9);
                  setVoiceIds({});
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
  voiceControl: {minHeight:48,padding:12,borderWidth:1,borderColor:'#CBD5E1',borderRadius:12,justifyContent:'center',alignItems:'center'},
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