import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Company } from '@/lib/clock';
import { colors, spacing } from '@/lib/theme';

/** Small colored tag showing which company something belongs to (PEI / Boom). */
export function CompanyBadge({ company }: { company: Pick<Company, 'short_name' | 'color'> }) {
  return (
    <View style={[styles.badge, { backgroundColor: company.color }]}>
      <Text style={styles.badgeText}>{company.short_name}</Text>
    </View>
  );
}

/** Full-width button, sized for gloves. */
export function BigButton({
  label,
  onPress,
  color = colors.primary,
  busy = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  color?: string;
  busy?: boolean;
  disabled?: boolean;
}) {
  const off = busy || disabled;
  return (
    <Pressable
      accessibilityRole="button"
      style={[styles.bigButton, { backgroundColor: off ? colors.border : color }]}
      onPress={onPress}
      disabled={off}>
      {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.bigButtonText}>{label}</Text>}
    </Pressable>
  );
}

/** A tappable row in a pick list, with a check mark when selected. */
export function OptionRow({
  selected,
  onPress,
  title,
  subtitle,
}: {
  selected: boolean;
  onPress: () => void;
  title: string;
  subtitle?: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.option, selected && styles.optionSelected]}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.optionTitle, selected && styles.optionTitleSelected]}>{title}</Text>
        {subtitle ? <Text style={styles.optionSubtitle}>{subtitle}</Text> : null}
      </View>
      {selected && <Text style={styles.check}>✓</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: { borderRadius: 4, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' },
  badgeText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  bigButton: {
    marginHorizontal: spacing.md,
    borderRadius: 12,
    paddingVertical: 22,
    alignItems: 'center',
  },
  bigButtonText: { color: '#fff', fontSize: 22, fontWeight: '800' },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'transparent',
    minHeight: 56,
  },
  optionSelected: { borderColor: colors.primary },
  optionTitle: { fontSize: 17, color: colors.text, fontWeight: '500' },
  optionTitleSelected: { fontWeight: '800' },
  optionSubtitle: { fontSize: 14, color: colors.muted, marginTop: 2 },
  check: { fontSize: 22, fontWeight: '800', color: colors.primary, marginLeft: spacing.sm },
});
