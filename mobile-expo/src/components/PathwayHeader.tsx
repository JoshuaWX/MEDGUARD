import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontFamily, FontSize, Spacing } from '../../theme';
import { useTheme } from '../hooks/useTheme';
import Icon from './Icon';

export default function PathwayHeader({ title, eyebrow, onOpenAccount }: { title: string; eyebrow?: string; onOpenAccount: () => void }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  return (
    <View style={[styles.wrap, { paddingTop: insets.top + Spacing.md }]}>
      <View style={styles.copy}>
        {eyebrow ? <Text style={[styles.eyebrow, { color: colors.primary }]}>{eyebrow.toUpperCase()}</Text> : null}
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open profile and settings"
        onPress={onOpenAccount}
        style={[styles.menu, { backgroundColor: colors.surface, borderColor: colors.border }]}
      >
        <Icon name="user" color={colors.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.base },
  copy: { flex: 1 },
  eyebrow: { fontFamily: FontFamily.semibold, fontSize: FontSize.overline, letterSpacing: 1.1 },
  title: { fontFamily: FontFamily.displayBold, fontSize: FontSize['2xl'], marginTop: 2 },
  menu: { width: 46, height: 46, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
});
