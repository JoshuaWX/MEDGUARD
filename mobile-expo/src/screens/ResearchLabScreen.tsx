import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, Icon, ScreenHeader } from '../components';
import { useTheme } from '../hooks/useTheme';
import { BorderRadius, FontFamily, FontSize, LineHeight, Spacing } from '../../theme';

export default function ResearchLabScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  return <View style={[styles.screen, { backgroundColor: colors.background }]}>
    <ScreenHeader title="Research Lab" overline="Experimental · not public warning" onBack={() => navigation.goBack()} subtitle="Models stay here until they are prospectively validated." size="compact" />
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 12) + Spacing.xl }]}>
      <View style={[styles.boundary, { backgroundColor: colors.warningLight }]}><Icon name="alert-triangle" color={colors.warning} /><Text style={[styles.boundaryText, { color: colors.text }]}>Research Lab output cannot publish a warning, change urgency, or trigger a public notification.</Text></View>
      <Card style={styles.card} onPress={() => navigation.navigate('ExperimentalMap', { initialMode: 'risk' })}>
        <View style={[styles.icon, { backgroundColor: colors.primaryTint }]}><Icon name="map" color={colors.primary} size={26} /></View><Text style={[styles.title, { color: colors.text }]}>Seasonal indicator map</Text><Text style={[styles.body, { color: colors.textSecondary }]}>Explore model output with its scope and limitations. Rainfall associations are not evidence of a current cholera outbreak.</Text><View style={styles.action}><Text style={[styles.actionText, { color: colors.primary }]}>Open experimental map</Text><Icon name="arrow-right" color={colors.primary} /></View>
      </Card>
      <Card style={styles.card} onPress={() => navigation.navigate('BrainReport', { scope: 'area' })}>
        <View style={[styles.icon, { backgroundColor: colors.primaryTint }]}><Icon name="flask" color={colors.primary} size={26} /></View><Text style={[styles.title, { color: colors.text }]}>Model explanation</Text><Text style={[styles.body, { color: colors.textSecondary }]}>Inspect how experimental context is assembled. It remains separate from the reviewed-warning pathway.</Text><View style={styles.action}><Text style={[styles.actionText, { color: colors.primary }]}>View research explanation</Text><Icon name="arrow-right" color={colors.primary} /></View>
      </Card>
      <Card style={styles.card} onPress={() => navigation.navigate('BrainReport', { scope: 'personal' })}>
        <View style={[styles.icon, { backgroundColor: colors.primaryTint }]}><Icon name="activity" color={colors.primary} size={26} /></View><Text style={[styles.title, { color: colors.text }]}>Experimental personal model</Text><Text style={[styles.body, { color: colors.textSecondary }]}>Inspect the earlier personal scoring experiment. It does not change a reviewed warning, a care urgency result, or a partner handoff.</Text><View style={styles.action}><Text style={[styles.actionText, { color: colors.primary }]}>View research explanation</Text><Icon name="arrow-right" color={colors.primary} /></View>
      </Card>
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { padding: Spacing.lg, gap: Spacing.lg }, boundary: { borderRadius: BorderRadius.input, padding: Spacing.md, flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm }, boundaryText: { flex: 1, fontFamily: FontFamily.medium, fontSize: FontSize.xs, lineHeight: 18 }, card: { gap: Spacing.md }, icon: { width: 50, height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center' }, title: { fontFamily: FontFamily.displayBold, fontSize: FontSize.xl }, body: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, lineHeight: FontSize.sm * LineHeight.normal }, action: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }, actionText: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm },
});
