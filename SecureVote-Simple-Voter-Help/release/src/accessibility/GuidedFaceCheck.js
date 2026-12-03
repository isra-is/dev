import React, { useEffect, useId, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSecureVoteI18n } from '../i18n/SecureVoteI18n';
import SecureVoteLanguageSelector from '../i18n/SecureVoteLanguageSelector';
import { useAccessibility } from './AccessibilitySettings';
import { simpleHelpCopy } from './SimpleHelpCopy';
import { speechRange } from './VoterAssistancePolicy';
import { voterAssistanceCopy } from './VoterAssistanceCopy';
import { faceCopy } from './FaceCheckCopy';

// Match real speech boundaries only; unsupported engines highlight the sentence.
export function spokenParts(text, progress) {
  if (progress?.text !== text || progress.status !== 'speaking' || progress.timing !== 'word') return null;
  const { start, end } = speechRange(progress);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > text.length) return null;
  return [text.slice(0, start), text.slice(start, end), text.slice(end)];
}

export default function GuidedFaceCheck({ navigation, videoRef, cue, progress = 0, ready, busy, action, actionKey,
  onCancel, onRetryCamera, cameraDevices = [], selectedCameraId, onCameraChange, cameraDisabled,
  details, focused = true, failed = false, matched = false }) {
  const { language } = useSecureVoteI18n();
  const copy = faceCopy(language), simple = simpleHelpCopy(language);
  const { textScale, highContrast, guideEnabled, setGuideEnabled, settingsOpen, openAccessibility,
    speakText, clearVoice, speechProgress, setPageReaderOwner, voiceError, feedback, assistanceMode, setAssistanceMode } = useAccessibility();
  const owner = useId(), lastSpoken = useRef(''), instructionRef = useRef(null);
  const [helpOpen, setHelpOpen] = useState(false), [detailsOpen, setDetailsOpen] = useState(false);
  const [screenReader, setScreenReader] = useState(false);
  const instruction = copy[cue] || copy.failure;
  const spoken = helpOpen ? copy.recovery : instruction;
  const ink = highContrast ? '#000000' : '#102A43';
  const muted = highContrast ? '#222222' : '#52657B';
  const accent = highContrast ? '#000000' : '#1769E8';
  const error = highContrast ? '#000000' : '#B42318';
  const font = (size, color = ink, weight = '400') => ({ fontSize: size*textScale, lineHeight: size*textScale*1.5, color, fontWeight: weight, writingDirection: language === 'ur' ? 'rtl' : 'ltr' });
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let mounted = true;
    AccessibilityInfo.isScreenReaderEnabled().then(value => { if (mounted) setScreenReader(value); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', value => { setScreenReader(value); if (value) clearVoice(); });
    return () => { mounted = false; sub?.remove?.(); };
  }, [clearVoice]);
  useEffect(() => {
    if (!focused) { clearVoice(); return; }
    setPageReaderOwner(owner);
    return () => { clearVoice(); lastSpoken.current = ''; setPageReaderOwner(value => value === owner ? null : value); };
  }, [focused, owner, clearVoice, setPageReaderOwner]);
  useEffect(() => {
    if (!focused || !guideEnabled || settingsOpen) { lastSpoken.current = ''; return; }
    const identity = language + ':' + spoken;
    if (lastSpoken.current === identity) return;
    // Replace obsolete directions instead of queuing them behind newer ones.
    const timer = setTimeout(() => {
      lastSpoken.current = identity;
      if(Platform.OS==='ios' && (screenReader || assistanceMode==='reader')) AccessibilityInfo.announceForAccessibility(spoken);
      else if(!screenReader) void speakText(spoken, { force: true, inline: true });
    }, 350);
    return () => clearTimeout(timer);
  }, [focused, guideEnabled, settingsOpen, screenReader, assistanceMode, language, spoken, speakText]);
  useEffect(() => { if(focused && guideEnabled) feedback(failed ? 'error' : 'move'); }, [cue, focused, guideEnabled, failed, feedback]);
  const listen = () => {
    if(assistanceMode === 'off') setAssistanceMode('voice');
    setGuideEnabled(true); lastSpoken.current = language + ':' + spoken;
    if(screenReader || assistanceMode==='reader'){if(Platform.OS==='web')instructionRef.current?.focus?.();else AccessibilityInfo.announceForAccessibility(spoken);}
    else void speakText(spoken, { force: true, inline: true });
  };
  const stop = () => { setAssistanceMode('off'); setGuideEnabled(false); lastSpoken.current = ''; clearVoice(); };
  const currentSpeech = speechProgress?.status === 'speaking' && speechProgress.text === instruction;
  const parts = spokenParts(instruction, speechProgress);
  const button = (label, onPress, primary = false, disabled = false, id) => <Pressable key={id || label} testID={id}
    accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled}
    onPress={onPress} style={({ pressed }) => [s.button, { borderColor: primary ? accent : '#A4B5C8', backgroundColor: primary ? accent : '#FFFFFF', opacity: disabled ? .55 : pressed ? .8 : 1 }, primary && s.primary]}>
    <Text style={[font(15, primary ? '#FFFFFF' : ink, '600'), { textAlign: 'center' }]}>{label}</Text>
  </Pressable>;
  return <SafeAreaView style={[s.root, { backgroundColor: highContrast ? '#FFFFFF' : '#F5F8FD' }]}>
    <ScrollView contentContainerStyle={s.scroll}>
      <View style={s.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={copy.return} onPress={() => navigation.goBack()} style={s.iconButton}><Ionicons name="arrow-back" size={24} color={ink}/></Pressable>
        <Text style={font(18, ink, '800')}>SecureVote</Text>
        <View style={{ flex: 1 }}/><SecureVoteLanguageSelector/>
        <Pressable accessibilityRole="button" accessibilityLabel={simple.help} onPress={openAccessibility} style={s.iconButton}><Ionicons name="accessibility-outline" size={24} color={accent}/></Pressable>
      </View>
      <Text accessibilityRole="header" style={[font(28, ink, '800'), s.center]}>{copy.title}</Text>
      <Text style={[font(15, muted), s.center, { marginTop: 6, marginBottom: 22 }]}>{copy.intro}</Text>
      <View style={[s.card, { borderColor: highContrast ? '#000000' : '#D8E2EF' }]}>
        <View style={s.cameraStage}>
          <View style={s.circle}>
            {Platform.OS === 'web' ? React.createElement('video', {
              ref: videoRef, autoPlay: true, muted: true, playsInline: true, 'aria-label': copy.camera,
              style: { width: '100%', height: '100%', objectFit: 'contain', transform: 'scaleX(-1)', backgroundColor: '#101C2C' },
            }) : <Text style={font(15, '#FFFFFF')}>{copy.native}</Text>}
          </View>
          {Platform.OS === 'web' ? React.createElement('svg', { viewBox: '0 0 120 120', 'aria-hidden': true, focusable: false,
            style: { position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' } },
            React.createElement('circle', { cx: 60, cy: 60, r: 57, fill: 'none', stroke: '#D8E2EF', strokeWidth: 3 }),
            React.createElement('circle', { cx: 60, cy: 60, r: 57, fill: 'none', stroke: matched ? '#16834B' : failed ? '#B54708' : accent,
              strokeWidth: 3, strokeDasharray: `${358.142*Math.min(6,Math.max(0,progress))/6} 358.142`, transform: 'rotate(-90 60 60)' })) : null}
        </View>
        <View accessibilityRole="progressbar" accessibilityLabel={copy.checks} accessibilityValue={{ min: 0, max: 6, now: progress }} style={{ marginTop: 12 }}>
          <Text style={[font(13, muted, '600'), s.center]}>{copy.checks}: {progress}/6</Text>
        </View>
        <View testID="face-instruction" accessibilityLiveRegion={currentSpeech ? 'off' : 'polite'} style={[s.instruction, currentSpeech && { borderColor: accent, backgroundColor: '#F0F6FF' }]}>
          {busy ? <ActivityIndicator color={accent} style={{ marginBottom: 6 }}/> : null}
          <Text ref={instructionRef} {...(Platform.OS==='web'?{tabIndex:-1}:{})} style={[font(22, failed ? error : ink, '700'), s.center]}>
            {parts ? <>{parts[0]}<Text style={{ backgroundColor: '#FFE083', color: '#102A43', fontWeight: '900', textDecorationLine: 'underline' }}>{parts[1]}</Text>{parts[2]}</> : instruction}
          </Text>
        </View>
        {action ? button(copy[actionKey] || copy.start, action, true, !ready || busy, 'face-primary') : null}
        {onRetryCamera ? button(copy.retry, onRetryCamera, true, busy, 'face-reload') : null}
        {onCancel ? button(copy.cancel, onCancel, false, false, 'face-cancel') : null}
        <View style={[s.voiceRow, language === 'ur' && { flexDirection: 'row-reverse' }]}>
          {assistanceMode !== 'reader' && !screenReader ? button(['speaking','loading'].includes(speechProgress?.status) ? simple.stop : simple.listen, ['speaking','loading'].includes(speechProgress?.status) ? stop : listen, false, settingsOpen, 'face-listen') : null}

        </View>
        {voiceError ? <Text accessibilityRole="alert" style={font(14, error)}>{copy.voiceUnavailable}</Text> : null}
      </View>
      {Platform.OS === 'web' && cameraDevices.length > 1 ? <View style={s.device}>
        <Text style={font(14, muted, '600')}>{copy.camera}</Text>
        {React.createElement('select', { value: selectedCameraId, disabled: cameraDisabled, onChange: e => onCameraChange(e.target.value), 'aria-label': copy.camera,
          style: { width: '100%', minHeight: 44, border: '1px solid #A4B5C8', borderRadius: 10, background: '#FFFFFF', color: ink, fontSize: 15*textScale, padding: 8 } },
          cameraDevices.map((device, i) => React.createElement('option', { key: device.deviceId || i, value: device.deviceId }, device.label || `${copy.camera} ${i+1}`)))}
      </View> : null}
      <View style={s.privacy}><Ionicons name="lock-closed-outline" size={20} color={ink}/><Text style={[font(13, muted), { flex: 1 }]}>{copy.privacy}</Text></View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: helpOpen }} onPress={() => setHelpOpen(value => !value)} style={s.helpButton}><Text style={font(16, accent, '600')}>{copy.help} {helpOpen ? '−' : '+'}</Text></Pressable>
      {helpOpen ? <View style={s.help}><Text accessibilityLiveRegion={guideEnabled ? 'off' : 'polite'} style={font(15)}>{copy.recovery}</Text>{button(copy.return, () => navigation.goBack())}</View> : null}
      {details ? <><Pressable accessibilityRole="button" accessibilityState={{ expanded: detailsOpen }} onPress={() => setDetailsOpen(value => !value)} style={s.helpButton}><Text style={font(14, muted)}>{copy.details} {detailsOpen ? '−' : '+'}</Text></Pressable>
        {detailsOpen ? <Text selectable style={[font(13, muted), { padding: 12 }]}>{details}</Text> : null}</> : null}
    </ScrollView>
  </SafeAreaView>;
}
const s = StyleSheet.create({
  root: { flex: 1 }, scroll: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: 18, paddingBottom: 30 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 72, flexWrap: 'wrap' }, iconButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' }, card: { backgroundColor: '#FFFFFF', borderWidth: 1, borderRadius: 24, padding: 20, alignItems: 'stretch' },
  cameraStage: { width: '100%', maxWidth: 280, aspectRatio: 1, alignSelf: 'center', position: 'relative' },
  circle: { position: 'absolute', top: 12, left: 12, right: 12, bottom: 12, borderRadius: 999, overflow: 'hidden', backgroundColor: '#101C2C', justifyContent: 'center', alignItems: 'center' },
  instruction: { minHeight: 106, justifyContent: 'center', padding: 12, borderWidth: 2, borderColor: 'transparent', borderRadius: 12, marginVertical: 10 },
  button: { minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderRadius: 12, marginVertical: 4 },
  primary: { minHeight: 52 }, voiceRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 10 },
  privacy: { flexDirection: 'row', gap: 10, marginTop: 18, padding: 8 }, helpButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  help: { padding: 14, borderWidth: 1, borderColor: '#A4B5C8', borderRadius: 14, backgroundColor: '#FFFFFF', gap: 10 }, device: { gap: 6, marginTop: 14 },
});
