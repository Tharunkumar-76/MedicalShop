import React from 'react';
import {StyleSheet, Text, useWindowDimensions, View} from 'react-native';
import {LineChart} from 'react-native-chart-kit';

import type {DailySales} from '../types';

interface MonthlySalesChartProps {
  data: DailySales[];
}

function sparseLabel(date: string, index: number, length: number): string {
  if (index % 5 !== 0 && index !== length - 1) {
    return '';
  }

  const [, month, day] = date.split('-');
  return `${day}/${month}`;
}

export function MonthlySalesChart({
  data,
}: MonthlySalesChartProps): React.JSX.Element {
  const {width} = useWindowDimensions();

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Last 30 Days Revenue</Text>
      {data.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>No data</Text>
        </View>
      ) : (
        <LineChart
          bezier
          chartConfig={{
            backgroundGradientFrom: '#FFFFFF',
            backgroundGradientTo: '#FFFFFF',
            color: opacity => `rgba(22, 128, 60, ${opacity})`,
            decimalPlaces: 0,
            fillShadowGradientFrom: '#86EFAC',
            fillShadowGradientFromOpacity: 0.45,
            fillShadowGradientTo: '#FFFFFF',
            fillShadowGradientToOpacity: 0.05,
            labelColor: opacity => `rgba(71, 85, 105, ${opacity})`,
            propsForBackgroundLines: {
              stroke: '#E2E8F0',
              strokeDasharray: '4 4',
            },
            propsForDots: {
              r: '2',
              stroke: '#16803C',
              strokeWidth: '1',
            },
            strokeWidth: 3,
          }}
          data={{
            labels: data.map((item, index) =>
              sparseLabel(item.date, index, data.length),
            ),
            datasets: [{data: data.map(item => item.revenue)}],
          }}
          fromZero
          height={230}
          style={styles.chart}
          width={Math.max(260, width - 56)}
          withInnerLines
          withOuterLines={false}
          withVerticalLines={false}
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
