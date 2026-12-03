import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { voterAssistanceCopy } from './VoterAssistanceCopy';

export default function VoterAssistanceOptions({ language, settings, textScale = 1 }) {
  const copy = voterAssistanceCopy(language), [help, setHelp] = useState(false);
  const { assistanceMode, setAssistanceMode, haptics, setHaptics, hapticsAvailable, feedback, screenReader } = settings;
  const text = {fontSize: 15*textScale, lineHeight: 23*textScale, color: '#102A43', writingDirection: language === 'ur' ? 'rtl' : 'ltr'};
  const button = {minHeight: 48, padding: 12, borderWidth: 1, borderColor: '#64748B', borderRadius: 10, justifyContent: 'center'};
  return <View style={{gap: 10, marginBottom: 24}}>
    <Text style={text}>{copy.intro}</Text>
    {['voice', 'reader', 'off'].map(mode => <Pressable key={mode} accessibilityRole="radio"
      accessibilityLabel={copy[mode]} accessibilityState={{checked: assistanceMode === mode}}
      onPress={() => setAssistanceMode(mode)} style={[button, assistanceMode === mode && {borderWidth: 2, borderColor: '#1769E8', backgroundColor: '#EDF4FF'}]}>
      <Text style={text}>{assistanceMode === mode ? '✓ ' : ''}{copy[mode]}</Text>
    </Pressable>)}
    {screenReader ? <Text accessibilityLiveRegion="polite" style={text}>{copy.readerDetected}</Text> : null}
    <Pressable accessibilityRole="button" accessibilityState={{expanded: help}} onPress={() => setHelp(value => !value)} style={button}><Text style={text}>{copy.help}</Text></Pressable>
    {help ? <Text style={text}>{copy.helpText}</Text> : null}
    {hapticsAvailable ? <>
      <Pressable accessibilityRole="switch" accessibilityLabel={copy.vibration} accessibilityState={{checked: haptics}}
        onPress={() => setHaptics(!haptics)} style={button}><Text style={text}>{haptics ? '✓ ' : ''}{copy.vibration}</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => feedback('move', true)} style={button}><Text style={text}>{copy.testVibration}</Text></Pressable>
    </> : <Text style={text}>{copy.vibrationUnavailable}</Text>}
  </View>;
}
