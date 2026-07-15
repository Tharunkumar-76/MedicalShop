import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';

import {salesService, type SalesHistoryPage} from '../services/salesService';
import {billService} from '../services/billService';
import {customerService, type LegacyKhathaGroup} from '../services/customerService';
import type {Customer, Sale, SellUnitType} from '../types';
import {formatRupees, getDateStr, getTodayStr, normalizeDateInput} from '../utils/helpers';
import {showErrorToast, showSuccessToast} from '../utils/toast';
import {queryDocuments, getDocument} from '../firebase/firestoreRest';

interface SellHistoryScreenProps {
  onOpenMedicine: (medicineId: string) => void;
}

const UNIT_FILTERS: Array<{label: string; value: '' | SellUnitType}> = [
  {label: 'All', value: ''},
  {label: 'Box', value: 'box'},
  {label: 'Strip', value: 'strip'},
  {label: 'Loose', value: 'loose'},
];

const PERIOD_FILTERS: Array<{label: string; daysAgo: number | 'all'}> = [
  {label: 'Today', daysAgo: 0},
  {label: 'Week', daysAgo: 6},
  {label: 'Month', daysAgo: 29},
  {label: 'All', daysAgo: 'all'},
];

// Helper accessors
function withId<T>(document: {id: string; data: Omit<T, 'id'>}): T {
  return {id: document.id, ...document.data} as T;
}

function saleDateStr(sale: Sale): string {
  return sale.saleDateStr ?? '';
}

function medicineId(sale: Sale): string {
  return sale.medicineId ?? '';
}

function medicineName(sale: Sale): string {
  return sale.medicineName ?? 'Unknown medicine';
}

function totalAmount(sale: Sale): number {
  return sale.totalAmount ?? 0;
}

function baseUnits(sale: Sale): number {
  return sale.baseUnitsDeducted ?? 0;
}

function formatSaleTime(timeStr?: string): string {
  if (!timeStr) {return '';}
  try {
    const [hoursStr, minutesStr] = timeStr.split(':');
    const hours = parseInt(hoursStr, 10);
    const minutes = parseInt(minutesStr, 10);
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const displayHours = hours % 12 || 12;
    const displayMinutes = String(minutes).padStart(2, '0');
    return `${displayHours}:${displayMinutes} ${ampm}`;
  } catch {
    return timeStr;
  }
}

type SaleEntry =
  | {kind: 'single'; sale: Sale}
  | {kind: 'group'; transactionId: string; sales: Sale[]};

interface GroupedCustomerDues {
  customerName: string;
  totalDue: number;
  lastPurchaseDate: string;
  sales: Sale[];
}

function buildSingleReceiptText(sale: Sale): string {
  const border = '━━━━━━━━━━━━━━━━━━━━━━━━━━━━';
  const dateFormatted = sale.saleDateStr || 'N/A';
  const timeFormatted = formatSaleTime(sale.saleTimeStr);

  let text = `${border}\n`;
  text += `       VELANGINI MEDICALS      \n`;
  text += `     📞 9912088490             \n`;
  text += `${border}\n`;
  text += `Date: ${dateFormatted}  Sale Time: ${timeFormatted}\n`;
  if (sale.customerName) {
    text += `To: ${sale.customerName}\n`;
  }
  text += `${border}\n`;
  text += `MEDICINE          QTY    RATE   AMT\n`;

  const rate = sale.pricePerUnit ?? 0;
  const qty = sale.soldQuantity ?? 0;
  const unitLabel = (sale.soldUnitType ?? 'loose').toUpperCase();
  const amt = totalAmount(sale);

  text += `${medicineName(sale)}\n`;
  text += `  ${qty} ${unitLabel}             ${formatRupees(rate)}   ${formatRupees(amt)}\n`;

  text += `${border}\n`;
  if (sale.isReturned) {
    text += `*** RETURNED & REFUNDED ***\n`;
    text += `${border}\n`;
  }
  text += `TOTAL:                       ${formatRupees(amt)}\n`;
  text += `Batch: ${sale.batchNo || 'N/A'}\n`;
  if (sale.distributorName) {
    text += `Distributor: ${sale.distributorName}\n`;
  }
  text += `${border}\n`;
  text += `Thank you for your purchase!\n`;

  return text;
}

function buildGroupReceiptText(sales: Sale[]): string {
  const border = '━━━━━━━━━━━━━━━━━━━━━━━━━━━━';
  const first = sales[0];
  const dateFormatted = first?.saleDateStr || 'N/A';
  const timeFormatted = formatSaleTime(first?.saleTimeStr);
  const customerName = first?.customerName || '';
  const netTotal = sales
    .filter(s => !s.isReturned)
    .reduce((sum, s) => sum + totalAmount(s), 0);

  let text = `${border}\n`;
  text += `       VELANGINI MEDICALS      \n`;
  text += `     📞 9912088490             \n`;
  text += `${border}\n`;
  text += `Date: ${dateFormatted}  Sale Time: ${timeFormatted}\n`;
  if (customerName) {
    text += `To: ${customerName}\n`;
  }
  text += `${border}\n`;
  text += `MEDICINE             QTY    AMT\n`;

  for (const sale of sales) {
    const qty = sale.soldQuantity ?? 0;
    const unitLabel = (sale.soldUnitType ?? 'loose').toUpperCase();
    const amt = totalAmount(sale);
    const returnedMark = sale.isReturned ? ' [RET]' : '';
    text += `${medicineName(sale)}${returnedMark}\n`;
    text += `  ${qty} ${unitLabel}                  ${formatRupees(amt)}\n`;
  }

  text += `${border}\n`;
  text += `TOTAL:                       ${formatRupees(netTotal)}\n`;
  text += `${border}\n`;
  text += `Thank you for your purchase!\n`;

  return text;
}

export function SellHistoryScreen({
  onOpenMedicine,
}: SellHistoryScreenProps): React.JSX.Element {
  const [sales, setSales] = useState<Sale[]>([]);
  const [cursor, setCursor] = useState<SalesHistoryPage['cursor']>(null);
  const [hasMore, setHasMore] = useState(true);

  const [activeTab, setActiveTab] = useState<'history' | 'dues'>('history');
  const [startDate, setStartDate] = useState(getDateStr(6));
  const [endDate, setEndDate] = useState(getDateStr(0));
  const [activePeriod, setActivePeriod] = useState<number | 'all' | 'custom'>(6);

  const [medicineQuery, setMedicineQuery] = useState('');
  const [distributorQuery, setDistributorQuery] = useState('');
  const [unitType, setUnitType] = useState<'' | SellUnitType>('');
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [_error, setError] = useState<string | null>(null);

  // Single-sale detail modal
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [isRefunding, setIsRefunding] = useState(false);

  // Grouped bill modal
  const [selectedGroup, setSelectedGroup] = useState<Sale[] | null>(null);

  // Dues payment modal
  const [duesPaymentCustomer, setDuesPaymentCustomer] = useState<{
    id?: string;
    customerName: string;
    totalDue: number;
    phone?: string;
  } | null>(null);
  const [payAmountText, setPayAmountText] = useState('');
  const [isPayingDues, setIsPayingDues] = useState(false);

  // New optimized dues states
  const [khathaCustomers, setKhathaCustomers] = useState<Customer[]>([]);
  const [legacyGroups, setLegacyGroups] = useState<LegacyKhathaGroup[]>([]);
  const [loadingDues, setLoadingDues] = useState(false);
  const [expandedCustomers, setExpandedCustomers] = useState<Record<string, {loading: boolean; sales: any[] | null}>>({});
  const [expandedLegacy, setExpandedLegacy] = useState<Record<string, {loading: boolean; sales: any[] | null}>>({});
  const [duesSearchQuery, setDuesSearchQuery] = useState('');

  const handleRefund = () => {
    if (!selectedSale) {return;}
    Alert.alert(
      'Return Item?',
      'Are you sure you want to refund this item? This will add stock back to the inventory.',
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Refund',
          style: 'destructive',
          onPress: async () => {
            setIsRefunding(true);
            try {
              await salesService.refundSale(selectedSale.id);
              showSuccessToast('Refund completed');
              setSelectedSale(null);
              loadFirstPage();
            } catch (err) {
              const msg = err instanceof Error ? err.message : 'Refund failed';
              Alert.alert('Refund Failed', msg);
            } finally {
              setIsRefunding(false);
            }
          },
        },
      ],
    );
  };

  const loadFirstPage = useCallback(async (refreshing = false) => {
    if (!refreshing) {setIsLoading(true);}
    try {
      const page = await salesService.getSalesHistory({
        startDate,
        endDate,
        medicineName: medicineQuery,
        distributorName: distributorQuery,
        soldUnitType: unitType,
      }, null);
      setSales(page.sales);
      setCursor(page.cursor);
      setHasMore(page.hasMore);
      setError(null);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Could not load sell history.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [distributorQuery, endDate, medicineQuery, startDate, unitType]);

  const loadNextPage = useCallback(async () => {
    if (!hasMore || !cursor || isLoadingMore || isLoading) {return;}
    setIsLoadingMore(true);
    try {
      const page = await salesService.getSalesHistory({
        startDate,
        endDate,
        medicineName: medicineQuery,
        distributorName: distributorQuery,
        soldUnitType: unitType,
      }, cursor);
      setSales(current => {
        const ids = new Set(current.map(s => s.id));
        return [...current, ...page.sales.filter(s => !ids.has(s.id))];
      });
      setCursor(page.cursor);
      setHasMore(page.hasMore);
    } catch {
      // Silently fail load more
    } finally {
      setIsLoadingMore(false);
    }
  }, [cursor, distributorQuery, endDate, hasMore, isLoading, isLoadingMore, medicineQuery, startDate, unitType]);

  useEffect(() => {
    loadFirstPage().catch(() => undefined);
  }, [loadFirstPage]);

  const handlePeriodChange = (daysAgo: number | 'all') => {
    setActivePeriod(daysAgo);
    if (daysAgo === 'all') {
      setStartDate('');
      setEndDate(getDateStr(0));
    } else {
      setStartDate(getDateStr(daysAgo));
      setEndDate(getDateStr(0));
    }
  };

  // S5: Net Revenue excludes returned sales AND unpaid dues
  const summary = useMemo(() => {
    const netSales = sales.filter(s => !s.isReturned);
    return {
      amount: netSales
        .filter(s => s.paymentStatus !== 'pending')
        .reduce((sum, sale) => sum + totalAmount(sale), 0),
      dues: netSales
        .filter(s => s.paymentStatus === 'pending')
        .reduce((sum, sale) => sum + (sale.dueAmount ?? totalAmount(sale)), 0),
      transactions: sales.length,
      units: netSales.reduce((sum, sale) => sum + baseUnits(sale), 0),
    };
  }, [sales]);

  // Grouped customer dues (for Pending Dues tab)
  const filteredCustomers = useMemo(() => {
    const clean = duesSearchQuery.trim().toLowerCase();
    return clean
      ? khathaCustomers.filter(
          c => c.name.toLowerCase().includes(clean) || (c.phone && c.phone.includes(clean)),
        )
      : khathaCustomers;
  }, [khathaCustomers, duesSearchQuery]);

  const filteredLegacy = useMemo(() => {
    const clean = duesSearchQuery.trim().toLowerCase();
    return clean
      ? legacyGroups.filter(g => g.customerName.toLowerCase().includes(clean))
      : legacyGroups;
  }, [legacyGroups, duesSearchQuery]);

  const totalDuesAmount = useMemo(() => {
    const custDues = khathaCustomers.reduce((sum, c) => sum + c.currentBalance, 0);
    const legacyDues = legacyGroups.reduce((sum, g) => sum + g.totalDue, 0);
    return custDues + legacyDues;
  }, [khathaCustomers, legacyGroups]);

  const totalDuesCount = useMemo(() => {
    return khathaCustomers.length + legacyGroups.length;
  }, [khathaCustomers, legacyGroups]);

  // Group by date then transactionId (for History tab)
  const groupedHistory = useMemo(() => {
    const dateMap = new Map<string, Sale[]>();
    for (const sale of sales) {
      const date = saleDateStr(sale) || 'Unknown date';
      dateMap.set(date, [...(dateMap.get(date) ?? []), sale]);
    }

    const result: Array<{date: string; entries: SaleEntry[]}> = [];

    for (const [date, dateSales] of dateMap.entries()) {
      dateSales.sort((a, b) => {
        const timeA = a.saleTimeStr || '00:00:00';
        const timeB = b.saleTimeStr || '00:00:00';
        return timeB.localeCompare(timeA);
      });

      const txnMap = new Map<string, Sale[]>();
      const noTxnSales: Sale[] = [];

      for (const sale of dateSales) {
        const txnId = sale.transactionId;
        if (txnId) {
          txnMap.set(txnId, [...(txnMap.get(txnId) ?? []), sale]);
        } else {
          noTxnSales.push(sale);
        }
      }

      type EntrySeed =
        | {kind: 'single'; sale: Sale; time: string}
        | {kind: 'group'; txnId: string; sales: Sale[]; time: string};

      const seeds: EntrySeed[] = [];

      for (const sale of noTxnSales) {
        seeds.push({kind: 'single', sale, time: sale.saleTimeStr || '00:00:00'});
      }
      for (const [txnId, txnSales] of txnMap.entries()) {
        const firstTime = txnSales[0]?.saleTimeStr || '00:00:00';
        if (txnSales.length === 1) {
          seeds.push({kind: 'single', sale: txnSales[0], time: firstTime});
        } else {
          seeds.push({kind: 'group', txnId, sales: txnSales, time: firstTime});
        }
      }

      seeds.sort((a, b) => b.time.localeCompare(a.time));

      const entries: SaleEntry[] = seeds.map(seed => {
        if (seed.kind === 'single') {
          return {kind: 'single', sale: seed.sale};
        }
        return {kind: 'group', transactionId: seed.txnId, sales: seed.sales};
      });

      result.push({date, entries});
    }

    result.sort((a, b) => b.date.localeCompare(a.date));
    return result;
  }, [sales]);

  const selectedSaleBillText = useMemo(() => {
    if (!selectedSale) {return '';}
    return buildSingleReceiptText(selectedSale);
  }, [selectedSale]);

  const selectedGroupBillText = useMemo(() => {
    if (!selectedGroup) {return '';}
    return buildGroupReceiptText(selectedGroup);
  }, [selectedGroup]);

  const handleShareIndividual = async () => {
    if (!selectedSaleBillText) {return;}
    await billService.shareViaWhatsApp(selectedSaleBillText);
  };

  const handleDownloadIndividual = async () => {
    if (!selectedSaleBillText) {return;}
    try {
      const path = await billService.downloadBill(
        selectedSaleBillText,
        selectedSale?.customerName || 'Sale',
      );
      showSuccessToast('Saved successfully');
      Alert.alert('Downloaded', `Saved to:\n${path}`);
    } catch {
      showErrorToast('Could not save bill');
    }
  };

  const handleShareGroup = async () => {
    if (!selectedGroupBillText) {return;}
    await billService.shareViaWhatsApp(selectedGroupBillText);
  };

  const handleDownloadGroup = async () => {
    if (!selectedGroupBillText) {return;}
    try {
      const customerName = selectedGroup?.[0]?.customerName || 'Bill';
      const path = await billService.downloadBill(selectedGroupBillText, customerName);
      showSuccessToast('Saved successfully');
      Alert.alert('Downloaded', `Saved to:\n${path}`);
    } catch {
      showErrorToast('Could not save bill');
    }
  };

  // Receive Dues Payment
  const openReceiveDuesModal = (customer: {
    id?: string;
    customerName: string;
    totalDue: number;
    phone?: string;
  }) => {
    setDuesPaymentCustomer(customer);
    setPayAmountText(String(customer.totalDue));
  };

  const loadDuesData = useCallback(async () => {
    setLoadingDues(true);
    try {
      const [list, legacy] = await Promise.all([
        customerService.getCustomers(),
        customerService.getLegacyKhathaGroups(),
      ]);
      setKhathaCustomers(list.filter(c => c.currentBalance > 0));
      setLegacyGroups(legacy);
    } catch (error) {
      Alert.alert('Could not load dues', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setLoadingDues(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'dues') {
      loadDuesData().catch(() => undefined);
    }
  }, [activeTab, loadDuesData]);

  const toggleCustomerExpansion = async (customer: Customer) => {
    const current = expandedCustomers[customer.id];
    if (current && current.sales !== null) {
      setExpandedCustomers(prev => ({
        ...prev,
        [customer.id]: {...prev[customer.id], sales: null}
      }));
      return;
    }

    setExpandedCustomers(prev => ({
      ...prev,
      [customer.id]: {loading: true, sales: null}
    }));

    try {
      const headers = await queryDocuments<Omit<Sale, 'id'>>('sales', {
        filters: [
          {field: 'customerId', op: 'EQUAL', value: customer.id},
          {field: 'paymentStatus', op: 'EQUAL', value: 'pending'},
        ],
        limit: 100,
      });

      const parsedHeaders = headers.map(doc => withId<Sale>(doc));
      const saleIds = parsedHeaders.map(h => h.id);
      
      let parsedLines: any[] = [];
      if (saleIds.length > 0) {
        const chunks = [];
        for (let i = 0; i < saleIds.length; i += 30) {
          chunks.push(saleIds.slice(i, i + 30));
        }
        const results = await Promise.all(
          chunks.map(chunk =>
            queryDocuments<Record<string, any>>('saleLines', {
              filters: [{field: 'saleId', op: 'IN', value: chunk}],
              limit: 300,
            })
          )
        );
        const lineDocs = results.flat();

        parsedLines = lineDocs.map(lineDoc => {
          const line = lineDoc.data;
          const header = parsedHeaders.find(h => h.id === line.saleId);
          return {
            id: lineDoc.id,
            medicineName: line.medicineName,
            soldQuantity: line.soldQuantity,
            soldUnitType: line.soldUnitType,
            dueAmount: (line.duePaise ?? 0) / 100,
            saleDateStr: header?.saleDateStr ?? '',
          };
        });
      }

      setExpandedCustomers(prev => ({
        ...prev,
        [customer.id]: {loading: false, sales: parsedLines}
      }));
    } catch (err) {
      setExpandedCustomers(prev => ({
        ...prev,
        [customer.id]: {loading: false, sales: []}
      }));
      Alert.alert('Could not load details', err instanceof Error ? err.message : 'Try again.');
    }
  };

  const toggleLegacyExpansion = async (group: LegacyKhathaGroup) => {
    const key = group.customerName.toLowerCase();
    const current = expandedLegacy[key];
    if (current && current.sales !== null) {
      setExpandedLegacy(prev => ({
        ...prev,
        [key]: {...prev[key], sales: null}
      }));
      return;
    }

    setExpandedLegacy(prev => ({
      ...prev,
      [key]: {loading: true, sales: null}
    }));

    try {
      if (group.saleIds.length > 0) {
        const chunks = [];
        for (let i = 0; i < group.saleIds.length; i += 30) {
          chunks.push(group.saleIds.slice(i, i + 30));
        }
        const results = await Promise.all(
          chunks.map(chunk =>
            queryDocuments<Record<string, any>>('saleLines', {
              filters: [{field: 'saleId', op: 'IN', value: chunk}],
              limit: 300,
            })
          )
        );
        const lineDocs = results.flat();
        
        const headerDocs = await Promise.all(
          group.saleIds.map(id => getDocument<Omit<Sale, 'id'>>('sales', id))
        );
        const headers = headerDocs.filter(Boolean).map(doc => withId<Sale>(doc!));

        const parsedLines = lineDocs.map(lineDoc => {
          const line = lineDoc.data;
          const header = headers.find(h => h.id === line.saleId);
          return {
            id: lineDoc.id,
            medicineName: line.medicineName,
            soldQuantity: line.soldQuantity,
            soldUnitType: line.soldUnitType,
            dueAmount: (line.duePaise ?? 0) / 100,
            saleDateStr: header?.saleDateStr ?? '',
          };
        });

        setExpandedLegacy(prev => ({
          ...prev,
          [key]: {loading: false, sales: parsedLines}
        }));
      } else {
        setExpandedLegacy(prev => ({
          ...prev,
          [key]: {loading: false, sales: []}
        }));
      }
    } catch (err) {
      setExpandedLegacy(prev => ({
        ...prev,
        [key]: {loading: false, sales: []}
      }));
      Alert.alert('Could not load details', err instanceof Error ? err.message : 'Try again.');
    }
  };

  const handleDuesPaymentSubmit = async () => {
    if (!duesPaymentCustomer) {return;}
    const amount = parseFloat(payAmountText);
    if (isNaN(amount) || amount <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid amount greater than zero.');
      return;
    }
    if (amount > duesPaymentCustomer.totalDue) {
      Alert.alert('Excess Amount', `Customer only owes ${formatRupees(duesPaymentCustomer.totalDue)}.`);
      return;
    }

    setIsPayingDues(true);
    try {
      if (duesPaymentCustomer.id) {
        await customerService.receivePayment({
          customerId: duesPaymentCustomer.id,
          amount,
          paymentMethod: 'cash',
          collectorName: 'Owner',
        });
      } else {
        await salesService.payCustomerDues(duesPaymentCustomer.customerName, amount);
      }
      showSuccessToast(`Recorded payment of ${formatRupees(amount)}`);
      setDuesPaymentCustomer(null);
      loadDuesData().catch(() => undefined);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Dues payment failed';
      Alert.alert('Payment Failed', msg);
    } finally {
      setIsPayingDues(false);
    }
  };

  function formatDateLabel(date: string): string {
    if (date === getTodayStr()) {return 'Today';}
    try {
      const [year, month, day] = date.split('-');
      const d = new Date(Number(year), Number(month) - 1, Number(day));
      return d.toLocaleDateString('en-IN', {day: 'numeric', month: 'short', year: 'numeric'});
    } catch {
      return date;
    }
  }

  // Flatten grouped history into FlatList items
  const flattenedHistoryItems = useMemo(() => {
    const list: Array<{type: 'header'; date: string} | {type: 'entry'; entry: SaleEntry}> = [];
    for (const group of groupedHistory) {
      list.push({type: 'header', date: group.date});
      for (const entry of group.entries) {
        list.push({type: 'entry', entry});
      }
    }
    return list;
  }, [groupedHistory]);

  const renderHistoryItem = ({item}: {item: any}) => {
    if (item.type === 'header') {
      return (
        <View style={styles.dayHeaderRow}>
          <View style={styles.dayHeaderPill}>
            <Text style={styles.dayHeaderIcon}>📅</Text>
            <Text style={styles.dayHeaderText}>{formatDateLabel(item.date)}</Text>
          </View>
          <View style={styles.dayHeaderLine} />
        </View>
      );
    }

    const entry: SaleEntry = item.entry;
    if (entry.kind === 'single') {
      const sale = entry.sale;
      return (
        <Pressable
          onPress={() => setSelectedSale(sale)}
          style={[
            styles.saleCard,
            sale.isReturned && styles.saleCardReturned,
            sale.paymentStatus === 'pending' && styles.saleCardUnpaid,
          ]}>
          <View style={styles.saleHeader}>
            <Text style={styles.saleName}>
              {medicineName(sale)}
              {sale.isReturned && <Text style={styles.returnedBadgeText}> [Returned]</Text>}
              {sale.paymentStatus === 'pending' && <Text style={styles.unpaidBadgeText}> [Pay Later]</Text>}
            </Text>
            <Text
              style={[
                styles.saleAmount,
                sale.isReturned && styles.saleAmountReturned,
                sale.paymentStatus === 'pending' && styles.saleAmountUnpaid,
              ]}>
              {formatRupees(totalAmount(sale))}
            </Text>
          </View>
          <View style={styles.saleDetails}>
            <Text style={styles.saleMeta}>
              Qty: {sale.soldQuantity ?? 0} {sale.soldUnitType ?? 'loose'} • ({baseUnits(sale)} loose units)
            </Text>
            {sale.customerName ? (
              <View style={styles.customerChip}>
                <Text style={styles.customerChipText}>👤  {sale.customerName}</Text>
              </View>
            ) : null}
            <Text style={styles.saleMeta}>
              Batch: {sale.batchNo || 'N/A'} • Sale Time: {formatSaleTime(sale.saleTimeStr) || 'N/A'}
            </Text>
          </View>
        </Pressable>
      );
    }

    // Grouped bill card
    const {sales: groupSales} = entry;
    const firstSale = groupSales[0];
    const netGroupTotal = groupSales
      .filter(s => !s.isReturned)
      .reduce((sum, s) => sum + totalAmount(s), 0);
    const hasReturn = groupSales.some(s => s.isReturned);
    const isUnpaid = groupSales.some(s => s.paymentStatus === 'pending');

    return (
      <Pressable
        onPress={() => setSelectedGroup(groupSales)}
        style={[
          styles.billGroupCard,
          hasReturn && styles.saleCardReturned,
          isUnpaid && styles.saleCardUnpaid,
        ]}>
        <View style={styles.billGroupHeader}>
          <View style={styles.billGroupLeft}>
            <View style={[styles.billBadge, isUnpaid && styles.billBadgeUnpaid]}>
              <Text style={styles.billBadgeText}>🧾 {isUnpaid ? 'Credit Bill' : 'Bill'}</Text>
            </View>
            {firstSale?.customerName ? (
              <View style={styles.customerChip}>
                <Text style={styles.customerChipText}>👤  {firstSale.customerName}</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.billGroupTotal}>{formatRupees(netGroupTotal)}</Text>
        </View>
        <Text style={styles.billGroupMeta}>
          {formatSaleTime(firstSale?.saleTimeStr)} • {groupSales.length} items
        </Text>

        <View style={styles.billDivider} />

        {groupSales.map(sale => (
          <View key={sale.id} style={styles.billItem}>
            <View style={styles.billItemLeft}>
              <Text
                style={[
                  styles.billItemName,
                  sale.isReturned && styles.billItemNameReturned,
                  sale.paymentStatus === 'pending' && styles.billItemNameUnpaid,
                ]}>
                {medicineName(sale)}
                {sale.isReturned && <Text style={styles.returnedBadgeText}> [Ret]</Text>}
                {sale.paymentStatus === 'pending' && <Text style={styles.unpaidBadgeText}> [Unpaid]</Text>}
              </Text>
              <Text style={styles.billItemMeta}>
                {sale.soldQuantity ?? 0} {sale.soldUnitType ?? 'loose'}
              </Text>
            </View>
            <Text
              style={[
                styles.billItemAmount,
                sale.isReturned && styles.saleAmountReturned,
                sale.paymentStatus === 'pending' && styles.saleAmountUnpaid,
              ]}>
              {formatRupees(totalAmount(sale))}
            </Text>
          </View>
        ))}
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.safeArea}>
        <View style={styles.header}>
          <Text style={styles.title}>Sales & Khatha</Text>
          <Text style={styles.subtitle}>Bills, payments and customer dues</Text>
        </View>

        {/* Navigation Tabs Switcher */}
        <View style={styles.tabBar}>
          <Pressable
            onPress={() => setActiveTab('history')}
            style={[styles.tabButton, activeTab === 'history' && styles.tabButtonActive]}>
            <Text style={[styles.tabButtonText, activeTab === 'history' && styles.tabButtonTextActive]}>
              All Bills
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setActiveTab('dues')}
            style={[styles.tabButton, activeTab === 'dues' && styles.tabButtonActive]}>
            <Text style={[styles.tabButtonText, activeTab === 'dues' && styles.tabButtonTextActive]}>
              Khatha Book
            </Text>
          </Pressable>
        </View>

        {activeTab === 'history' ? (
          /* ALL HISTORY TAB VIEW (PAGINATED FLATLIST) */
          <FlatList
            ListHeaderComponent={
              <View style={styles.filterCard}>
                <Text style={styles.sectionTitle}>Quick Date Filters</Text>
                <View style={styles.periodRow}>
                  {PERIOD_FILTERS.map(filter => (
                    <Pressable
                      key={filter.label}
                      onPress={() => handlePeriodChange(filter.daysAgo)}
                      style={[
                        styles.periodChip,
                        activePeriod === filter.daysAgo && styles.periodChipActive,
                      ]}>
                      <Text
                        style={[
                          styles.periodChipText,
                          activePeriod === filter.daysAgo && styles.periodChipTextActive,
                        ]}>
                        {filter.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <View style={styles.row}>
                  <View style={styles.column}>
                    <Text style={styles.label}>From Date</Text>
                    <TextInput
                      onChangeText={value => {
                        setActivePeriod('custom');
                        setStartDate(normalizeDateInput(value));
                      }}
                      placeholder="YYYY-MM-DD"
                      placeholderTextColor="#7B8794"
                      style={styles.input}
                      value={startDate}
                    />
                  </View>
                  <View style={styles.column}>
                    <Text style={styles.label}>To Date</Text>
                    <TextInput
                      onChangeText={value => {
                        setActivePeriod('custom');
                        setEndDate(normalizeDateInput(value));
                      }}
                      placeholder="YYYY-MM-DD"
                      placeholderTextColor="#7B8794"
                      style={styles.input}
                      value={endDate}
                    />
                  </View>
                </View>

                <Text style={styles.label}>Search Medicine / Batch</Text>
                <TextInput
                  onChangeText={setMedicineQuery}
                  placeholder="Medicine, batch, customer or bill"
                  placeholderTextColor="#7B8794"
                  style={styles.input}
                  value={medicineQuery}
                />

                <Text style={styles.label}>Search Distributor</Text>
                <TextInput
                  onChangeText={setDistributorQuery}
                  placeholder="Distributor name"
                  placeholderTextColor="#7B8794"
                  style={styles.input}
                  value={distributorQuery}
                />

                <Text style={styles.label}>Unit Type</Text>
                <View style={styles.unitRow}>
                  {UNIT_FILTERS.map(filter => (
                    <Pressable
                      key={filter.label}
                      onPress={() => setUnitType(filter.value)}
                      style={[
                        styles.unitChip,
                        unitType === filter.value && styles.unitChipActive,
                      ]}>
                      <Text
                        style={[
                          styles.unitChipText,
                          unitType === filter.value && styles.unitChipTextActive,
                        ]}>
                        {filter.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                {/* Net revenue cards */}
                <View style={styles.summaryRow}>
                  <View style={styles.summaryCard}>
                    <Text style={styles.summaryLabel}>Net Cash</Text>
                    <Text style={styles.summaryValue}>{formatRupees(summary.amount)}</Text>
                  </View>
                  <View style={[styles.summaryCard, styles.khathaSummaryCard]}>
                  <Text style={[styles.summaryLabel, styles.khathaSummaryText]}>Khatha Due</Text>
                    <Text style={[styles.summaryValue, styles.khathaSummaryText]}>{formatRupees(summary.dues)}</Text>
                  </View>
                  <View style={styles.summaryCard}>
                    <Text style={styles.summaryLabel}>Total Sales</Text>
                    <Text style={styles.summaryValue}>{summary.transactions}</Text>
                  </View>
                </View>
              </View>
            }
            data={flattenedHistoryItems}
            keyExtractor={(item, index) => item.type === 'header' ? `h-${item.date}` : `e-${index}-${item.entry.kind === 'single' ? item.entry.sale.id : item.entry.transactionId}`}
            renderItem={renderHistoryItem}
            contentContainerStyle={styles.listContentFlatList}
            onEndReached={loadNextPage}
            onEndReachedThreshold={0.4}
            initialNumToRender={15}
            maxToRenderPerBatch={15}
            windowSize={11}
            removeClippedSubviews={Platform.OS === 'android'}
            ListFooterComponent={
              isLoadingMore ? (
                <ActivityIndicator color="#1B5E20" size="small" style={styles.footerSpinner} />
              ) : null
            }
            ListEmptyComponent={
              isLoading ? (
                <View style={styles.center}>
                  <ActivityIndicator color="#1B5E20" size="large" />
                </View>
              ) : (
                <View style={styles.center}>
                  <Text style={styles.emptyTitle}>No records found</Text>
                  <Text style={styles.emptyText}>Try changing the filters.</Text>
                </View>
              )
            }
          />
        ) : (
          /* PENDING DUES LEDGER VIEW */
          <ScrollView contentContainerStyle={styles.ledgerContainer} keyboardShouldPersistTaps="handled">
            {/* Balance Overview Card */}
            <View style={styles.balanceOverviewCard}>
              <Text style={styles.overviewLabel}>Total Khatha Due</Text>
              <Text style={styles.overviewValue}>{formatRupees(totalDuesAmount)}</Text>
              <Text style={styles.overviewDesc}>Pending amount from {totalDuesCount} customers</Text>
            </View>

            {/* Dues Search Input */}
            <TextInput
              onChangeText={setDuesSearchQuery}
              placeholder="Search customer name or mobile"
              placeholderTextColor="#7B8794"
              style={styles.duesSearchInput}
              value={duesSearchQuery}
            />

            {loadingDues ? (
              <ActivityIndicator color="#1B5E20" size="large" style={{marginTop: 30}} />
            ) : filteredCustomers.length === 0 && filteredLegacy.length === 0 ? (
              <View style={styles.center}>
                <Text style={styles.emptyTitle}>No matching dues</Text>
                <Text style={styles.emptyText}>All dues are fully paid! 🎉</Text>
              </View>
            ) : (
              <View>
                {/* Registered Customers Section */}
                {filteredCustomers.length > 0 && (
                  <View>
                    <Text style={styles.duesSectionHeader}>Registered Customers</Text>
                    {filteredCustomers.map(customer => {
                      const expanded = expandedCustomers[customer.id];
                      const isExpanded = !!(expanded && expanded.sales !== null);
                      return (
                        <View key={customer.id} style={styles.ledgerCard}>
                          <Pressable
                            onPress={() => toggleCustomerExpansion(customer)}
                            style={styles.ledgerCardHeader}>
                            <View style={styles.flexOne}>
                              <Text style={styles.ledgerCardName}>👤 {customer.name}</Text>
                              <Text style={styles.ledgerCardSub}>{customer.phone || 'No phone'}</Text>
                            </View>
                            <View style={{alignItems: 'flex-end'}}>
                              <Text style={styles.ledgerCardTotal}>{formatRupees(customer.currentBalance)}</Text>
                              <Text style={styles.expandText}>
                                {isExpanded ? 'Hide Items ▲' : 'View Items ▼'}
                              </Text>
                            </View>
                          </Pressable>

                          {isExpanded && (
                            <View style={styles.expandedContent}>
                              <View style={styles.billDivider} />
                              {expanded.loading ? (
                                <ActivityIndicator size="small" color="#1B5E20" style={{marginVertical: 10}} />
                              ) : expanded.sales && expanded.sales.length > 0 ? (
                                <View style={styles.ledgerItemsList}>
                                  {expanded.sales.map(sale => (
                                    <View key={sale.id} style={styles.ledgerItemRow}>
                                      <View style={styles.flexOne}>
                                        <Text style={styles.ledgerItemName}>
                                          {sale.medicineName} ({sale.soldQuantity} {sale.soldUnitType})
                                        </Text>
                                        <Text style={styles.ledgerItemDate}>Bought: {formatDateLabel(sale.saleDateStr)}</Text>
                                      </View>
                                      <Text style={styles.ledgerItemCost}>
                                        {formatRupees(sale.dueAmount)}
                                      </Text>
                                    </View>
                                  ))}
                                </View>
                              ) : (
                                <Text style={styles.emptyDuesText}>No pending items found.</Text>
                              )}
                            </View>
                          )}

                          <Pressable
                            onPress={() =>
                              openReceiveDuesModal({
                                id: customer.id,
                                customerName: customer.name,
                                totalDue: customer.currentBalance,
                                phone: customer.phone,
                              })
                            }
                            style={styles.receiveDuesBtn}>
                            <Text style={styles.receiveDuesBtnText}>Take Payment</Text>
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                )}

                {/* Legacy/Unlinked Dues Section */}
                {filteredLegacy.length > 0 && (
                  <View style={{marginTop: 15}}>
                    <Text style={styles.duesSectionHeader}>Old Unlinked Bills</Text>
                    {filteredLegacy.map(group => {
                      const key = group.customerName.toLowerCase();
                      const expanded = expandedLegacy[key];
                      const isExpanded = !!(expanded && expanded.sales !== null);
                      return (
                        <View key={key} style={styles.ledgerCard}>
                          <Pressable
                            onPress={() => toggleLegacyExpansion(group)}
                            style={styles.ledgerCardHeader}>
                            <View style={styles.flexOne}>
                              <Text style={styles.ledgerCardName}>👤 {group.customerName}</Text>
                              <Text style={styles.ledgerCardSub}>Legacy Dues ({group.saleIds.length} bills)</Text>
                            </View>
                            <View style={{alignItems: 'flex-end'}}>
                              <Text style={styles.ledgerCardTotal}>{formatRupees(group.totalDue)}</Text>
                              <Text style={styles.expandText}>
                                {isExpanded ? 'Hide Items ▲' : 'View Items ▼'}
                              </Text>
                            </View>
                          </Pressable>

                          {isExpanded && (
                            <View style={styles.expandedContent}>
                              <View style={styles.billDivider} />
                              {expanded.loading ? (
                                <ActivityIndicator size="small" color="#1B5E20" style={{marginVertical: 10}} />
                              ) : expanded.sales && expanded.sales.length > 0 ? (
                                <View style={styles.ledgerItemsList}>
                                  {expanded.sales.map(sale => (
                                    <View key={sale.id} style={styles.ledgerItemRow}>
                                      <View style={styles.flexOne}>
                                        <Text style={styles.ledgerItemName}>
                                          {sale.medicineName} ({sale.soldQuantity} {sale.soldUnitType})
                                        </Text>
                                        <Text style={styles.ledgerItemDate}>Bought: {formatDateLabel(sale.saleDateStr)}</Text>
                                      </View>
                                      <Text style={styles.ledgerItemCost}>
                                        {formatRupees(sale.dueAmount)}
                                      </Text>
                                    </View>
                                  ))}
                                </View>
                              ) : (
                                <Text style={styles.emptyDuesText}>No pending items found.</Text>
                              )}
                            </View>
                          )}

                          <Pressable
                            onPress={() =>
                              openReceiveDuesModal({
                                customerName: group.customerName,
                                totalDue: group.totalDue,
                              })
                            }
                            style={styles.receiveDuesBtn}>
                            <Text style={styles.receiveDuesBtnText}>Take Payment</Text>
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            )}
          </ScrollView>
        )}

        {/* Single-sale Detail Modal */}
        <Modal
          visible={selectedSale !== null}
          transparent={true}
          animationType="slide"
          onRequestClose={() => setSelectedSale(null)}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>📄 Sale Receipt Detail</Text>
              <ScrollView style={styles.receiptPreview}>
                <Text style={styles.receiptText}>{selectedSaleBillText}</Text>
              </ScrollView>
              <View style={styles.modalActions}>
                <Pressable onPress={handleShareIndividual} style={[styles.modalBtn, styles.modalShareBtn]}>
                  <Text style={styles.modalShareText}>Share via WhatsApp</Text>
                </Pressable>
                <Pressable onPress={handleDownloadIndividual} style={[styles.modalBtn, styles.modalDownloadBtn]}>
                  <Text style={styles.modalDownloadText}>Download Bill</Text>
                </Pressable>
                {selectedSale?.isReturned ? (
                  <View style={[styles.modalBtn, styles.modalReturnedBtn]}>
                    <Text style={styles.modalReturnedText}>Returned &amp; Refunded</Text>
                  </View>
                ) : (
                  <Pressable
                    disabled={isRefunding}
                    onPress={handleRefund}
                    style={[styles.modalBtn, styles.modalRefundBtn]}>
                    {isRefunding ? (
                      <ActivityIndicator color="#C62828" />
                    ) : (
                      <Text style={styles.modalRefundText}>Refund / Return Item</Text>
                    )}
                  </Pressable>
                )}
                <Pressable
                  onPress={() => {
                    const id = medicineId(selectedSale!);
                    if (id) {
                      onOpenMedicine(id);
                      setSelectedSale(null);
                    }
                  }}
                  style={[styles.modalBtn, styles.modalViewMedicineBtn]}>
                  <Text style={styles.modalViewMedicineText}>View Medicine details</Text>
                </Pressable>
                <Pressable onPress={() => setSelectedSale(null)} style={[styles.modalBtn, styles.modalCloseBtn]}>
                  <Text style={styles.modalCloseText}>Close</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>

        {/* Grouped Bill Modal */}
        <Modal
          visible={selectedGroup !== null}
          transparent={true}
          animationType="slide"
          onRequestClose={() => setSelectedGroup(null)}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>🧾 Bill Summary</Text>
              <ScrollView style={styles.receiptPreview}>
                <Text style={styles.receiptText}>{selectedGroupBillText}</Text>
              </ScrollView>
              <View style={styles.modalActions}>
                <Pressable onPress={handleShareGroup} style={[styles.modalBtn, styles.modalShareBtn]}>
                  <Text style={styles.modalShareText}>Share via WhatsApp</Text>
                </Pressable>
                <Pressable onPress={handleDownloadGroup} style={[styles.modalBtn, styles.modalDownloadBtn]}>
                  <Text style={styles.modalDownloadText}>Download Bill</Text>
                </Pressable>
                <Pressable onPress={() => setSelectedGroup(null)} style={[styles.modalBtn, styles.modalCloseBtn]}>
                  <Text style={styles.modalCloseText}>Close</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>

        {/* Receive Dues Modal (With Custom Input Amount) */}
        <Modal
          visible={duesPaymentCustomer !== null}
          transparent={true}
          animationType="slide"
          onRequestClose={() => setDuesPaymentCustomer(null)}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>💵 Receive Dues Payment</Text>
              
              <View style={styles.modalBody}>
                <Text style={styles.ledgerModalLabel}>Customer Name</Text>
                <Text style={styles.ledgerModalName}>👤 {duesPaymentCustomer?.customerName}</Text>

                <Text style={[styles.ledgerModalLabel, styles.modalLabelMediumGap]}>Current Balance</Text>
                <Text style={styles.ledgerModalValue}>{formatRupees(duesPaymentCustomer?.totalDue ?? 0)}</Text>

                <Text style={[styles.ledgerModalLabel, styles.modalLabelLargeGap]}>Amount Paid Now (₹)</Text>
                <TextInput
                  keyboardType="decimal-pad"
                  style={styles.payInput}
                  value={payAmountText}
                  onChangeText={setPayAmountText}
                  placeholder="Enter amount received"
                />
              </View>

              <View style={styles.modalActions}>
                <Pressable
                  disabled={isPayingDues}
                  onPress={handleDuesPaymentSubmit}
                  style={[styles.modalBtn, styles.modalShareBtn]}>
                  {isPayingDues ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalShareText}>Confirm Payment</Text>
                  )}
                </Pressable>
                <Pressable
                  onPress={() => setDuesPaymentCustomer(null)}
                  style={[styles.modalBtn, styles.modalCloseBtn]}>
                  <Text style={styles.modalCloseText}>Cancel</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>

      </KeyboardAvoidingView>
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
    padding: 16,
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
  // Tab switcher
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderBottomColor: '#C8DFC8',
    borderBottomWidth: 1,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 14,
    alignItems: 'center',
  },
  tabButtonActive: {
    borderBottomColor: '#1B5E20',
    borderBottomWidth: 3,
  },
  tabButtonText: {
    color: '#64748B',
    fontSize: 15,
    fontWeight: '800',
  },
  tabButtonTextActive: {
    color: '#1B5E20',
    fontWeight: '900',
  },
  // Form list
  listContent: {
    padding: 14,
  },
  listContentFlatList: {
    padding: 14,
    paddingBottom: 40,
  },
  sectionTitle: {
    color: '#1A2E1A',
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 8,
  },
  filterCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#C8DFC8',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
  },
  periodRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  periodChip: {
    backgroundColor: '#F8FAFC',
    borderColor: '#CBD5E1',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    flex: 1,
    alignItems: 'center',
  },
  periodChipActive: {
    backgroundColor: '#E8F5E9',
    borderColor: '#1B5E20',
  },
  periodChipText: {
    color: '#64748B',
    fontSize: 13,
    fontWeight: '800',
  },
  periodChipTextActive: {
    color: '#1B5E20',
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  column: {
    flex: 1,
  },
  label: {
    color: '#334155',
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 5,
    marginTop: 10,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderColor: '#B8C8D8',
    borderRadius: 10,
    borderWidth: 1,
    color: '#102A43',
    fontSize: 15,
    minHeight: 46,
    paddingHorizontal: 10,
  },
  unitRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  unitChip: {
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD5E1',
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  unitChipActive: {
    backgroundColor: '#E8F5E9',
    borderColor: '#1B5E20',
  },
  unitChipText: {
    color: '#64748B',
    fontSize: 14,
    fontWeight: '800',
  },
  unitChipTextActive: {
    color: '#1B5E20',
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#C8DFC8',
    borderRadius: 14,
    borderWidth: 1,
    flex: 1,
    padding: 10,
  },
  summaryLabel: {
    color: '#4A6741',
    fontSize: 12,
    fontWeight: '800',
  },
  summaryValue: {
    color: '#1B5E20',
    fontSize: 15,
    fontWeight: '900',
    marginTop: 4,
  },
  khathaSummaryCard: {borderColor: '#FCA5A5'},
  khathaSummaryText: {color: '#B91C1C'},
  flexOne: {flex: 1},
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 180,
    padding: 24,
  },
  emptyTitle: {
    color: '#334155',
    fontSize: 18,
    fontWeight: '900',
  },
  emptyText: {
    color: '#64748B',
    fontSize: 15,
    marginTop: 5,
  },
  dayHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    marginBottom: 8,
    gap: 8,
  },
  dayHeaderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8F5E9',
    borderColor: '#A5D6A7',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 5,
    gap: 5,
  },
  dayHeaderIcon: {
    fontSize: 14,
  },
  dayHeaderText: {
    color: '#1B5E20',
    fontSize: 13,
    fontWeight: '900',
  },
  dayHeaderLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#C8DFC8',
  },
  saleCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#C8DFC8',
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
    padding: 14,
  },
  saleCardReturned: {
    backgroundColor: '#FFF5F5',
    borderColor: '#FECACA',
    borderLeftColor: '#EF4444',
    borderLeftWidth: 4,
  },
  // Unpaid card style
  saleCardUnpaid: {
    borderLeftColor: '#F59E0B',
    borderLeftWidth: 4,
  },
  saleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  saleName: {
    color: '#102A43',
    fontSize: 16,
    fontWeight: '900',
    flex: 1,
    marginRight: 10,
  },
  saleAmount: {
    color: '#1B5E20',
    fontSize: 16,
    fontWeight: '900',
  },
  saleAmountUnpaid: {
    color: '#B45309',
  },
  saleDetails: {
    marginTop: 6,
    gap: 4,
  },
  saleMeta: {
    color: '#64748B',
    fontSize: 13,
  },
  customerChip: {
    backgroundColor: '#E8F5E9',
    borderRadius: 8,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  customerChipText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#2E7D32',
  },
  returnedBadgeText: {
    color: '#C62828',
    fontSize: 14,
    fontWeight: '800',
  },
  unpaidBadgeText: {
    color: '#B45309',
    fontSize: 14,
    fontWeight: '800',
  },
  saleAmountReturned: {
    textDecorationLine: 'line-through',
    color: '#94A3B8',
  },
  billGroupCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#A5D6A7',
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
    padding: 14,
  },
  billGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  billGroupLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    flexWrap: 'wrap',
  },
  billBadge: {
    backgroundColor: '#1B5E20',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  billBadgeUnpaid: {
    backgroundColor: '#D97706',
  },
  billBadgeText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },
  billGroupTotal: {
    color: '#1B5E20',
    fontSize: 17,
    fontWeight: '900',
  },
  billGroupMeta: {
    color: '#64748B',
    fontSize: 13,
    marginTop: 4,
  },
  billDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 10,
  },
  billItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  billItemLeft: {
    flex: 1,
    marginRight: 10,
  },
  billItemName: {
    color: '#102A43',
    fontSize: 14,
    fontWeight: '800',
  },
  billItemNameReturned: {
    textDecorationLine: 'line-through',
    color: '#94A3B8',
  },
  billItemNameUnpaid: {
    color: '#475569',
  },
  billItemMeta: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 1,
  },
  billItemAmount: {
    color: '#374151',
    fontSize: 14,
    fontWeight: '800',
  },
  footerSpinner: {
    marginVertical: 16,
  },
  // Ledger layout
  ledgerContainer: {
    padding: 14,
    paddingBottom: 40,
  },
  balanceOverviewCard: {
    backgroundColor: '#C8DFC8',
    borderRadius: 18,
    padding: 18,
    marginBottom: 16,
    alignItems: 'center',
  },
  overviewLabel: {
    color: '#2F6B3B',
    fontSize: 14,
    fontWeight: '800',
  },
  overviewValue: {
    color: '#1B5E20',
    fontSize: 28,
    fontWeight: '900',
    marginTop: 4,
  },
  overviewDesc: {
    color: '#4A6741',
    fontSize: 13,
    marginTop: 4,
    fontWeight: '600',
  },
  ledgerCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#C8DFC8',
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
  },
  ledgerCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  ledgerCardName: {
    fontSize: 18,
    fontWeight: '900',
    color: '#102A43',
  },
  ledgerCardSub: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  ledgerCardTotal: {
    fontSize: 20,
    fontWeight: '900',
    color: '#D97706',
  },
  ledgerItemsList: {
    gap: 8,
  },
  ledgerItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ledgerItemName: {
    fontSize: 14,
    color: '#334155',
    fontWeight: '700',
  },
  ledgerItemDate: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  ledgerItemCost: {
    fontSize: 14,
    color: '#1E293B',
    fontWeight: '800',
  },
  receiveDuesBtn: {
    backgroundColor: '#1B5E20',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    marginTop: 14,
  },
  receiveDuesBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    width: '100%',
    borderRadius: 18,
    padding: 20,
    maxHeight: '85%',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#1B5E20',
    textAlign: 'center',
    marginBottom: 16,
  },
  receiptPreview: {
    backgroundColor: '#F8FAFC',
    borderColor: '#CBD5E1',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    maxHeight: 280,
  },
  receiptText: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontSize: 13,
    color: '#1E293B',
    lineHeight: 18,
  },
  modalActions: {
    marginTop: 18,
    gap: 8,
  },
  modalBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    minHeight: 46,
  },
  modalShareBtn: {
    backgroundColor: '#1B5E20',
  },
  modalShareText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
  },
  modalDownloadBtn: {
    backgroundColor: '#FFFFFF',
    borderColor: '#1B5E20',
    borderWidth: 1,
  },
  modalDownloadText: {
    color: '#1B5E20',
    fontSize: 16,
    fontWeight: '900',
  },
  modalViewMedicineBtn: {
    backgroundColor: '#E8F5E9',
  },
  modalViewMedicineText: {
    color: '#2E7D32',
    fontSize: 16,
    fontWeight: '800',
  },
  modalCloseBtn: {
    backgroundColor: '#F1F5F9',
  },
  modalCloseText: {
    color: '#475569',
    fontSize: 16,
    fontWeight: '800',
  },
  modalRefundBtn: {
    backgroundColor: '#FFF5F5',
    borderColor: '#FCA5A5',
    borderWidth: 1,
  },
  modalRefundText: {
    color: '#C62828',
    fontSize: 16,
    fontWeight: '900',
  },
  modalReturnedBtn: {
    backgroundColor: '#FFF5F5',
  },
  modalReturnedText: {
    color: '#C62828',
    fontSize: 16,
    fontWeight: '900',
  },
  // Ledger Modal
  modalBody: {
    paddingVertical: 12,
  },
  ledgerModalLabel: {
    color: '#64748B',
    fontSize: 13,
    fontWeight: '800',
  },
  modalLabelMediumGap: {marginTop: 14},
  modalLabelLargeGap: {marginTop: 16},
  ledgerModalName: {
    fontSize: 18,
    fontWeight: '900',
    color: '#102A43',
    marginTop: 4,
  },
  ledgerModalValue: {
    fontSize: 24,
    fontWeight: '900',
    color: '#D97706',
    marginTop: 4,
  },
  payInput: {
    backgroundColor: '#F8FAFC',
    borderColor: '#B8C8D8',
    borderRadius: 10,
    borderWidth: 1,
    color: '#102A43',
    fontSize: 18,
    fontWeight: '900',
    minHeight: 52,
    paddingHorizontal: 12,
    marginTop: 6,
  },
  duesSearchInput: {
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD5E1',
    borderRadius: 13,
    borderWidth: 1,
    color: '#102A43',
    fontSize: 16,
    minHeight: 50,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  duesSectionHeader: {
    color: '#102A43',
    fontSize: 16,
    fontWeight: '900',
    marginTop: 8,
    marginBottom: 10,
  },
  expandText: {
    color: '#1B5E20',
    fontSize: 13,
    fontWeight: '800',
    marginTop: 6,
  },
  expandedContent: {
    marginTop: 10,
  },
  emptyDuesText: {
    color: '#64748B',
    fontSize: 13,
    textAlign: 'center',
    marginVertical: 10,
  },
});
