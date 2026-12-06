import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, Icon, ScreenHeader } from '../components';
import { useNotifications } from '../hooks/useNotifications';
import { useTheme } from '../hooks/useTheme';
import { BorderRadius, Colors, FontFamily, FontSize, LineHeight, Spacing } from '../../theme';

export default function AlertsScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { reminderEnabled, communityAlertsEnabled, setReminderEnabled, setCommunityAlertsEnabled, saving } = useNotifications();
  return <View style={[styles.screen, { backgroundColor: colors.background }]}>
    <ScreenHeader title="Notifications" overline="Your choices" onBack={() => navigation.goBack()} subtitle="Control which reviewed updates and reminders reach this device." size="compact" />
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 12) + Spacing.xl }]}>
      <Card variant="accent" style={styles.notice}><Icon name="shield-check" color={colors.primary} /><Text style={[styles.noticeText, { color: colors.text }]}>Only published, in-scope reviewed warnings may create outbreak notifications. Research Lab output cannot notify you.</Text></Card>
      <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <NotificationRow icon="bell" title="Reviewed warnings and Health News" detail="Area-matched warnings and new reviewed public-health updates" value={communityAlertsEnabled} onChange={(value) => void setCommunityAlertsEnabled(value)} disabled={saving} />
        <NotificationRow icon="clock" title="Daily personal check-in" detail="A device reminder for your optional My Health check-in" value={reminderEnabled} onChange={(value) => void setReminderEnabled(value)} disabled={saving} last />
      </View>
      <Pressable onPress={() => { navigation.goBack(); navigation.navigate('MainTabs', { screen: 'Updates' }); }} style={[styles.openUpdates, { borderColor: colors.border }]}><View><Text style={[styles.openTitle, { color: colors.text }]}>Read reviewed updates</Text><Text style={[styles.openBody, { color: colors.textSecondary }]}>Check publisher, date, scope, expiry, and action guide.</Text></View><Icon name="arrow-right" color={colors.primary} /></Pressable>
    </ScrollView>
  </View>;
}

function NotificationRow({ icon, title, detail, value, onChange, disabled, last = false }: { icon: 'bell' | 'clock'; title: string; detail: string; value: boolean; onChange: (value: boolean) => void; disabled: boolean; last?: boolean }) {
  const { colors } = useTheme();
  return <View style={[styles.row, !last && { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}><View style={[styles.icon, { backgroundColor: colors.primaryTint }]}><Icon name={icon} color={colors.primary} /></View><View style={styles.copy}><Text style={[styles.title, { color: colors.text }]}>{title}</Text><Text style={[styles.detail, { color: colors.textSecondary }]}>{detail}</Text></View><Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ false: colors.borderStrong, true: Colors.primaryLight }} thumbColor={value ? colors.primary : colors.textMuted} /></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { padding: Spacing.lg, gap: Spacing.lg }, notice: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm }, noticeText: { flex: 1, fontFamily: FontFamily.medium, fontSize: FontSize.xs, lineHeight: 18 }, group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: BorderRadius.card, overflow: 'hidden' }, row: { minHeight: 92, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md }, icon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }, copy: { flex: 1 }, title: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm }, detail: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, lineHeight: 18, marginTop: 3 }, openUpdates: { minHeight: 76, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md, paddingVertical: Spacing.md }, openTitle: { fontFamily: FontFamily.semibold, fontSize: FontSize.base }, openBody: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, lineHeight: FontSize.xs * LineHeight.normal, marginTop: 3 },
});
