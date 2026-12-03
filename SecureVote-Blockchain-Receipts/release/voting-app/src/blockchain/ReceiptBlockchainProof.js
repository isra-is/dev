import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSecureVoteI18n } from '../i18n/SecureVoteI18n';
import { useAccessibility } from '../accessibility/AccessibilitySettings';
import { API } from '../config/api';
import { PROOF_COPY } from './ProofCopy';

let libraryPromise;
export function loadProofVerifier() {
  if (Platform.OS !== 'web') return Promise.reject(new Error('WEB_REQUIRED'));
  if (window.SecureVoteProof?.verifyReceiptDocument) return Promise.resolve(window.SecureVoteProof);
  if (!libraryPromise) libraryPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('/securevote-proof/verifier.js', window.location.origin).href;
    let done = false;
    const complete = error => {
      if (done) return; done = true; clearTimeout(timer); script.onload = script.onerror = null;
      if (error) { script.remove(); reject(error); } else resolve(window.SecureVoteProof);
    };
    const timer = setTimeout(() => complete(new Error('VERIFIER_UNAVAILABLE')), 10000);
    script.onload = () => complete(window.SecureVoteProof?.verifyReceiptDocument ? null : new Error('VERIFIER_UNAVAILABLE'));
    script.onerror = () => complete(new Error('VERIFIER_UNAVAILABLE'));
    document.head.appendChild(script);
  }).catch(error => { libraryPromise = null; throw error; });
  return libraryPromise;
}

export default function ReceiptBlockchainProof({ receipt }) {
  const { language } = useSecureVoteI18n();
  const { textScale = 1, highContrast = false } = useAccessibility();
  const copy = PROOF_COPY[language] || PROOF_COPY.en;
  const [status, setStatus] = useState('idle'), [result, setResult] = useState(null), [details, setDetails] = useState(false), [notice, setNotice] = useState('');
  const operation = useRef(0), busy = useRef(false), abort = useRef(null);
  const receiptKey = `${receipt?.transaction_id}:${receipt?.ballot_hash}:${receipt?.election_id}`;
  useEffect(() => {
    operation.current++; abort.current?.abort(); busy.current = false;
    setStatus('idle'); setResult(null); setDetails(false); setNotice('');
    return () => { operation.current++; abort.current?.abort(); busy.current = false; };
  }, [receiptKey]);
  const direction = language === 'ur' ? 'rtl' : 'ltr';
  const textStyle = { fontSize: 14 * textScale, lineHeight: 21 * textScale, color: highContrast ? '#000000' : '#183B56', writingDirection: direction };
  async function check() {
    if (busy.current) return;
    if (Platform.OS !== 'web') { setNotice(copy.web); return; }
    const id = ++operation.current; busy.current = true;
    setStatus('checking'); setResult(null); setNotice('');
    const controller = new AbortController(); abort.current = controller;
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const token = await AsyncStorage.getItem('token');
      if (operation.current !== id) return;
      if (!token) throw new Error('SIGN_IN');
      const response = await fetch(`${API}/api/receipts/${encodeURIComponent(receipt.transaction_id)}/blockchain-proof`, {
        headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
      });
      if (response.status === 401) throw new Error('SIGN_IN');
      const body = await response.json();
      if (operation.current !== id) return;
      if (body.status === 'verified' && response.ok && body.verified === true) {
        const verifier = await loadProofVerifier();
        if (operation.current !== id) return;
        if (!verifier.verifyReceiptDocument(body.document, receipt)) { setStatus('mismatch'); return; }
        setResult(body.document); setStatus('verified');
      } else {
        setStatus(['pending','mismatch','unavailable'].includes(body.status) ? body.status : 'unavailable');
      }
    } catch (error) {
      if (operation.current !== id) return;
      setStatus('unavailable'); if (error.message === 'SIGN_IN') setNotice(copy.signIn);
    } finally {
      clearTimeout(timer); if (operation.current === id) { busy.current = false; abort.current = null; }
    }
  }
  function download() {
    if (!result || status !== 'verified' || Platform.OS !== 'web') return;
    try {
      const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url;
      link.download = `SecureVote-proof-${receipt.transaction_id}.json`; document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000); setNotice(copy.saved);
    } catch { setNotice(copy.failedSave); }
  }
  const tone = status === 'verified' ? '#126338' : status === 'mismatch' ? '#A21918' : '#183B56';
  return <View style={[styles.card, highContrast && { borderColor: '#000000' }]}>
    <Text accessibilityRole="header" style={[textStyle, styles.title]}>{copy.title}</Text>
    <Text style={textStyle}>{copy.intro}</Text>
    <Pressable onPress={check} disabled={status === 'checking'} accessibilityRole="button" accessibilityState={{ disabled: status === 'checking' }} accessibilityLabel={copy.check}
      style={[styles.button, status === 'checking' && { opacity: .7 }]}>
      {status === 'checking' ? <ActivityIndicator color="#FFFFFF" /> : null}
      <Text style={[textStyle, { color: '#FFFFFF', fontWeight: '700' }]}>{status === 'checking' ? copy.checking : copy.check}</Text>
    </Pressable>
    {['verified','pending','unavailable','mismatch'].includes(status) ? <View accessibilityLiveRegion="polite" style={styles.status}>
      <Text style={[textStyle, { color: tone, fontWeight: '800' }]}>{copy[status]}</Text>
      <Text style={textStyle}>{copy[status + 'Body']}</Text>
    </View> : null}
    {result ? <>
      <Pressable onPress={download} accessibilityRole="button" style={styles.secondary}><Text style={[textStyle, { fontWeight: '700' }]}>{copy.save}</Text></Pressable>
      <Pressable onPress={() => setDetails(value => !value)} accessibilityRole="button" accessibilityState={{ expanded: details }} style={styles.secondary}><Text style={textStyle}>{copy.details}</Text></Pressable>
      {details ? <View>{[['election',result.receipt.election_id],['count',result.proof.leaf_count],['root',result.proof.merkle_root],['transaction',result.anchor.transaction_hash],['block',result.anchor.block_number]].map(([label,value]) =>
        <View key={label} style={styles.detail}><Text style={[textStyle, { fontWeight: '700' }]}>{copy[label]}</Text><Text selectable style={[textStyle, { writingDirection: 'ltr', fontSize: 12 * textScale }, Platform.OS === 'web' && { overflowWrap: 'anywhere' }]}>{String(value)}</Text></View>)}</View> : null}
    </> : null}
    {notice ? <Text accessibilityLiveRegion="polite" style={textStyle}>{notice}</Text> : null}
    <Text style={[textStyle, styles.caption]}>{copy.local}</Text>
  </View>;
}
const styles = StyleSheet.create({ card: { backgroundColor: '#FFFFFF', borderColor: '#BFD3ED', borderWidth: 1, borderRadius: 12, padding: 16, marginVertical: 14, gap: 10 },
  title: { fontWeight: '800' }, button: { minHeight: 48, backgroundColor: '#1769E8', borderRadius: 8, padding: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  secondary: { minHeight: 44, borderColor: '#BFD3ED', borderWidth: 1, borderRadius: 8, padding: 10, alignItems: 'center', justifyContent: 'center' },
  status: { gap: 5, paddingVertical: 5 }, detail: { marginVertical: 6, gap: 3 }, caption: { color: '#455D75' } });
