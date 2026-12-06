import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AreaPickerModal, Card, Icon, ScreenHeader } from '../components';
import { useCholeraPathway } from '../hooks/CholeraPathwayContext';
import { useTheme } from '../hooks/useTheme';
import { submitCommunityReport } from '../services/choleraPathway';
import { BorderRadius, FontFamily, FontSize, Spacing } from '../../theme';

export default function CommunityReportScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const pathway = useCholeraPathway();
  const [areaOpen, setAreaOpen] = useState(false);
  const [observation, setObservation] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [complete, setComplete] = useState('');

  const send = async () => {
    if (!pathway.selectedState || observation.trim().length < 20 || !acknowledged) return;
    setBusy(true); setError('');
    const result = await submitCommunityReport({
      state: pathway.selectedState,
      lga: pathway.selectedLga,
      observation: observation.trim(),
    });
    setBusy(false);
    if (result.error || !result.data) {
      setError(result.error?.message ?? 'The observation could not be sent. Nothing was published.');
      return;
    }
    setComplete(result.data.message);
  };

  return <View style={[styles.screen, { backgroundColor: colors.background }]}>
    <ScreenHeader title="Community observation" overline="Private partner review" onBack={() => navigation.goBack()} size="compact" />
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 12) + Spacing.xl }]}>
      <View style={[styles.boundary, { backgroundColor: colors.warningLight }]}><Icon name="info" color={colors.warning} /><Text style={[styles.boundaryText, { color: colors.text }]}>This does not report a confirmed case, request emergency help, or alert government automatically. Call 112 for an emergency.</Text></View>
      {complete ? <Card variant="accent" style={styles.card}><Icon name="check-circle" color={colors.success} size={28} /><Text style={[styles.title, { color: colors.text }]}>Observation received</Text><Text style={[styles.body, { color: colors.textSecondary }]}>{complete}</Text><Pressable onPress={() => navigation.goBack()} style={[styles.primary, { backgroundColor: colors.primary }]}><Text style={[styles.primaryText, { color: colors.textInverse }]}>Return to updates</Text></Pressable></Card> : <Card style={styles.card}>
        <Pressable onPress={() => setAreaOpen(true)} style={[styles.area, { borderColor: colors.border }]}><Icon name="map-pin" color={colors.primary} /><View style={{ flex: 1 }}><Text style={[styles.label, { color: colors.textMuted }]}>AREA</Text><Text style={[styles.areaValue, { color: colors.text }]}>{pathway.selectedState ? `${pathway.selectedState}${pathway.selectedLga ? ` · ${pathway.selectedLga}` : ''}` : 'Choose an area'}</Text></View><Text style={[styles.change, { color: colors.primary }]}>Change</Text></Pressable>
        <View><Text style={[styles.fieldLabel, { color: colors.text }]}>What did you observe?</Text><Text style={[styles.helper, { color: colors.textSecondary }]}>Describe a community-level situation. Do not include names, phone numbers, test results, or other personal health details.</Text><TextInput multiline maxLength={1500} value={observation} onChangeText={setObservation} placeholder="For example: several households on one street are asking where to get safe water…" placeholderTextColor={colors.textMuted} style={[styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surfaceSunken }]} /><Text style={[styles.count, { color: colors.textMuted }]}>{observation.trim().length}/1500 · minimum 20</Text></View>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: acknowledged }} onPress={() => setAcknowledged((value) => !value)} style={styles.ackRow}><View style={[styles.checkbox, { borderColor: acknowledged ? colors.primary : colors.borderStrong, backgroundColor: acknowledged ? colors.primary : 'transparent' }]}>{acknowledged ? <Icon name="check" size={16} color={colors.textInverse} /> : null}</View><Text style={[styles.ackText, { color: colors.text }]}>I understand this stays unverified and private until a response partner reviews it.</Text></Pressable>
        {error ? <Text role="alert" style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
        <Pressable disabled={busy || !pathway.selectedState || observation.trim().length < 20 || !acknowledged} onPress={() => void send()} style={[styles.primary, { backgroundColor: colors.primary }, (busy || !pathway.selectedState || observation.trim().length < 20 || !acknowledged) && styles.disabled]}><Text style={[styles.primaryText, { color: colors.textInverse }]}>{busy ? 'Sending…' : 'Send for private review'}</Text></Pressable>
      </Card>}
    </ScrollView>
    <AreaPickerModal visible={areaOpen} state={pathway.selectedState} lga={pathway.selectedLga} onClose={() => setAreaOpen(false)} onSelect={pathway.setArea} />
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { padding: Spacing.lg, gap: Spacing.lg }, boundary: { borderRadius: BorderRadius.input, padding: Spacing.md, flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm }, boundaryText: { flex: 1, fontFamily: FontFamily.medium, fontSize: FontSize.sm, lineHeight: 21 }, card: { gap: Spacing.lg }, title: { fontFamily: FontFamily.displayBold, fontSize: FontSize.xl }, body: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, lineHeight: 21 }, area: { minHeight: 60, borderWidth: StyleSheet.hairlineWidth, borderRadius: BorderRadius.input, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md }, label: { fontFamily: FontFamily.semibold, fontSize: 9, letterSpacing: 1 }, areaValue: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm, marginTop: 2 }, change: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm }, fieldLabel: { fontFamily: FontFamily.semibold, fontSize: FontSize.base }, helper: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, lineHeight: 21, marginTop: Spacing.xs }, input: { minHeight: 156, marginTop: Spacing.md, borderWidth: StyleSheet.hairlineWidth, borderRadius: BorderRadius.input, padding: Spacing.md, textAlignVertical: 'top', fontFamily: FontFamily.regular, fontSize: FontSize.base, lineHeight: 23 }, count: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, textAlign: 'right', marginTop: Spacing.xs }, ackRow: { minHeight: 48, flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm }, checkbox: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' }, ackText: { flex: 1, fontFamily: FontFamily.medium, fontSize: FontSize.sm, lineHeight: 21 }, primary: { minHeight: 52, borderRadius: BorderRadius.input, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.md }, primaryText: { fontFamily: FontFamily.semibold, fontSize: FontSize.base }, disabled: { opacity: 0.45 }, error: { fontFamily: FontFamily.medium, fontSize: FontSize.sm, lineHeight: 21 },
});
