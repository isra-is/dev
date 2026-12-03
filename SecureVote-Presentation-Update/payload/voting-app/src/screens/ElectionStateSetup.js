import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
export default function ElectionStateSetup({ election, authorizedRequest, onSaved }) {
  const [state, setState] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function save() {
    setBusy(true); setMessage('');
    try {
      const body = await authorizedRequest('/api/admin/elections/' + election.id + '/state', {
        method: 'PATCH', body: JSON.stringify({ state: state.trim() }),
      });
      setMessage(body.message); await onSaved();
    } catch (e) { setMessage(e.message); } finally { setBusy(false); }
  }
  return <View style={{ padding: 16, marginTop: 16, borderWidth: 1, borderColor: '#D7A04D', borderRadius: 10, backgroundColor: '#FFF7E9' }}>
    <Text accessibilityRole="header" style={{ fontWeight: '700', color: '#102A43', fontSize: 17 }}>Set this election's state</Text>
    <Text style={{ marginVertical: 10, color: '#526478', lineHeight: 21 }}>This older election has no state. Voting is blocked until its state is set. Use the approved registry name. The saved state is locked; existing participants must match.</Text>
    <TextInput accessibilityLabel="State for the existing election" value={state} onChangeText={v => { setState(v); setConfirm(false); }}
      editable={!busy} maxLength={100} placeholder="Example: Karnataka" style={{ padding: 12, borderWidth: 1, borderColor: '#B9C9DA', backgroundColor: 'white', borderRadius: 8 }} />
    {confirm && <Text style={{ marginTop: 10, lineHeight: 22 }}>Confirm: {state.trim()} / {election.constituency}. This state cannot be changed after saving.</Text>}
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy || state.trim().length < 2 }}
      disabled={busy || state.trim().length < 2} onPress={() => confirm ? save() : setConfirm(true)}
      style={{ padding: 14, marginTop: 10, backgroundColor: '#1769E8', borderRadius: 8 }}>
      <Text style={{ color: 'white', fontWeight: '600' }}>{busy ? 'Saving' : confirm ? 'Confirm and lock state' : 'Review state'}</Text>
    </Pressable>
    {!!message && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ marginTop: 10 }}>{message}</Text>}
  </View>;
}
