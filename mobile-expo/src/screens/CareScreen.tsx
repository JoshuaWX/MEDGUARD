import React, { useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AreaPickerModal, Card, Icon, PathwayHeader } from '../components';
import { useAuth } from '../hooks/useAuth';
import { useCholeraPathway } from '../hooks/CholeraPathwayContext';
import { useTheme } from '../hooks/useTheme';
import {
  createCareHandoff,
  emptyUrgencyAnswers,
  runCholeraUrgencyCheck,
  type CholeraUrgencyAnswers,
  type UrgencyAssessment,
} from '../services/choleraPathway';
import { BorderRadius, FontFamily, FontSize, LineHeight, Spacing } from '../../theme';

type Choice<T extends string> = { value: T; label: string };

function ChoiceRow<T extends string>({ value, choices, onChange }: { value: T; choices: Choice<T>[]; onChange: (value: T) => void }) {
  const { colors } = useTheme();
  return <View style={styles.choices}>{choices.map((choice) => <Pressable key={choice.value} accessibilityRole="radio" accessibilityState={{ checked: value === choice.value }} onPress={() => onChange(choice.value)} style={[styles.choice, { borderColor: colors.border }, value === choice.value && { backgroundColor: colors.primary, borderColor: colors.primary }]}><Text style={[styles.choiceText, { color: value === choice.value ? colors.textInverse : colors.text }]}>{choice.label}</Text></Pressable>)}</View>;
}

function SwitchRow({ label, value, onValueChange, danger = false }: { label: string; value: boolean; onValueChange: (value: boolean) => void; danger?: boolean }) {
  const { colors } = useTheme();
  return <View style={[styles.switchRow, { borderBottomColor: colors.border }]}><Text style={[styles.switchLabel, { color: danger ? colors.danger : colors.text }]}>{label}</Text><Switch value={value} onValueChange={onValueChange} trackColor={{ false: colors.borderStrong, true: danger ? colors.danger : colors.primary }} /></View>;
}

export default function CareScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user, isGuest } = useAuth();
  const pathway = useCholeraPathway();
  const [areaOpen, setAreaOpen] = useState(false);
  const [answers, setAnswers] = useState<CholeraUrgencyAnswers>(emptyUrgencyAnswers());
  const [step, setStep] = useState(0);
  const [checking, setChecking] = useState(false);
  const [assessment, setAssessment] = useState<UrgencyAssessment | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [handoff, setHandoff] = useState<{ referral_code: string; expires_at: string; responsePointId: string } | null>(null);
  const matchingWarning = useMemo(() => pathway.warnings?.warnings.find((item) => item.relevance !== 'not_in_scope') ?? null, [pathway.warnings]);

  const update = <K extends keyof CholeraUrgencyAnswers>(key: K, value: CholeraUrgencyAnswers[K]) => setAnswers((current) => ({ ...current, [key]: value }));
  const runCheck = async () => {
    setChecking(true); setCheckError(null);
    const result = await runCholeraUrgencyCheck(answers);
    setChecking(false);
    if (result.error || !result.assessment) { setCheckError(result.error?.message ?? 'The urgency check is unavailable. Seek direct care if you are concerned.'); return; }
    setAssessment(result.assessment); setStep(4);
  };
  const reset = () => { setAnswers(emptyUrgencyAnswers()); setAssessment(null); setCheckError(null); setConsent(false); setHandoff(null); setStep(0); };
  const sendHandoff = async (responsePointId: string) => {
    if (!assessment || !consent) return;
    setSending(true); setCheckError(null);
    const result = await createCareHandoff({ responsePointId, warningId: matchingWarning?.id, answers });
    setSending(false);
    if (result.error || !result.data?.handoff) { setCheckError(result.error?.message ?? 'The handoff could not be sent.'); return; }
    setHandoff({ ...result.data.handoff, responsePointId });
  };

  const outcomeColor = assessment?.outcome === 'emergency' || assessment?.outcome === 'urgent_now' ? colors.danger : assessment?.outcome === 'same_day_care' ? colors.warning : colors.success;
  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <PathwayHeader eyebrow="Non-diagnostic urgency check" title="Care" onOpenAccount={() => navigation.navigate('Account')} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 12) + 96 }]} keyboardShouldPersistTaps="handled">
        <View style={[styles.trainingBanner, { backgroundColor: colors.warningLight }]}><Icon name="info" color={colors.warning} /><Text style={[styles.trainingText, { color: colors.text }]}>This cholera pathway is a training prototype. It checks reviewed danger signs; it does not identify an illness.</Text></View>

        <Pressable onPress={() => setAreaOpen(true)} style={[styles.area, { borderColor: colors.border, backgroundColor: colors.surface }]}><Icon name="map-pin" color={colors.primary} /><View style={{ flex: 1 }}><Text style={[styles.areaLabel, { color: colors.textMuted }]}>CARE AREA</Text><Text style={[styles.areaValue, { color: colors.text }]}>{pathway.selectedState ? `${pathway.selectedState}${pathway.selectedLga ? ` · ${pathway.selectedLga}` : ''}` : 'Choose an area'}</Text></View><Text style={[styles.change, { color: colors.primary }]}>Change</Text></Pressable>

        {step < 4 ? (
          <Card variant="elevated" style={styles.assessmentCard}>
            <View style={styles.progressRow}>{[0, 1, 2, 3].map((item) => <View key={item} style={[styles.progress, { backgroundColor: item <= step ? colors.primary : colors.border }]} />)}</View>
            <Text style={[styles.questionOverline, { color: colors.primary }]}>STEP {step + 1} OF 4</Text>
            {step === 0 ? <><Text style={[styles.question, { color: colors.text }]}>Who needs help, and what is happening?</Text><Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Age group</Text><ChoiceRow value={answers.ageGroup} choices={[{ value: 'under_5', label: 'Under 5' }, { value: 'age_5_to_64', label: '5–64' }, { value: 'age_65_plus', label: '65+' }]} onChange={(value) => update('ageGroup', value)} /><Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Watery stool in the last 24 hours</Text><ChoiceRow value={answers.wateryStools} choices={[{ value: 'none', label: 'None' }, { value: 'one_or_two', label: '1–2 times' }, { value: 'three_or_more', label: '3 or more' }]} onChange={(value) => update('wateryStools', value)} /></> : null}
            {step === 1 ? <><Text style={[styles.question, { color: colors.text }]}>Can they keep fluids down?</Text><Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Vomiting</Text><ChoiceRow value={answers.vomiting} choices={[{ value: 'none', label: 'None' }, { value: 'some', label: 'Some' }, { value: 'everything', label: 'Everything' }]} onChange={(value) => update('vomiting', value)} /><SwitchRow label="Able to drink or breast-feed" value={answers.canDrink} onValueChange={(value) => update('canDrink', value)} danger={!answers.canDrink} /></> : null}
            {step === 2 ? <><Text style={[styles.question, { color: colors.text }]}>How alert and strong are they?</Text><Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Alertness</Text><ChoiceRow value={answers.alertness} choices={[{ value: 'normal', label: 'Normal' }, { value: 'drowsy', label: 'Drowsy' }, { value: 'confused', label: 'Confused' }, { value: 'unconscious', label: 'Unconscious' }]} onChange={(value) => update('alertness', value)} /><Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Strength</Text><ChoiceRow value={answers.weakness} choices={[{ value: 'none', label: 'Usual' }, { value: 'weak', label: 'Weak' }, { value: 'unable_to_sit', label: 'Cannot sit' }]} onChange={(value) => update('weakness', value)} /></> : null}
            {step === 3 ? <><Text style={[styles.question, { color: colors.text }]}>Select every sign you can see</Text><SwitchRow label="Dizziness" value={answers.dizziness} onValueChange={(value) => update('dizziness', value)} /><SwitchRow label="Sunken eyes" value={answers.sunkenEyes} onValueChange={(value) => update('sunkenEyes', value)} /><SwitchRow label="Blood in stool" value={answers.bloodInStool} onValueChange={(value) => update('bloodInStool', value)} danger /><SwitchRow label="Convulsion" value={answers.convulsion} onValueChange={(value) => update('convulsion', value)} danger /></> : null}
            <View style={styles.navRow}>{step > 0 ? <Pressable onPress={() => setStep((value) => value - 1)} style={[styles.secondaryButton, { borderColor: colors.border }]}><Text style={[styles.secondaryText, { color: colors.text }]}>Back</Text></Pressable> : <View />}{step < 3 ? <Pressable onPress={() => setStep((value) => value + 1)} style={[styles.primaryButton, { backgroundColor: colors.primary }]}><Text style={[styles.primaryText, { color: colors.textInverse }]}>Continue</Text></Pressable> : <Pressable disabled={checking} onPress={() => void runCheck()} style={[styles.primaryButton, { backgroundColor: colors.primary }, checking && { opacity: 0.55 }]}><Text style={[styles.primaryText, { color: colors.textInverse }]}>{checking ? 'Checking…' : 'See care level'}</Text></Pressable>}</View>
          </Card>
        ) : null}

        {assessment ? (
          <Card style={{ ...styles.resultCard, borderColor: outcomeColor, borderWidth: 1.5 }}>
            <View style={[styles.resultIcon, { backgroundColor: `${outcomeColor}18` }]}><Icon name={assessment.outcome === 'emergency' ? 'alert-triangle' : 'heart-pulse'} color={outcomeColor} size={28} /></View>
            <Text style={[styles.resultTitle, { color: colors.text }]}>{assessment.headline}</Text>
            <Text style={[styles.resultAction, { color: colors.textSecondary }]}>{assessment.immediateAction}</Text>
            {assessment.reasons.map((reason) => <View key={reason} style={styles.reason}><View style={[styles.reasonDot, { backgroundColor: outcomeColor }]} /><Text style={[styles.reasonText, { color: colors.textSecondary }]}>{reason}</Text></View>)}
            <View style={[styles.causeBox, { backgroundColor: colors.surfaceSunken }]}><Text style={[styles.causeTitle, { color: colors.text }]}>What this result means</Text><Text style={[styles.causeText, { color: colors.textSecondary }]}>{assessment.possibleCauses}</Text></View>
            {(assessment.outcome === 'emergency' || assessment.outcome === 'urgent_now') ? <Pressable onPress={() => void Linking.openURL('tel:112')} style={[styles.callButton, { backgroundColor: colors.danger }]}><Icon name="phone" color={colors.textInverse} /><Text style={[styles.primaryText, { color: colors.textInverse }]}>Call emergency help · 112</Text></Pressable> : null}
            <Pressable onPress={reset} style={[styles.secondaryButton, { borderColor: colors.border, alignSelf: 'stretch' }]}><Text style={[styles.secondaryText, { color: colors.text }]}>Start again</Text></Pressable>
          </Card>
        ) : null}

        {checkError ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>{checkError}</Text> : null}

        {assessment ? <View style={styles.careSection}><Text style={[styles.sectionTitle, { color: colors.text }]}>Verified response points</Text><Text style={[styles.sectionCopy, { color: colors.textSecondary }]}>Only locations whose capability and availability have been confirmed for this pathway appear here.</Text>
          {pathway.responsePoints.length === 0 ? <Card variant="sunken"><Text style={[styles.emptyTitle, { color: colors.text }]}>{pathway.loading ? 'Checking response points…' : pathway.pointError ? 'Response points could not be checked' : 'No verified response point available'}</Text><Text style={[styles.emptyBody, { color: colors.textSecondary }]}>Seek care at the nearest health facility. For outbreak information, call NCDC Connect Centre on 6232.</Text><Pressable onPress={() => void Linking.openURL('tel:6232')} style={styles.textLink}><Text style={[styles.textLinkLabel, { color: colors.primary }]}>Call 6232</Text></Pressable></Card> : pathway.responsePoints.map((point) => <Card key={point.id} style={styles.pointCard}><View style={styles.pointTop}><View style={[styles.pointIcon, { backgroundColor: point.isTraining ? colors.warningLight : colors.successLight }]}><Icon name="stethoscope" color={point.isTraining ? colors.warning : colors.success} /></View><View style={{ flex: 1 }}><Text style={[styles.pointName, { color: colors.text }]}>{point.name}</Text><Text style={[styles.pointStatus, { color: point.isTraining ? colors.warning : colors.success }]}>{point.isTraining ? 'TRAINING DESTINATION' : 'PARTNER VERIFIED'}</Text></View></View><Text style={[styles.pointAddress, { color: colors.textSecondary }]}>{point.address ?? `${point.lga ?? point.state}, ${point.state}`}</Text><Text style={[styles.pointCapability, { color: colors.textMuted }]}>{point.capabilities.map((item) => item.capability.replace(/_/g, ' ')).join(' · ')}</Text>{point.directions_url ? <Pressable onPress={() => void Linking.openURL(point.directions_url!)} style={styles.textLink}><Text style={[styles.textLinkLabel, { color: colors.primary }]}>Open directions</Text></Pressable> : null}
            <>
              <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: consent }} onPress={() => setConsent((value) => !value)} style={styles.consentRow}>
                <View style={[styles.checkbox, { borderColor: colors.primary }, consent && { backgroundColor: colors.primary }]}>{consent ? <Icon name="check" color={colors.textInverse} size={15} /> : null}</View>
                <Text style={[styles.consentText, { color: colors.textSecondary }]}>I consent to send this urgency result, relevant answers, and a referral code to this {point.isTraining ? 'training ' : ''}response point. My other health records are not included.</Text>
              </Pressable>
              {handoff?.responsePointId === point.id ? <View style={[styles.successBox, { backgroundColor: colors.successLight }]}><Text style={[styles.successTitle, { color: colors.success }]}>{point.isTraining ? 'Training handoff submitted' : 'Care handoff submitted'}</Text><Text style={[styles.successCode, { color: colors.text }]}>{handoff.referral_code}</Text><Text style={[styles.successText, { color: colors.textSecondary }]}>The partner console can now acknowledge this limited referral.</Text></View> : <Pressable disabled={!consent || sending} onPress={() => isGuest || !user ? navigation.navigate('SignIn') : void sendHandoff(point.id)} style={[styles.primaryButton, { backgroundColor: colors.primary, alignSelf: 'stretch' }, (!consent || sending) && { opacity: 0.45 }]}><Text style={[styles.primaryText, { color: colors.textInverse }]}>{isGuest || !user ? 'Sign in to send handoff' : sending ? 'Sending…' : point.isTraining ? 'Send training handoff' : 'Send care handoff'}</Text></Pressable>}
            </>
          </Card>)}
        </View> : null}
      </ScrollView>
      <AreaPickerModal visible={areaOpen} state={pathway.selectedState} lga={pathway.selectedLga} onClose={() => setAreaOpen(false)} onSelect={pathway.setArea} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { paddingHorizontal: Spacing.lg, gap: Spacing.lg }, trainingBanner: { borderRadius: BorderRadius.input, padding: Spacing.md, flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm }, trainingText: { flex: 1, fontFamily: FontFamily.medium, fontSize: FontSize.xs, lineHeight: 18 }, area: { minHeight: 68, borderRadius: BorderRadius.card, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: Spacing.base, flexDirection: 'row', alignItems: 'center', gap: Spacing.md }, areaLabel: { fontFamily: FontFamily.semibold, fontSize: 9, letterSpacing: 1 }, areaValue: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm, marginTop: 3 }, change: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm }, assessmentCard: { gap: Spacing.md }, progressRow: { flexDirection: 'row', gap: 5 }, progress: { flex: 1, height: 4, borderRadius: 2 }, questionOverline: { fontFamily: FontFamily.semibold, fontSize: FontSize.overline, letterSpacing: 1 }, question: { fontFamily: FontFamily.displayBold, fontSize: FontSize.xl, lineHeight: 26 }, fieldLabel: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm, marginTop: Spacing.xs }, choices: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }, choice: { minHeight: 46, borderRadius: 23, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' }, choiceText: { fontFamily: FontFamily.medium, fontSize: FontSize.sm }, switchRow: { minHeight: 54, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md }, switchLabel: { flex: 1, fontFamily: FontFamily.medium, fontSize: FontSize.sm }, navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm, marginTop: Spacing.sm }, primaryButton: { minHeight: 50, minWidth: 126, borderRadius: BorderRadius.input, paddingHorizontal: Spacing.base, alignItems: 'center', justifyContent: 'center' }, primaryText: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm, textAlign: 'center' }, secondaryButton: { minHeight: 50, minWidth: 96, borderRadius: BorderRadius.input, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: Spacing.base, alignItems: 'center', justifyContent: 'center' }, secondaryText: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm }, error: { fontFamily: FontFamily.medium, fontSize: FontSize.sm, lineHeight: 20 }, resultCard: { gap: Spacing.md }, resultIcon: { width: 54, height: 54, borderRadius: 17, alignItems: 'center', justifyContent: 'center' }, resultTitle: { fontFamily: FontFamily.displayBold, fontSize: FontSize['2xl'] }, resultAction: { fontFamily: FontFamily.regular, fontSize: FontSize.base, lineHeight: FontSize.base * LineHeight.normal }, reason: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm }, reasonDot: { width: 7, height: 7, borderRadius: 4, marginTop: 7 }, reasonText: { flex: 1, fontFamily: FontFamily.regular, fontSize: FontSize.sm, lineHeight: 21 }, causeBox: { borderRadius: BorderRadius.input, padding: Spacing.md }, causeTitle: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm }, causeText: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, lineHeight: 18, marginTop: 4 }, callButton: { minHeight: 52, borderRadius: BorderRadius.input, flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', justifyContent: 'center' }, careSection: { gap: Spacing.md }, sectionTitle: { fontFamily: FontFamily.displayBold, fontSize: FontSize.xl }, sectionCopy: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, lineHeight: 21, marginTop: -6 }, emptyTitle: { fontFamily: FontFamily.semibold, fontSize: FontSize.base }, emptyBody: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, lineHeight: 21, marginTop: 4 }, pointCard: { gap: Spacing.md }, pointTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md }, pointIcon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }, pointName: { fontFamily: FontFamily.displayBold, fontSize: FontSize.lg }, pointStatus: { fontFamily: FontFamily.bold, fontSize: 9, letterSpacing: 0.7, marginTop: 3 }, pointAddress: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, lineHeight: 20 }, pointCapability: { fontFamily: FontFamily.medium, fontSize: FontSize.xs, textTransform: 'capitalize' }, textLink: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }, textLinkLabel: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm }, consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm }, checkbox: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' }, consentText: { flex: 1, fontFamily: FontFamily.regular, fontSize: FontSize.xs, lineHeight: 18 }, successBox: { borderRadius: BorderRadius.input, padding: Spacing.md }, successTitle: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm }, successCode: { fontFamily: FontFamily.displayBold, fontSize: FontSize.xl, letterSpacing: 1, marginTop: 4 }, successText: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, lineHeight: 18, marginTop: 4 },
});
