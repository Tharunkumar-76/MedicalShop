import React, {useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';

import type {InventorySort} from '../utils/inventory';

interface SortDropdownProps {
  onChange: (sort: InventorySort) => void;
  value: InventorySort;
}

const options: Array<{label: string; value: InventorySort}> = [
  {label: 'Name A-Z', value: 'name'},
  {label: 'Stock Low-High', value: 'stock'},
  {label: 'Expiry Soonest', value: 'expiry'},
];

export function SortDropdown({
  onChange,
  value,
}: SortDropdownProps): React.JSX.Element {
  const [isOpen, setIsOpen] = useState(false);
  const selected = options.find(option => option.value === value) ?? options[0];

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{expanded: isOpen}}
        onPress={() => setIsOpen(open => !open)}
        style={styles.trigger}>
        <Text style={styles.triggerLabel}>Sort: {selected.label}</Text>
        <Text style={styles.arrow}>{isOpen ? '▴' : '▾'}</Text>
      </Pressable>

      {isOpen && (
        <View style={styles.options}>
          {options.map(option => (
            <Pressable
              accessibilityRole="button"
              key={option.value}
              onPress={() => {
                onChange(option.value);
                setIsOpen(false);
              }}
              style={[
                styles.option,
                option.value === value && styles.optionSelected,
              ]}>
              <Text
                style={[
                  styles.optionText,
                  option.value === value && styles.optionTextSelected,
                ]}>
                {option.label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 10,
  },
  trigger: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#B8C8D8',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 50,
    paddingHorizontal: 14,
  },
  triggerLabel: {
    color: '#334155',
    fontSize: 16,
    fontWeight: '700',
  },
  arrow: {
    color: '#1565C0',
    fontSize: 19,
  },
  options: {
    backgroundColor: '#FFFFFF',
    borderColor: '#B8C8D8',
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 5,
    overflow: 'hidden',
  },
  option: {
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 14,
  },
  optionSelected: {
    backgroundColor: '#E3F2FD',
  },
  optionText: {
    color: '#334155',
    fontSize: 16,
  },
  optionTextSelected: {
    color: '#1565C0',
    fontWeight: '800',
  },
});
