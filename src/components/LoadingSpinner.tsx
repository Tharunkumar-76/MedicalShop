import React from 'react';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';

interface LoadingSpinnerProps {
  label?: string;
  size?: 'small' | 'large';
}

export function LoadingSpinner({
  label = 'Loading…',
  size = 'large',
}: LoadingSpinnerProps): React.JSX.Element {
  return (
    <View accessibilityRole="progressbar" style={styles.container}>
      <ActivityIndicator color="#1565C0" size={size} />
      {label ? <Text style={styles.label}>{label}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    minHeight: 140,
    padding: 24,
  },
  label: {
    color: '#64748B',
    fontSize: 16,
    marginTop: 10,
    textAlign: 'center',
  },
});
