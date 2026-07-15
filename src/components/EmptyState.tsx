import React from 'react';
import {StyleSheet, Text, View} from 'react-native';

interface EmptyStateProps {
  icon?: React.ReactNode;
  subtitle?: string;
  title: string;
}

export function EmptyState({
  icon,
  subtitle,
  title,
}: EmptyStateProps): React.JSX.Element {
  return (
    <View style={styles.container}>
      {icon ? <View style={styles.icon}>{icon}</View> : null}
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 150,
    padding: 24,
  },
  icon: {
    marginBottom: 12,
  },
  title: {
    color: '#334155',
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
  },
  subtitle: {
    color: '#64748B',
    fontSize: 16,
    lineHeight: 23,
    marginTop: 6,
    textAlign: 'center',
  },
});
