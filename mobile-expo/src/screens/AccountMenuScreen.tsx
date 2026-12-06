import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Card, Icon, ScreenHeader } from '../components';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import { useUser } from '../hooks/useUser';
import { BorderRadius, FontFamily, FontSize, Spacing } from '../../theme';

export default function AccountMenuScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user: authUser, isGuest } = useAuth();
  const { user } = useUser();
  const rows = [
    { icon: 'user' as const, title: 'Profile and personal records', detail: 'Your personal details and health preferences', route: 'Profile' },
    { icon: 'bell' as const, title: 'Notifications', detail: 'Choose how reviewed updates reach you', route: 'Alerts' },
    { icon: 'settings' as const, title: 'Settings and privacy', detail: 'Permissions, appearance, support, and account controls', route: 'Settings' },
    { icon: 'flask' as const, title: 'Research Lab', detail: 'Experimental models kept separate from public warnings', route: 'ResearchLab' },
  ];
  return <View style={[styles.screen, { backgroundColor: colors.background }]}>
    <ScreenHeader title="Account" overline="Profile and settings" onBack={() => navigation.goBack()} size="compact" />
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 12) + Spacing.xl }]}>
      <Card variant="accent" style={styles.identity}>
        <Avatar size={54} source={user?.avatarUrl} />
        <View style={{ flex: 1 }}><Text style={[styles.name, { color: colors.text }]}>{isGuest ? 'Guest access' : user?.name || authUser?.email || 'MedGuard account'}</Text><Text style={[styles.email, { color: colors.textSecondary }]}>{isGuest ? 'Warnings, guidance, urgency checks, and care browsing remain available.' : authUser?.email}</Text></View>
      </Card>
      <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>{rows.map((row, index) => <Pressable key={row.route} onPress={() => navigation.navigate(row.route)} style={[styles.row, index < rows.length - 1 && { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}><View style={[styles.icon, { backgroundColor: colors.primaryTint }]}><Icon name={row.icon} color={colors.primary} /></View><View style={{ flex: 1 }}><Text style={[styles.rowTitle, { color: colors.text }]}>{row.title}</Text><Text style={[styles.rowDetail, { color: colors.textSecondary }]}>{row.detail}</Text></View><Icon name="chevron-right" color={colors.textMuted} /></Pressable>)}</View>
      {isGuest ? <Pressable onPress={() => navigation.navigate('SignIn')} style={[styles.signIn, { backgroundColor: colors.primary }]}><Text style={[styles.signInText, { color: colors.textInverse }]}>Sign in for personal features</Text></Pressable> : null}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { padding: Spacing.lg, gap: Spacing.lg }, identity: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md }, name: { fontFamily: FontFamily.displayBold, fontSize: FontSize.lg }, email: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, lineHeight: 20, marginTop: 3 }, group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: BorderRadius.card, overflow: 'hidden' }, row: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm }, icon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }, rowTitle: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm }, rowDetail: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, lineHeight: 18, marginTop: 2 }, signIn: { minHeight: 52, borderRadius: BorderRadius.input, alignItems: 'center', justifyContent: 'center' }, signInText: { fontFamily: FontFamily.semibold, fontSize: FontSize.sm },
});
