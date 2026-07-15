import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';

export type DashboardPeriod = 'today' | 'week' | 'month';

interface PeriodToggleProps {
  disabled?: boolean;
  onChange: (period: DashboardPeriod) => void;
  value: DashboardPeriod;
}

const periods: Array<{label: string; value: DashboardPeriod}> = [
  {label: 'Today', value: 'today'},
  {label: 'This Week', value: 'week'},
  {label: 'This Month', value: 'month'},
];

export function PeriodToggle({
  disabled = false,
  onChange,
  value,
}: PeriodToggleProps): React.JSX.Element {
  return (
    <View accessibilityRole="tablist" style={styles.container}>
      {periods.map(period => {
        const selected = period.value === value;

        return (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{selected}}
            disabled={disabled}
            key={period.value}
            onPress={() => onChange(period.value)}
            style={[
              styles.button,
              selected && styles.buttonSelected,
            ]}>
            <Text
              style={[
                styles.buttonText,
                selected && styles.buttonTextSelected,
              ]}>
              {period.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#E8EEF4',
    borderRadius: 11,
    flexDirection: 'row',
    padding: 4,
  },
  button: {
    alignItems: 'center',
    borderRadius: 8,
    flex: 1,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 4,
  },
  buttonSelected: {
    backgroundColor: '#1565C0',
  },
  buttonText: {
    color: '#475569',
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  buttonTextSelected: {
    color: '#FFFFFF',
  },
});
