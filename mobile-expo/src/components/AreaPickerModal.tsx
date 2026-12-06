import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BorderRadius, FontFamily, FontSize, Spacing } from '../../theme';
import { useTheme } from '../hooks/useTheme';
import Icon from './Icon';

export const NIGERIAN_STATES = [
  'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno',
  'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'Federal Capital Territory',
  'Gombe', 'Imo', 'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara',
  'Lagos', 'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers',
  'Sokoto', 'Taraba', 'Yobe', 'Zamfara',
] as const;

const KWARA_TRAINING_LGAS = ['Asa', 'Ilorin East', 'Ilorin South', 'Ilorin West', 'Moro'] as const;

type Props = {
  visible: boolean;
  state: string | null;
  lga: string | null;
  onClose: () => void;
  onSelect: (state: string, lga: string | null) => void;
};

export default function AreaPickerModal({ visible, state, lga, onClose, onSelect }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [draftState, setDraftState] = useState(state ?? 'Kwara');
  const [draftLga, setDraftLga] = useState<string | null>(lga);
  const lgas = useMemo(() => draftState === 'Kwara' ? KWARA_TRAINING_LGAS : [], [draftState]);

  useEffect(() => {
    if (!visible) return;
    setDraftState(state ?? 'Kwara');
    setDraftLga(lga);
  }, [lga, state, visible]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.screen, { backgroundColor: colors.background, paddingTop: insets.top + Spacing.md }]}>
        <View style={styles.header}>
          <View>
            <Text style={[styles.title, { color: colors.text }]}>Choose an area</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>We only match warnings to the scope their source actually names.</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close area picker" onPress={onClose} style={[styles.close, { borderColor: colors.border }]}>
            <Icon name="close" />
          </Pressable>
        </View>

        <Text style={[styles.label, { color: colors.primary }]}>STATE</Text>
        <FlatList
          data={NIGERIAN_STATES}
          keyExtractor={(item) => item}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: draftState === item }}
              onPress={() => { setDraftState(item); setDraftLga(null); }}
              style={[styles.option, { borderColor: colors.border }, draftState === item && { backgroundColor: colors.primaryTint, borderColor: colors.primary }]}
            >
              <Text style={[styles.optionText, { color: colors.text }]}>{item}</Text>
              {draftState === item ? <Icon name="check-circle" color={colors.primary} /> : null}
            </Pressable>
          )}
          ListFooterComponent={draftState === 'Kwara' ? (
            <View style={styles.lgaSection}>
              <Text style={[styles.label, { color: colors.primary }]}>LGA FOR THE HISTORICAL REPLAY</Text>
              <View style={styles.chips}>
                {lgas.map((item) => (
                  <Pressable
                    key={item}
                    onPress={() => setDraftLga(item)}
                    style={[styles.chip, { borderColor: colors.border }, draftLga === item && { backgroundColor: colors.primary, borderColor: colors.primary }]}
                  >
                    <Text style={[styles.chipText, { color: draftLga === item ? colors.textInverse : colors.text }]}>{item}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={[styles.helper, { color: colors.textMuted }]}>Other LGA directories will be added only from reviewed geographic data.</Text>
            </View>
          ) : null}
        />
        <Pressable
          accessibilityRole="button"
          onPress={() => { onSelect(draftState, draftLga); onClose(); }}
          style={[styles.confirm, { backgroundColor: colors.primary, marginBottom: Math.max(insets.bottom, Spacing.base) }]}
        >
          <Text style={[styles.confirmText, { color: colors.textInverse }]}>Use this area</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: Spacing.lg },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.md, marginBottom: Spacing.lg },
  title: { fontFamily: FontFamily.displayBold, fontSize: FontSize['2xl'] },
  subtitle: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, lineHeight: 20, maxWidth: 280, marginTop: 4 },
  close: { width: 44, height: 44, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: FontFamily.semibold, fontSize: FontSize.overline, letterSpacing: 1.1, marginBottom: Spacing.sm },
  list: { gap: Spacing.sm, paddingBottom: Spacing.lg },
  option: { minHeight: 50, paddingHorizontal: Spacing.base, borderWidth: StyleSheet.hairlineWidth, borderRadius: BorderRadius.input, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  optionText: { fontFamily: FontFamily.medium, fontSize: FontSize.base },
  lgaSection: { marginTop: Spacing.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: { minHeight: 44, borderWidth: StyleSheet.hairlineWidth, borderRadius: 22, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontFamily: FontFamily.medium, fontSize: FontSize.sm },
  helper: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, lineHeight: 18, marginTop: Spacing.md },
  confirm: { minHeight: 54, borderRadius: BorderRadius.input, alignItems: 'center', justifyContent: 'center' },
  confirmText: { fontFamily: FontFamily.semibold, fontSize: FontSize.base },
});
