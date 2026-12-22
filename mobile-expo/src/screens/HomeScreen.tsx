import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { BorderRadius, FontFamily, FontSize, LineHeight, Shadows, Spacing } from '../../theme';
import { AreaPickerModal, Card, Icon, PathwayHeader, PermissionsPrimerModal } from '../components';
import { useCholeraPathway } from '../hooks/CholeraPathwayContext';
import { useLocationContext } from '../hooks/LocationContext';
import { useTheme } from '../hooks/useTheme';
import { useUser } from '../hooks/useUser';

export default function HomeScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user } = useUser();
  const { error: locationError, locationSharingEnabled } = useLocationContext();
  const pathway = useCholeraPathway();
  const [areaOpen, setAreaOpen] = useState(false);
  const liveWarnings = useMemo(() => pathway.warnings?.warnings.filter((item) => !item.is_training) ?? [], [pathway.warnings]);
  const trainingWarning = useMemo(() => pathway.warnings?.warnings.find((item) => item.is_training) ?? null, [pathway.warnings]);
  const warningStatusKnown = !pathway.loading && !pathway.warningError && (pathway.warnings?.state === 'current_warning' || pathway.warnings?.state === 'no_current_warning');
  const bottomPadding = Math.max(insets.bottom, 12) + 96;
  const firstName = user?.name?.split(/\s+/)[0];

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <PathwayHeader eyebrow={firstName ? `Hello, ${firstName}` : 'MedGuard'} title="What do you need today?" onOpenAccount={() => navigation.navigate('Account')} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={pathway.loading} onRefresh={() => void pathway.refresh(true)} tintColor={colors.primary} />}>
        <Animated.View entering={FadeInDown.duration(360)} style={styles.primaryGrid}>
          <Card variant="accent" style={styles.pathCard} onPress={() => navigation.navigate('Updates')}>
            <View style={[styles.iconWell, { backgroundColor: colors.surface }]}><Icon name="bell" color={colors.primary} size={25} /></View>
            <Text style={[styles.pathTitle, { color: colors.text }]}>What is happening in my area?</Text>
            <Text style={[styles.pathBody, { color: colors.textSecondary }]}>See reviewed warnings, their exact scope, and what to do.</Text>
            <View style={styles.pathLink}><Text style={[styles.pathLinkText, { color: colors.primary }]}>Open updates</Text><Icon name="arrow-right" color={colors.primary} /></View>
          </Card>
          <Card variant="elevated" style={styles.pathCard} onPress={() => navigation.navigate('Care')}>
            <View style={[styles.iconWell, { backgroundColor: colors.primaryTint }]}><Icon name="heart-pulse" color={colors.primary} size={25} /></View>
            <Text style={[styles.pathTitle, { color: colors.text }]}>I feel unwell</Text>
            <Text style={[styles.pathBody, { color: colors.textSecondary }]}>Check reviewed danger signs and find the right level of care.</Text>
            <View style={styles.pathLink}><Text style={[styles.pathLinkText, { color: colors.primary }]}>Start care check</Text><Icon name="arrow-right" color={colors.primary} /></View>
          </Card>
        </Animated.View>

        <Pressable accessibilityRole="button" onPress={() => setAreaOpen(true)} style={[styles.areaRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.areaIcon, { backgroundColor: colors.primaryTint }]}><Icon name="map-pin" color={colors.primary} /></View>
          <View style={styles.areaCopy}>
            <Text style={[styles.areaLabel, { color: colors.textMuted }]}>AREA FOR WARNINGS</Text>
            <Text style={[styles.areaValue, { color: colors.text }]}>{pathway.selectedState ? `${pathway.selectedState}${pathway.selectedLga ? ` · ${pathway.selectedLga}` : ''}` : 'Choose your state and LGA'}</Text>
          </View>
          <Text style={[styles.change, { color: colors.primary }]}>Change</Text>
        </Pressable>

        {locationError && locationSharingEnabled ? <Card variant="sunken" style={styles.messageCard}><Text style={[styles.messageTitle, { color: colors.text }]}>Location unavailable</Text><Text style={[styles.messageBody, { color: colors.textSecondary }]}>{locationError}</Text></Card> : null}

        {pathway.warningError ? <Card variant="sunken" style={styles.messageCard}><Text style={[styles.messageTitle, { color: colors.text }]}>Updates could not be checked</Text><Text style={[styles.messageBody, { color: colors.textSecondary }]}>The last response was not treated as proof that your area is safe. Pull down to retry.</Text></Card> : null}

        {pathway.selectedState ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}><View><Text style={[styles.sectionEyebrow, { color: colors.primary }]}>REVIEWED INFORMATION</Text><Text style={[styles.sectionTitle, { color: colors.text }]}>For your selected area</Text></View><Pressable onPress={() => navigation.navigate('Updates')}><Text style={[styles.viewAll, { color: colors.primary }]}>View all</Text></Pressable></View>
            {warningStatusKnown && liveWarnings.length > 0 ? liveWarnings.slice(0, 1).map((warning) => (
              <Card key={warning.id} style={styles.warningCard} onPress={() => navigation.navigate('Updates')}>
                <View style={styles.badgeRow}><View style={[styles.badge, { backgroundColor: colors.successLight }]}><Text style={[styles.badgeText, { color: colors.success }]}>CURRENT REVIEWED WARNING</Text></View><Text style={[styles.date, { color: colors.textMuted }]}>{new Date(warning.publisher_published_at).toLocaleDateString()}</Text></View>
                <Text style={[styles.warningTitle, { color: colors.text }]}>{warning.title}</Text><Text style={[styles.warningBody, { color: colors.textSecondary }]}>{warning.scope_description}</Text><Text style={[styles.publisher, { color: colors.textMuted }]}>{warning.publisher}</Text>
              </Card>
            )) : warningStatusKnown ? <Card variant="sunken" style={styles.messageCard}><Text style={[styles.messageTitle, { color: colors.text }]}>No current reviewed warning found</Text><Text style={[styles.messageBody, { color: colors.textSecondary }]}>This means MedGuard has no active reviewed warning for this selection. It does not mean disease is absent.</Text></Card> : <Card variant="sunken" style={styles.messageCard}><Text style={[styles.messageTitle, { color: colors.text }]}>{pathway.loading ? 'Checking reviewed sources…' : 'Reviewed status unavailable'}</Text><Text style={[styles.messageBody, { color: colors.textSecondary }]}>The latest status cannot be confirmed yet. Open Updates for details.</Text></Card>}
          </View>
        ) : null}

        {trainingWarning ? (
          <View style={[styles.training, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.trainingTop}><View style={[styles.trainingIcon, { backgroundColor: colors.warningLight }]}><Icon name="clipboard" color={colors.warning} /></View><View style={styles.trainingCopy}><Text style={[styles.trainingLabel, { color: colors.warning }]}>HISTORICAL TRAINING REPLAY · 2017</Text><Text style={[styles.trainingTitle, { color: colors.text }]}>See how the Kwara pathway works</Text></View></View>
            <Text style={[styles.trainingBody, { color: colors.textSecondary }]}>This dated WHO report is used for training. It is not a current emergency.</Text>
            <Pressable style={styles.inlineAction} onPress={() => navigation.navigate('Updates')}><Text style={[styles.inlineActionText, { color: colors.primary }]}>Open the replay</Text><Icon name="arrow-right" color={colors.primary} /></Pressable>
          </View>
        ) : null}

        <Pressable onPress={() => navigation.navigate('ResearchLab')} style={[styles.labLink, { borderColor: colors.border }]}>
          <Icon name="flask" color={colors.textSecondary} />
          <View style={styles.areaCopy}><Text style={[styles.labTitle, { color: colors.text }]}>Research Lab</Text><Text style={[styles.labBody, { color: colors.textSecondary }]}>Experimental models and maps. They never create public warnings.</Text></View><Icon name="chevron-right" color={colors.textMuted} />
        </Pressable>
      </ScrollView>
      <AreaPickerModal visible={areaOpen} state={pathway.selectedState} lga={pathway.selectedLga} onClose={() => setAreaOpen(false)} onSelect={pathway.setArea} />
      <PermissionsPrimerModal />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { paddingHorizontal: Spacing.lg, gap: Spacing.lg }, primaryGrid: { gap: Spacing.md }, pathCard: { minHeight: 205 },
  iconWell: { width: 48, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.base }, pathTitle: { fontFamily: FontFamily.displayBold, fontSize: FontSize['2xl'], lineHeight: 29 },
  pathBody: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, lineHeight: 21, marginTop: Spacing.sm, maxWidth: 310 }, pathLink: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 'auto', paddingTop: Spacing.base }, pathLinkText: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm },
  areaRow: { minHeight: 72, borderWidth: StyleSheet.hairlineWidth, borderRadius: BorderRadius.card, paddingHorizontal: Spacing.md, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, ...Shadows.sm }, areaIcon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }, areaCopy: { flex: 1 }, areaLabel: { fontFamily: FontFamily.semibold, fontSize: 10, letterSpacing: 1 }, areaValue: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm, marginTop: 3 }, change: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm },
  section: { gap: Spacing.md }, sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }, sectionEyebrow: { fontFamily: FontFamily.semibold, fontSize: FontSize.overline, letterSpacing: 1.1 }, sectionTitle: { fontFamily: FontFamily.displayBold, fontSize: FontSize.xl, marginTop: 3 }, viewAll: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm, minHeight: 44, textAlignVertical: 'center' }, warningCard: { gap: Spacing.sm }, badgeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm }, badge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 6 }, badgeText: { fontFamily: FontFamily.bold, fontSize: 9, letterSpacing: 0.8 }, date: { fontFamily: FontFamily.regular, fontSize: FontSize.xs }, warningTitle: { fontFamily: FontFamily.displayBold, fontSize: FontSize.xl }, warningBody: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, lineHeight: 21 }, publisher: { fontFamily: FontFamily.medium, fontSize: FontSize.xs },
  messageCard: { gap: 4 }, messageTitle: { fontFamily: FontFamily.semibold, fontSize: FontSize.base }, messageBody: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, lineHeight: FontSize.sm * LineHeight.normal }, training: { borderWidth: StyleSheet.hairlineWidth, borderRadius: BorderRadius.card, padding: Spacing.lg, gap: Spacing.md }, trainingTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md }, trainingIcon: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }, trainingCopy: { flex: 1 }, trainingLabel: { fontFamily: FontFamily.bold, fontSize: 9, letterSpacing: 0.7 }, trainingTitle: { fontFamily: FontFamily.displayBold, fontSize: FontSize.lg, marginTop: 3 }, trainingBody: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, lineHeight: 21 }, inlineAction: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start' }, inlineActionText: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm }, labLink: { minHeight: 80, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: Spacing.md, flexDirection: 'row', alignItems: 'center', gap: Spacing.md }, labTitle: { fontFamily: FontFamily.semibold, fontSize: FontSize.base }, labBody: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, lineHeight: 18, marginTop: 2 },
});
