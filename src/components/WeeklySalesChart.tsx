import React from 'react';
import {StyleSheet, Text, useWindowDimensions, View} from 'react-native';
import {BarChart} from 'react-native-chart-kit';

import type {DailySales} from '../types';

interface WeeklySalesChartProps {
  data: DailySales[];
}

function dayLabel(date: string): string {
  const [, month, day] = date.split('-');
  return `${day}/${month}`;
}

export function WeeklySalesChart({
  data,
}: WeeklySalesChartProps): React.JSX.Element {
  const {width} = useWindowDimensions();

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Last 7 Days Revenue</Text>
      {data.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>No data</Text>
        </View>
      ) : (
        <BarChart
          chartConfig={{
            backgroundGradientFrom: '#FFFFFF',
            backgroundGradientTo: '#FFFFFF',
            barPercentage: 0.58,
            color: opacity => `rgba(21, 101, 192, ${opacity})`,
            decimalPlaces: 0,
            labelColor: opacity => `rgba(71, 85, 105, ${opacity})`,
            propsForBackgroundLines: {
              stroke: '#E2E8F0',
              strokeDasharray: '4 4',
            },
          }}
          data={{
            labels: data.map(item => dayLabel(item.date)),
            datasets: [{data: data.map(item => item.revenue)}],
          }}
          fromZero
          height={230}
          showBarTops={false}
          style={styles.chart}
          width={Math.max(260, width - 56)}
          withInnerLines
          yAxisLabel="₹"
          yAxisSuffix=""
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE7EF',
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 14,
    overflow: 'hidden',
    paddingTop: 16,
  },
  title: {
    color: '#102A43',
    fontSize: 18,
    fontWeight: '800',
    paddingHorizontal: 16,
  },
  chart: {
    borderRadius: 12,
    marginLeft: -2,
    marginTop: 10,
  },
  empty: {
    alignItems: 'center',
    height: 180,
    justifyContent: 'center',
  },
  emptyText: {
    color: '#64748B',
    fontSize: 16,
  },
});
