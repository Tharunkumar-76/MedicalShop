import React from 'react';
import {StyleSheet, Text, View} from 'react-native';

import type {SaleSummary} from '../types';
import {formatRupees} from '../utils/helpers';
import type {DashboardPeriod} from './PeriodToggle';

interface SalesSummaryCardProps {
  period: DashboardPeriod;
  summary: SaleSummary;
}

const periodTitles: Record<DashboardPeriod, string> = {
  today: "Today's Sales",
  week: 'This Week',
  month: 'This Month',
};

export function SalesSummaryCard({
  period,
  summary,
}: SalesSummaryCardProps): React.JSX.Element {
  const isEmpty = summary.count === 0;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{periodTitles[period]}</Text>
      {isEmpty ? (
        <Text style={styles.emptyText}>
          {period === 'today'
            ? 'No sales recorded yet today'
            : 'No sales recorded for this period'}
        </Text>
      ) : (
        <View style={styles.metrics}>
          <View style={styles.primaryMetric}>
            <Text style={styles.primaryLabel}>Revenue</Text>
            <Text adjustsFontSizeToFit numberOfLines={1} style={styles.revenue}>
              {formatRupees(summary.revenue)}
            </Text>
          </View>
          <View style={styles.metric}>
            <Text style={styles.metricValue}>{summary.units}</Text>
            <Text style={styles.metricLabel}>Units sold</Text>
          </View>
          <View style={styles.metric}>
            <Text style={styles.metricValue}>{summary.count}</Text>
            <Text style={styles.metricLabel}>Transactions</Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#1565C0',
    borderRadius: 16,
    padding: 18,
  },
  title: {
    color: '#DBEAFE',
    fontSize: 17,
    fontWeight: '700',
  },
  emptyText: {
    color: '#FFFFFF',
    fontSize: 17,
    lineHeight: 24,
    marginTop: 16,
  },
  metrics: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    gap: 12,
    marginTop: 18,
  },
  primaryMetric: {
    flex: 1.6,
  },
  primaryLabel: {
    color: '#DBEAFE',
    fontSize: 14,
  },
  revenue: {
    color: '#FFFFFF',
    fontSize: 27,
    fontWeight: '800',
    marginTop: 3,
  },
  metric: {
    alignItems: 'center',
    flex: 1,
  },
  metricValue: {
    color: '#FFFFFF',
    fontSize: 23,
    fontWeight: '800',
  },
  metricLabel: {
    color: '#DBEAFE',
    fontSize: 13,
    marginTop: 3,
    textAlign: 'center',
  },
});
