import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSecureVoteI18n } from './SecureVoteI18n';

const C = {
  navy: '#102A43', muted: '#62748A', border: '#D7DEE8',
  primary: '#1769E8', surface: '#FFFFFF', overlay: 'rgba(16, 42, 67, 0.48)',
};

export default function SecureVoteLanguageSelector() {
  const [visible, setVisible] = useState(false);
  const { language, languageInfo, languages, setLanguage, t } = useSecureVoteI18n();

  async function choose(code) {
    await setLanguage(code);
    setVisible(false);
  }

  return (
    <>
      <Pressable
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        onPress={() => setVisible(true)}
        accessibilityRole="button"
        accessibilityLabel={t('common.selectLanguage')}
        accessibilityHint={languageInfo.label}
      >
        <Ionicons name="globe-outline" size={16} color={C.navy} />
        <Text style={[styles.buttonText, { writingDirection: languageInfo.direction }]}>
          {languageInfo.nativeLabel}
        </Text>
        <Ionicons name="chevron-down" size={14} color={C.muted} />
      </Pressable>

      <Modal
        visible={visible}
        transparent
        animationType="fade"
        onRequestClose={() => setVisible(false)}
      >
        <View style={styles.overlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setVisible(false)}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
          />
          <View style={styles.card}>
            <View style={styles.modalHeader}>
              <View style={styles.headingWrap}>
                <Ionicons name="language-outline" size={24} color={C.primary} />
                <Text style={[styles.heading, { writingDirection: languageInfo.direction }]}>
                  {t('common.chooseLanguage')}
                </Text>
              </View>
              <Pressable
                style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
                onPress={() => setVisible(false)}
                accessibilityRole="button"
                accessibilityLabel={t('common.close')}
              >
                <Ionicons name="close" size={22} color={C.navy} />
              </Pressable>
            </View>

            <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
              {languages.map((item) => {
                const selected = item.code === language;
                return (
                  <Pressable
                    key={item.code}
                    style={({ pressed }) => [
                      styles.option,
                      selected && styles.optionSelected,
                      pressed && styles.optionPressed,
                    ]}
                    onPress={() => choose(item.code)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${item.label}, ${item.nativeLabel}`}
                  >
                    <View style={styles.optionTextWrap}>
                      <Text style={[styles.nativeLabel, { writingDirection: item.direction }]}>
                        {item.nativeLabel}
                      </Text>
                      <Text style={styles.englishLabel}>{item.label}</Text>
                    </View>
                    <Ionicons
                      name={selected ? 'radio-button-on' : 'radio-button-off'}
                      size={22}
                      color={selected ? C.primary : C.muted}
                    />
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 38, flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface,
    borderWidth: 1, borderColor: C.border, borderRadius: 20, paddingHorizontal: 11,
  },
  pressed: { opacity: 0.72 },
  buttonText: { color: C.navy, fontSize: 12, fontWeight: '600', marginHorizontal: 6 },
  overlay: { flex: 1, backgroundColor: C.overlay, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 430, maxHeight: '78%', backgroundColor: C.surface, borderRadius: 22, overflow: 'hidden' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, borderBottomWidth: 1, borderBottomColor: C.border },
  headingWrap: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  heading: { color: C.navy, fontSize: 20, fontWeight: '800', marginLeft: 10, marginRight: 10 },
  closeButton: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3F6FA' },
  list: { flexGrow: 0 },
  listContent: { padding: 14 },
  option: { minHeight: 62, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: C.border, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 9, marginBottom: 10 },
  optionSelected: { borderColor: C.primary, backgroundColor: '#EEF5FF' },
  optionPressed: { opacity: 0.75 },
  optionTextWrap: { flex: 1, paddingRight: 12 },
  nativeLabel: { color: C.navy, fontSize: 17, fontWeight: '700' },
  englishLabel: { color: C.muted, fontSize: 12, marginTop: 2 },
});
