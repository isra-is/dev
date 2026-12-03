import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Vibration } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { feedbackPattern, isVoterRoute, parseAssistancePreferences } from './VoterAssistancePolicy';

const KEY = 'securevote_voter_assistance_v1';
export default function useVoterAssistance(clearVoice) {
  const [activeRoute, updateRoute] = useState(null);
  const [mode, updateMode] = useState('off');
  const [haptics, updateHaptics] = useState(false);
  const [screenReader, updateScreenReader] = useState(false);
  const [ready, setReady] = useState(false), [storageError, setStorageError] = useState(false);
  const current = useRef({route: null, mode: 'off', haptics: false, screenReader: false});
  const edited = useRef(false);
  const hapticsAvailable = Platform.OS !== 'web' || typeof globalThis.navigator?.vibrate === 'function';
  const setActiveRoute = useCallback(route => {
    if (route === current.current.route) return;
    // Block a queued speech request immediately, before React's next render.
    current.current.route = route;
    clearVoice(); updateRoute(route);
  }, [clearVoice]);
  const setMode = useCallback(value => {
    if (!['off', 'voice', 'reader'].includes(value)) return;
    edited.current = true; current.current.mode = value;
    clearVoice(); updateMode(value);
  }, [clearVoice]);
  const setHaptics = useCallback(value => {
    edited.current = true; current.current.haptics = value === true;
    updateHaptics(value === true);
  }, []);
  const feedback = useCallback((kind = 'move', test = false) => {
    const value = current.current;
    if (!isVoterRoute(value.route) || (!value.haptics && !test)) return false;
    try {
      if (Platform.OS === 'web') return globalThis.navigator?.vibrate?.(feedbackPattern(kind, 'web')) === true;
      Vibration.vibrate(feedbackPattern(kind, 'native')); return true;
    } catch { return false; }
  }, []);
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(KEY).then(raw => {
      if (!alive || edited.current) return;
      const value = parseAssistancePreferences(raw);
      Object.assign(current.current, value); updateMode(value.mode); updateHaptics(value.haptics);
    }).catch(() => { if (alive) setStorageError(true); }).finally(() => { if (alive) setReady(true); });
    const readerChanged = value => {
      if (!alive) return;
      current.current.screenReader = value === true; updateScreenReader(value === true);
      if (value) clearVoice();
    };
    let sub;
    if (Platform.OS !== 'web') {
      AccessibilityInfo.isScreenReaderEnabled().then(readerChanged).catch(() => {});
      sub = AccessibilityInfo.addEventListener('screenReaderChanged', readerChanged);
    }
    return () => { alive = false; sub?.remove?.(); };
  }, [clearVoice]);
  useEffect(() => {
    if (ready) AsyncStorage.setItem(KEY, JSON.stringify({mode, haptics})).catch(() => setStorageError(true));
  }, [ready, mode, haptics]);
  return { activeRoute, setActiveRoute, assistanceMode: mode, setAssistanceMode: setMode,
    haptics, setHaptics, hapticsAvailable, feedback, screenReader, assistanceStorageError: storageError,
    assistanceCurrent: current, voterRoute: isVoterRoute(activeRoute) };
}
