import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';

import {MonthlySalesChart} from '../components/MonthlySalesChart';
import {
  type DashboardPeriod,
  PeriodToggle,
} from '../components/PeriodToggle';
import {SalesSummaryCard} from '../components/SalesSummaryCard';
import {TopMedicinesList} from '../components/TopMedicinesList';
import {WeeklySalesChart} from '../components/WeeklySalesChart';
import {dashboardService} from '../services/dashboardService';
import {medicineService} from '../services/medicineService';
import {billService} from '../services/billService';
import type {DailySales, SaleSummary, TopMedicine} from '../types';
import {formatRupees} from '../utils/helpers';

const EMPTY_SUMMARY: SaleSummary = {revenue: 0, units: 0, count: 0};

const periodDays: Record<DashboardPeriod, number> = {
  today: 1,
  week: 7,
  month: 30,
};

export interface DashboardScreenProps {
  onOpenSellHistory?: () => void;
  onOpenDistributors?: () => void;
}

export function DashboardScreen({
  onOpenSellHistory,
  onOpenDistributors,
}: DashboardScreenProps): React.JSX.Element {
  const [period, setPeriod] = useState<DashboardPeriod>('today');
  const [summary, setSummary] = useState<SaleSummary>(EMPTY_SUMMARY);
  const [weeklyData, setWeeklyData] = useState<DailySales[]>([]);
  const [monthlyData, setMonthlyData] = useState<DailySales[]>([]);
  const [topMedicines, setTopMedicines] = useState<TopMedicine[]>([]);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const loadDashboard = useCallback(
    async (refreshing = false) => {
      const currentRequestId = requestId.current + 1;
      requestId.current = currentRequestId;

      if (refreshing) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      try {
        const days = periodDays[period];
        const [nextSummary, nextWeekly, nextMonthly, nextTop, lowStockItems] =
          await Promise.all([
            period === 'today'
              ? dashboardService.getTodaySummary()
              : dashboardService.getPeriodSummary(days),
            dashboardService.getWeeklyData(),
            dashboardService.getMonthlyData(),
            dashboardService.getTopMedicines(7),
            medicineService.getLowStockMedicines(10),
          ]);

        if (currentRequestId !== requestId.current) {
          return;
        }

        setSummary(nextSummary);
        setWeeklyData(nextWeekly);
        setMonthlyData(nextMonthly);
        setTopMedicines(nextTop);
        setLowStockCount(lowStockItems.length);
        setError(null);
      } catch (loadError) {
        if (currentRequestId === requestId.current) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Could not load dashboard.',
          );
        }
      } finally {
        if (currentRequestId === requestId.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [period],
  );

  const handleShareReport = async () => {
    const reportText = `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `       VELANGINI MEDICALS      \n` +
      `     📞 9912088490             \n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `Today's Sales Report Summary\n` +
      `Date: ${new Date().toLocaleDateString('en-IN')}\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `Revenue Today   : ${formatRupees(summary.revenue)}\n` +
      `Transactions    : ${summary.count}\n` +
      `Units Sold      : ${summary.units}\n` +
      `Low Stock Alert : ${lowStockCount} items\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `Keep track of inventory!`;
      
    await billService.shareViaWhatsApp(reportText);
  };

  useEffect(() => {
    loadDashboard().catch(() => undefined);
  }, [loadDashboard]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.title}>Shop Records</Text>
        <Text style={styles.subtitle}>Sales, customer dues and stock overview</Text>
      </View>

      {isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color="#1B5E20" size="large" />
          <Text style={styles.loadingText}>Loading sales…</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              colors={['#1B5E20']}
              onRefresh={() => loadDashboard(true)}
              refreshing={isRefreshing}
            />
          }>
          
          {/* Today's Report Summary Panel */}
          <View style={styles.reportCard}>
            <View style={styles.reportCardHeader}>
              <Text style={styles.reportCardTitle}>📋 Today's Report Summary</Text>
              <Pressable onPress={handleShareReport} style={styles.reportShareBtn}>
                <Text style={styles.reportShareText}>Share Report</Text>
              </Pressable>
            </View>
            <View style={styles.reportRow}>
              <View style={styles.reportItem}>
                <Text style={styles.reportItemLabel}>Revenue</Text>
                <Text style={styles.reportItemVal}>{formatRupees(summary.revenue)}</Text>
              </View>
              <View style={styles.reportItem}>
              <Text style={styles.reportItemLabel}>Bills</Text>
                <Text style={styles.reportItemVal}>{summary.count}</Text>
              </View>
              <View style={styles.reportItem}>
                <Text style={styles.reportItemLabel}>Low Stock</Text>
                <Text style={[styles.reportItemVal, lowStockCount > 0 && styles.textRed]}>
                  {lowStockCount} items
                </Text>
              </View>
            </View>
          </View>

          <PeriodToggle
            disabled={isRefreshing}
            onChange={setPeriod}
            value={period}
          />

          <View style={styles.quickActions}>
            <Pressable
              onPress={onOpenSellHistory}
              style={({pressed}) => [
                styles.quickButton,
                pressed && styles.quickButtonPressed,
              ]}>
              <Text style={styles.quickButtonTitle}>Sales & Khatha</Text>
              <Text style={styles.quickButtonSub}>Bills and customer due</Text>
            </Pressable>
            <Pressable
              onPress={onOpenDistributors}
              style={({pressed}) => [
                styles.quickButton,
                pressed && styles.quickButtonPressed,
              ]}>
              <Text style={styles.quickButtonTitle}>Suppliers</Text>
              <Text style={styles.quickButtonSub}>Bills and supplied stock</Text>
            </Pressable>
          </View>

          {error && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <View style={styles.summarySpacing}>
            <SalesSummaryCard period={period} summary={summary} />
          </View>
          <WeeklySalesChart data={weeklyData} />
          <MonthlySalesChart data={monthlyData} />
          <TopMedicinesList data={topMedicines} />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: '#F1F8F1',
    flex: 1,
  },
  header: {
    backgroundColor: '#FFFFFF',
    borderBottomColor: '#C8DFC8',
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  title: {
    color: '#1B5E20',
    fontSize: 24,
    fontWeight: '900',
  },
  subtitle: {
    color: '#4A6741',
    fontSize: 16,
    marginTop: 3,
  },
  content: {
    padding: 14,
    paddingBottom: 34,
    gap: 12,
  },
  reportCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#C8DFC8',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 8,
  },
  reportCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#E8F5E9',
    paddingBottom: 10,
    marginBottom: 10,
  },
  reportCardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#102A43',
  },
  reportShareBtn: {
    backgroundColor: '#E8F5E9',
    borderColor: '#1B5E20',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  reportShareText: {
    color: '#1B5E20',
    fontSize: 13,
    fontWeight: '800',
  },
  reportRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  reportItem: {
    flex: 1,
    alignItems: 'center',
  },
  reportItemLabel: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '700',
  },
  reportItemVal: {
    fontSize: 15,
    fontWeight: '900',
    color: '#1B5E20',
    marginTop: 4,
  },
  textRed: {
    color: '#C62828',
  },
  summarySpacing: {
    marginTop: 2,
  },
  quickActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  quickButton: {
    backgroundColor: '#FFFFFF',
    borderColor: '#C8DFC8',
    borderRadius: 14,
    borderWidth: 1,
    flex: 1,
    padding: 14,
  },
  quickButtonPressed: {
    backgroundColor: '#E8F5E9',
  },
  quickButtonTitle: {
    color: '#1B5E20',
    fontSize: 16,
    fontWeight: '900',
  },
  quickButtonSub: {
    color: '#64748B',
    fontSize: 13,
    marginTop: 3,
  },
  loading: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  loadingText: {
    color: '#64748B',
    fontSize: 16,
    marginTop: 10,
  },
  errorBanner: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 14,
    padding: 12,
  },
  errorText: {
    color: '#991B1B',
    fontSize: 15,
    lineHeight: 21,
  },
});
