/**
 * Whether a sub-machine's functional safety functions (interlocks, e-stops,
 * light curtains…) were tested, plus notes. Server migration 106.
 *
 * Tapping the selected option again clears it back to "not recorded", which is
 * the honest state for a sub-machine nobody has looked at yet.
 */

import { Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextStyle } from 'react-native';
import { Colors } from '@/constants/Colors';

export type SafetyFunctionTests = 'carried_out' | 'not_carried_out' | 'not_applicable';

export const SAFETY_FUNCTION_TEST_OPTIONS: { value: SafetyFunctionTests; label: string; color: string }[] = [
  { value: 'carried_out', label: 'Carried out', color: Colors.success },
  { value: 'not_carried_out', label: 'Not carried out', color: Colors.danger },
  { value: 'not_applicable', label: 'N/A', color: Colors.textMuted },
];

export function safetyFunctionTestsLabel(value: string | null | undefined): string | null {
  return SAFETY_FUNCTION_TEST_OPTIONS.find(o => o.value === value)?.label ?? null;
}

type Props = {
  value: SafetyFunctionTests | null;
  notes: string;
  onChange: (value: SafetyFunctionTests | null) => void;
  onNotesChange: (notes: string) => void;
  labelStyle?: StyleProp<TextStyle>;
  inputStyle?: StyleProp<TextStyle>;
};

/** The three status buttons alone — also on the sub-machine screen, so marking
 *  tests done is one tap, not a trip into Edit. */
export function SafetyFunctionTestsChips({
  value, onChange,
}: { value: SafetyFunctionTests | null; onChange: (value: SafetyFunctionTests | null) => void }) {
  return (
    <View style={styles.row}>
      {SAFETY_FUNCTION_TEST_OPTIONS.map(option => {
        const selected = value === option.value;
        return (
          <Pressable
            key={option.value}
            style={[
              styles.chip,
              selected && { backgroundColor: option.color, borderColor: option.color },
            ]}
            onPress={() => onChange(selected ? null : option.value)}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityState={{ selected }}
          >
            <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function SafetyFunctionTestsField({
  value, notes, onChange, onNotesChange, labelStyle, inputStyle,
}: Props) {
  return (
    <View>
      <Text style={labelStyle}>Safety function tests</Text>
      <SafetyFunctionTestsChips value={value} onChange={onChange} />
      <TextInput
        style={[inputStyle, styles.notes]}
        value={notes}
        onChangeText={onNotesChange}
        placeholder="Which functions were tested, or why not"
        placeholderTextColor={Colors.textLight}
        multiline
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  chip: {
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  chipText: { fontSize: 15, fontWeight: '600', color: Colors.text },
  chipTextSelected: { color: '#fff' },
  notes: { minHeight: 80, maxHeight: 200, textAlignVertical: 'top' },
});
