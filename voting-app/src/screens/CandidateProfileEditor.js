import React, { useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

const emptyProfile = { profile_kind: 'DEMO', summary: '', education: '', occupation: '',
  previous_roles: '', party_history: '', community_work: '', priorities: '', evidence_references: '', photo_data: '' };
const fields = [ ['summary', 'Short introduction', 400], ['education', 'Education', 1500],
  ['occupation', 'Current occupation', 1500], ['previous_roles', 'Previous work and roles', 1500],
  ['party_history', 'Previous party affiliations', 1500], ['community_work', 'Community work and achievements', 1500],
  ['priorities', 'Election priorities', 1500], ['evidence_references', 'Public evidence references (no private documents)', 2000] ];
function Button({ title, onPress, disabled, selected }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title}
    accessibilityState={{ disabled, ...(selected === undefined ? {} : { selected }) }}
    disabled={disabled} onPress={onPress} style={[s.button, selected && s.selected, disabled && { opacity: .5 }]}>
    <Text style={s.buttonText}>{title}</Text>
  </Pressable>;
}
export default function CandidateProfileEditor({ candidate, election, authorizedRequest, onSaved }) {
  const [draft, setDraft] = useState(() => Object.fromEntries(Object.keys(emptyProfile).map(key => [key, candidate.profile?.[key] ?? emptyProfile[key]])));
  const [saved, setSaved] = useState(candidate.profile);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [note, setNote] = useState('');
  const [decision, setDecision] = useState('');
  const locked = election.status !== 'UPCOMING';
  const update = (key, value) => { setDraft(p => ({ ...p, [key]: value })); setDirty(true); setDecision(''); };
  const endpoint = '/api/admin/elections/' + election.id + '/candidates/' + candidate.id;
  async function save() {
    setBusy(true); setMessage('');
    try {
      const body = await authorizedRequest(endpoint + '/profile', { method: 'PATCH', body: JSON.stringify(draft) });
      setSaved(body.profile); setDirty(false); setMessage(body.message); await onSaved();
    } catch (e) { setMessage(e.message); } finally { setBusy(false); }
  }
  async function review() {
    setBusy(true); setMessage('');
    try {
      const body = await authorizedRequest(endpoint + '/review', { method: 'PATCH',
        body: JSON.stringify({ decision, note, revision: saved.revision }) });
      setSaved(body.profile); setDecision(''); setMessage(body.message); await onSaved();
    } catch (e) { setMessage(e.message); } finally { setBusy(false); }
  }
  function choosePhoto() {
    if (Platform.OS !== 'web') { setMessage('Use the admin page in your phone or laptop browser to upload a photo.'); return; }
    const picker = document.createElement('input'); picker.type = 'file'; picker.accept = 'image/jpeg,image/png';
    picker.onchange = async () => {
      const file = picker.files?.[0]; if (!file) return;
      if (!['image/jpeg','image/png'].includes(file.type) || file.size > 5 * 1024 * 1024) {
        setMessage('Choose a JPEG or PNG file smaller than 5 MB.'); return;
      }
      setBusy(true); setMessage('');
      const url = URL.createObjectURL(file);
      try {
        const picture = new window.Image();
        await new Promise((resolve, reject) => { picture.onload = resolve; picture.onerror = reject; picture.src = url; });
        if (!picture.width || !picture.height || picture.width * picture.height > 40000000) throw new Error('Photo is too large. Resize it first.');
        let result = '';
        for (const size of [320, 240, 160]) {
          const ratio = Math.min(size / picture.width, size / picture.height, 1);
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(picture.width * ratio)); canvas.height = Math.max(1, Math.round(picture.height * ratio));
          const ctx = canvas.getContext('2d'); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(picture, 0, 0, canvas.width, canvas.height); result = canvas.toDataURL('image/jpeg', .72);
          if (result.length <= 32023) break;
        }
        if (result.length > 32023) throw new Error('Use a smaller portrait photo.');
        update('photo_data', result); setMessage('Photo prepared. Save the profile to keep it.');
      } catch (e) { setMessage(e.message || 'The photo could not be opened.'); }
      finally { URL.revokeObjectURL(url); setBusy(false); }
    };
    picker.click();
  }
  return <View style={s.panel}>
    <Text accessibilityRole="header" style={s.heading}>Profile: {candidate.name}</Text>
    <Text style={s.help}>Status: {saved ? saved.profile_kind === 'DEMO' ? 'Fictional demo profile' : saved.review_status : 'Profile not added'}</Text>
    <Text style={s.help}>Use fictional details only with the demo label. For actual claims, check evidence and record a review. This does not automatically prove that claims are true.</Text>
    <View style={s.row}>
      <Button title="Fictional demo profile" selected={draft.profile_kind === 'DEMO'} disabled={locked || busy} onPress={() => update('profile_kind', 'DEMO')} />
      <Button title="Declared information" selected={draft.profile_kind === 'DECLARED'} disabled={locked || busy} onPress={() => update('profile_kind', 'DECLARED')} />
    </View>
    {!!draft.photo_data && <Image source={{ uri: draft.photo_data }} style={s.photo} accessibilityLabel={`${candidate.name} profile photo preview`} />}
    {!locked && <View style={s.row}><Button title="Choose candidate photo" disabled={busy} onPress={choosePhoto} />
      {!!draft.photo_data && <Button title="Remove photo" disabled={busy} onPress={() => update('photo_data', '')} />}</View>}
    {fields.map(([key, label, max]) => <View key={key}>
      <Text style={s.label}>{label}</Text>
      <TextInput accessibilityLabel={label} value={draft[key]} onChangeText={value => update(key, value)}
        editable={!locked && !busy} multiline maxLength={max} style={s.input} />
    </View>)}
    {!!message && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={s.message}>{message}</Text>}
    {locked ? <Text style={s.help}>This election is {election.status}. Profile editing is locked.</Text> : <>
      <Button title={busy ? 'Please wait' : 'Save profile'} disabled={busy} onPress={save} />
      {draft.profile_kind === 'DECLARED' && <View style={s.review}>
        <Text style={s.label}>Manual evidence review</Text>
        <Text style={s.help}>Save first. Check each claim against reliable records. Describe the sources checked and any limits. Saving later edits clears this review.</Text>
        <TextInput accessibilityLabel="Private reviewer note" multiline value={note} onChangeText={setNote}
          maxLength={1500} editable={!busy} style={s.input} placeholder="What did you check?" />
        <View style={s.row}><Button title="Mark evidence reviewed" disabled={busy || dirty || !saved} onPress={() => setDecision('REVIEWED')} />
          <Button title="Reject information" disabled={busy || dirty || !saved} onPress={() => setDecision('REJECTED')} /></View>
        {!!decision && <View><Text style={s.help}>Confirm {decision.toLowerCase()} for the saved profile revision {saved?.revision}?</Text>
          <Button title="Confirm review decision" disabled={busy || dirty || note.trim().length < 10} onPress={review} />
          <Button title="Cancel review" disabled={busy} onPress={() => setDecision('')} /></View>}
      </View>}
    </>}
  </View>;
}
const s = StyleSheet.create({ panel: { padding: 18, borderWidth: 1, borderColor: '#D7E1EE', borderRadius: 12, marginVertical: 14, backgroundColor: '#F7FAFF' },
  heading: { color: '#102A43', fontSize: 20, fontWeight: '700', marginBottom: 10 },
  help: { color: '#526478', lineHeight: 21, marginBottom: 10 }, label: { color: '#102A43', fontWeight: '600', marginTop: 12, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: '#B9C9DA', borderRadius: 8, padding: 12, minHeight: 60, backgroundColor: 'white', color: '#102A43', textAlignVertical: 'top' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, button: { padding: 12, minHeight: 44, borderWidth: 1, borderColor: '#A9C5EC', borderRadius: 8, marginVertical: 5, backgroundColor: '#fff' },
  selected: { backgroundColor: '#E3EEFF', borderColor: '#1769E8', borderWidth: 2 }, buttonText: { color: '#124CA0', fontWeight: '600' },
  photo: { width: 120, height: 120, borderRadius: 12, marginVertical: 12 }, message: { color: '#102A43', lineHeight: 22, marginVertical: 12 },
  review: { borderTopWidth: 1, borderColor: '#D7E1EE', marginTop: 14, paddingTop: 10 } });
