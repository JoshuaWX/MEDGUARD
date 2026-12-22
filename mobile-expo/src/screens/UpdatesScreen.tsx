import React, { useMemo, useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AreaPickerModal, Card, Icon, PathwayHeader } from '../components';
import { useCholeraPathway } from '../hooks/CholeraPathwayContext';
import { warningDisplayState } from '../services/warningDisplay';
import { useTheme } from '../hooks/useTheme';
import type { ReviewedWarning } from '../services/choleraPathway';
import { BorderRadius, FontFamily, FontSize, LineHeight, Spacing } from '../../theme';

function relevanceLabel(warning: ReviewedWarning) {
  if (warning.relevance === 'lga_in_scope') return 'Your selected LGA is named in the source scope.';
  if (warning.relevance === 'state_in_scope') return 'This warning is scoped to the selected state.';
  if (warning.relevance === 'state_in_scope_lga_unknown') return 'The state matches. Choose an LGA to check the narrower source scope.';
  return 'This warning does not include the selected area.';
}

function WarningCard({ warning, stale = false }: { warning: ReviewedWarning; stale?: boolean }) {
  const { colors } = useTheme();
  const [guideOpen, setGuideOpen] = useState(false);
  const training = warning.is_training;
  return (
    <Card style={{ ...styles.warningCard, ...(warning.relevance === 'not_in_scope' ? { opacity: 0.62 } : {}) }}>
      <View style={styles.metaRow}>
        <View style={[styles.tag, { backgroundColor: training ? colors.warningLight : colors.successLight }]}>
          <Text style={[styles.tagText, { color: training || stale ? colors.warning : colors.success }]}>{training ? 'HISTORICAL TRAINING REPLAY' : stale ? 'LAST RETRIEVED WARNING' : 'CURRENT REVIEWED WARNING'}</Text>
        </View>
        <Text style={[styles.date, { color: colors.textMuted }]}>{new Date(warning.publisher_published_at).toLocaleDateString()}</Text>
      </View>
      <Text style={[styles.cardTitle, { color: colors.text }]}>{warning.title}</Text>
      <Text style={[styles.cardBody, { color: colors.textSecondary }]}>{warning.summary}</Text>
      <View style={[styles.scopeBox, { backgroundColor: colors.surfaceSunken }]}>
        <Icon name="map-pin" size={17} color={colors.primary} />
        <View style={{ flex: 1 }}><Text style={[styles.scopeTitle, { color: colors.text }]}>{warning.scope_description}</Text><Text style={[styles.scopeBody, { color: colors.textSecondary }]}>{relevanceLabel(warning)}</Text></View>
      </View>
      <View style={styles.detailGrid}>
        <View style={styles.detail}><Text style={[styles.detailLabel, { color: colors.textMuted }]}>PUBLISHER</Text><Text style={[styles.detailValue, { color: colors.text }]}>{warning.publisher}</Text></View>
        <View style={styles.detail}><Text style={[styles.detailLabel, { color: colors.textMuted }]}>EVIDENCE</Text><Text style={[styles.detailValue, { color: colors.text }]}>{warning.evidence_kind === 'official_notice' ? 'Official notice' : 'Partner-reviewed report'}</Text></View>
        <View style={styles.detail}><Text style={[styles.detailLabel, { color: colors.textMuted }]}>VALIDITY</Text><Text style={[styles.detailValue, { color: colors.text }]}>{training ? 'Historical replay only' : `Until ${new Date(warning.valid_until).toLocaleDateString()}`}</Text></View>
        <View style={styles.detail}><Text style={[styles.detailLabel, { color: colors.textMuted }]}>GUIDE</Text><Text style={[styles.detailValue, { color: colors.text }]}>{warning.guide?.review_status === 'clinically_reviewed' ? 'Clinically reviewed' : 'Source-grounded training'}</Text></View>
      </View>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" onPress={() => setGuideOpen((value) => !value)} style={[styles.actionButton, { backgroundColor: colors.primary }]}><Text style={[styles.actionPrimary, { color: colors.textInverse }]}>{guideOpen ? 'Hide action guide' : 'Read action guide'}</Text></Pressable>
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(warning.source_url)} style={[styles.actionButton, { borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth }]}><Text style={[styles.actionSecondary, { color: colors.text }]}>Open source</Text></Pressable>
      </View>
      {guideOpen && warning.guide ? (
        <View style={[styles.guide, { borderTopColor: colors.border }]}>
          <Text style={[styles.guideTitle, { color: colors.text }]}>What to do</Text>
          {warning.guide.prevention_steps.map((step, index) => <View key={`prevention-${index}`} style={styles.step}><View style={[styles.dot, { backgroundColor: colors.primary }]} /><Text style={[styles.stepText, { color: colors.textSecondary }]}>{step}</Text></View>)}
          <Text style={[styles.guideTitle, { color: colors.text }]}>Get care without delay if</Text>
          {warning.guide.danger_signs.map((step, index) => <View key={`danger-${index}`} style={styles.step}><Icon name="alert-triangle" size={16} color={colors.danger} /><Text style={[styles.stepText, { color: colors.textSecondary }]}>{step}</Text></View>)}
          {training ? <Text style={[styles.trainingNote, { color: colors.warning }]}>Training content. It must be clinically reviewed with a response partner before live pilot use.</Text> : null}
        </View>
      ) : null}
    </Card>
  );
}

export default function UpdatesScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const pathway = useCholeraPathway();
  const [areaOpen, setAreaOpen] = useState(false);
  const relevant = useMemo(() => pathway.warnings?.warnings.filter((item) => item.relevance !== 'not_in_scope') ?? [], [pathway.warnings]);
  const current = relevant.filter((item) => !item.is_training);
  const training = relevant.filter((item) => item.is_training);
  const display = warningDisplayState({ selectedState: pathway.selectedState, loading: pathway.loading, error: pathway.warningError, warnings: pathway.warnings });
  const sourceUnavailable = display === 'unavailable';
  const sourceStale = display === 'stale';
  const sourceReady = display === 'ready';
  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <PathwayHeader eyebrow="Reviewed health information" title="Updates" onOpenAccount={() => navigation.navigate('Account')} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 12) + 96 }]} refreshControl={<RefreshControl refreshing={pathway.loading} onRefresh={() => void pathway.refresh(true)} tintColor={colors.primary} />}>
        <Pressable onPress={() => setAreaOpen(true)} style={[styles.area, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Icon name="map-pin" color={colors.primary} /><View style={{ flex: 1 }}><Text style={[styles.areaLabel, { color: colors.textMuted }]}>CHECKING</Text><Text style={[styles.areaValue, { color: colors.text }]}>{pathway.selectedState ? `${pathway.selectedState}${pathway.selectedLga ? ` · ${pathway.selectedLga}` : ''}` : 'No area chosen'}</Text></View><Text style={[styles.change, { color: colors.primary }]}>Change</Text>
        </Pressable>
        {!pathway.selectedState ? <Card variant="accent"><Text style={[styles.emptyTitle, { color: colors.text }]}>Choose an area first</Text><Text style={[styles.emptyBody, { color: colors.textSecondary }]}>MedGuard will compare it with the geographic scope named by each reviewed source.</Text></Card> : null}
        {display === 'loading' ? <Card variant="sunken"><Text style={[styles.emptyTitle, { color: colors.text }]}>Checking reviewed sources…</Text></Card> : null}
        {sourceUnavailable || sourceStale ? <Card variant="sunken"><Text accessibilityLiveRegion="polite" style={[styles.emptyTitle, { color: colors.text }]}>{sourceStale ? 'Reviewed information may be out of date' : 'Source check unavailable'}</Text><Text style={[styles.emptyBody, { color: colors.textSecondary }]}>We cannot confirm the latest reviewed status right now. This is not a safety message. Pull down to retry.</Text></Card> : null}
        {pathway.selectedState && sourceReady && !pathway.loading && current.length === 0 ? <View style={styles.empty}><View style={[styles.emptyIcon, { backgroundColor: colors.primaryTint }]}><Icon name="shield-check" color={colors.primary} size={28} /></View><Text style={[styles.emptyTitle, { color: colors.text }]}>No current reviewed warning found</Text><Text style={[styles.emptyBody, { color: colors.textSecondary }]}>MedGuard has no active reviewed warning matching this selection. Disease may still be present, so use the care check if someone feels unwell.</Text></View> : null}
        {current.length > 0 ? <View style={styles.section}><Text style={[styles.sectionTitle, { color: colors.text }]}>{sourceReady ? 'Current reviewed warnings' : 'Previously retrieved warnings'}</Text>{current.map((item) => <WarningCard key={item.id} warning={item} stale={!sourceReady} />)}</View> : null}
        {training.length > 0 ? <View style={styles.section}><View><Text style={[styles.sectionTitle, { color: colors.text }]}>Training replay</Text><Text style={[styles.sectionCopy, { color: colors.textSecondary }]}>WHO's dated 2017 Kwara report demonstrates scope, guidance, urgency, and referral without fabricating a current event.</Text></View>{training.map((item) => <WarningCard key={item.id} warning={item} />)}</View> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Open health news" onPress={() => navigation.navigate('HealthNews')} style={[styles.area, { backgroundColor: colors.surface, borderColor: colors.border }]}><Icon name="info" color={colors.primary} /><View style={{ flex: 1 }}><Text style={[styles.reportTitle, { color: colors.text }]}>Health news</Text><Text style={[styles.reportBody, { color: colors.textSecondary }]}>Official updates and general health information</Text></View><Text style={[styles.change, { color: colors.primary }]}>View</Text></Pressable>
        <Card variant="sunken" style={styles.reportPrompt}>
          <View style={[styles.reportIcon, { backgroundColor: colors.primaryTint }]}><Icon name="message" color={colors.primary} /></View>
          <View style={{ flex: 1 }}><Text style={[styles.reportTitle, { color: colors.text }]}>Observed something in your community?</Text><Text style={[styles.reportBody, { color: colors.textSecondary }]}>Send an unverified observation to the private partner review queue. It will not become a public warning automatically.</Text></View>
          <Pressable accessibilityRole="button" onPress={() => navigation.navigate('CommunityReport')} style={[styles.reportButton, { borderColor: colors.border }]}><Text style={[styles.reportButtonText, { color: colors.primary }]}>Share observation</Text></Pressable>
        </Card>
      </ScrollView>
      <AreaPickerModal visible={areaOpen} state={pathway.selectedState} lga={pathway.selectedLga} onClose={() => setAreaOpen(false)} onSelect={pathway.setArea} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { paddingHorizontal: Spacing.lg, gap: Spacing.lg }, area: { minHeight: 68, borderRadius: BorderRadius.card, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: Spacing.base, flexDirection: 'row', alignItems: 'center', gap: Spacing.md }, areaLabel: { fontFamily: FontFamily.semibold, fontSize: 9, letterSpacing: 1 }, areaValue: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm, marginTop: 3 }, change: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm }, section: { gap: Spacing.md }, sectionTitle: { fontFamily: FontFamily.displayBold, fontSize: FontSize.xl }, sectionCopy: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, lineHeight: 21, marginTop: 4 }, warningCard: { gap: Spacing.md }, metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm }, tag: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 6 }, tagText: { fontFamily: FontFamily.bold, fontSize: 9, letterSpacing: 0.7 }, date: { fontFamily: FontFamily.regular, fontSize: FontSize.xs }, cardTitle: { fontFamily: FontFamily.displayBold, fontSize: FontSize.xl }, cardBody: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, lineHeight: 21 }, scopeBox: { borderRadius: BorderRadius.input, padding: Spacing.md, flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm }, scopeTitle: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm }, scopeBody: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, lineHeight: 18, marginTop: 3 }, detailGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md }, detail: { width: '46%', minWidth: 130 }, detailLabel: { fontFamily: FontFamily.semibold, fontSize: 9, letterSpacing: 0.8 }, detailValue: { fontFamily: FontFamily.medium, fontSize: FontSize.xs, lineHeight: 18, marginTop: 3 }, actions: { flexDirection: 'row', gap: Spacing.sm }, actionButton: { minHeight: 46, flex: 1, borderRadius: BorderRadius.input, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.sm }, actionPrimary: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm }, actionSecondary: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm }, guide: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.base, gap: Spacing.sm }, guideTitle: { fontFamily: FontFamily.semibold, fontSize: FontSize.base, marginTop: Spacing.xs }, step: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm }, dot: { width: 6, height: 6, borderRadius: 3, marginTop: 7 }, stepText: { flex: 1, fontFamily: FontFamily.regular, fontSize: FontSize.sm, lineHeight: FontSize.sm * LineHeight.normal }, trainingNote: { fontFamily: FontFamily.medium, fontSize: FontSize.xs, lineHeight: 18, marginTop: Spacing.sm }, empty: { alignItems: 'center', paddingVertical: Spacing.xl, paddingHorizontal: Spacing.lg }, emptyIcon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.md }, emptyTitle: { fontFamily: FontFamily.displayBold, fontSize: FontSize.lg, textAlign: 'center' }, emptyBody: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, lineHeight: 21, textAlign: 'center', marginTop: Spacing.sm }, reportPrompt: { gap: Spacing.md }, reportIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }, reportTitle: { fontFamily: FontFamily.semibold, fontSize: FontSize.base }, reportBody: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, lineHeight: 21, marginTop: 4 }, reportButton: { minHeight: 48, borderWidth: StyleSheet.hairlineWidth, borderRadius: BorderRadius.input, alignItems: 'center', justifyContent: 'center' }, reportButtonText: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm },
});
