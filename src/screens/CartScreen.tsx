import React, {useState} from 'react';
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

import {useCartStore} from '../store/cartStore';
import {billService} from '../services/billService';
import {customerService} from '../services/customerService';
import {transactionalSaleService} from '../services/transactionalSaleService';
import {useStore} from '../store/useStore';
import {formatRupees} from '../utils/helpers';
import {showErrorToast, showSuccessToast} from '../utils/toast';

export function CartScreen(): React.JSX.Element {
  const cartStore = useCartStore();
  const shopSettings = useStore(state => state.shopSettings);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [completedBillText, setCompletedBillText] = useState('');

  const cartTotal = cartStore.items.reduce(
    (sum, item) => sum + item.soldQuantity * item.pricePerUnit,
    0,
  );

  const handleRemove = (index: number) => {
    cartStore.removeItem(index);
  };

  const handleShare = async () => {
    if (cartStore.items.length === 0) {
      Alert.alert('Empty Cart', 'Add medicines to the cart first.');
      return;
    }
    const billText = billService.generateBillText(
      cartStore.items,
      cartStore.customerName,
    );
    await billService.shareViaWhatsApp(billText);
  };

  const handleDownload = async () => {
    if (cartStore.items.length === 0) {
      Alert.alert('Empty Cart', 'Add medicines to the cart first.');
      return;
    }
    try {
      const billText = billService.generateBillText(
        cartStore.items,
        cartStore.customerName,
      );
      const path = await billService.downloadBill(
        billText,
        cartStore.customerName,
      );
      showSuccessToast(`Saved: ${path.split('/').pop()}`);
      Alert.alert('Bill Downloaded', `Saved to:\n${path}`);
    } catch {
      showErrorToast('Could not save bill');
    }
  };

  const handleCompleteSale = async () => {
    if (cartStore.items.length === 0) {
      Alert.alert('Empty Cart', 'Add medicines to the cart first.');
      return;
    }

    const amountPaidNow =
      cartStore.paymentMode === 'paid'
        ? cartTotal
        : cartStore.paymentMode === 'credit'
          ? 0
          : Number(cartStore.amountPaidNow);
    const hasDue = cartTotal - amountPaidNow > 0.005;

    if (hasDue && !cartStore.customerName.trim()) {
      Alert.alert(
        'Customer Name Required',
        'Please enter the customer name to track their outstanding credit balance.',
      );
      return;
    }
    if (
      hasDue &&
      !/^\d{10}$/.test(customerService.normalizePhone(cartStore.customerPhone))
    ) {
      Alert.alert(
        'Customer Phone Required',
        'Enter the customer’s 10-digit phone number so Khatha records stay separate.',
      );
      return;
    }
    if (
      !Number.isFinite(amountPaidNow) ||
      amountPaidNow < 0 ||
      amountPaidNow > cartTotal
    ) {
      Alert.alert(
        'Check Payment',
        'Amount paid must be between zero and the bill total.',
      );
      return;
    }

    setIsSubmitting(true);

    try {
      // 1. Generate bill text first before clearing cart
      const billText = billService.generateBillText(
        cartStore.items,
        cartStore.customerName,
      );

      // 2. Perform atomic Firestore sale logging with payment mode
      const customer = hasDue
        ? await customerService.ensureCustomer({
            name: cartStore.customerName,
            phone: cartStore.customerPhone,
          })
        : null;
      await transactionalSaleService.checkoutCart(cartStore.items, {
        customerId: customer?.id,
        customerName: cartStore.customerName.trim(),
        customerPhone: customer?.phone,
        paymentMode: cartStore.paymentMode,
        paymentMethod: cartStore.paymentMethod,
        amountPaidNow,
        collectorName: shopSettings.defaultCollectorName,
      });

      // 3. Clear cart and show receipt modal
      setCompletedBillText(billText);
      cartStore.clearCart();
      setShowReceiptModal(true);
      showSuccessToast('Sale Completed! Stock updated.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Checkout failed';
      Alert.alert('Checkout Failed', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderItem = ({item, index}: {item: any; index: number}) => {
    return (
      <View style={styles.cartItemCard}>
        <View style={styles.itemHeader}>
          <Text numberOfLines={1} style={styles.itemName}>
            {item.medicineName}
          </Text>
          <Pressable
            accessibilityLabel="Remove item"
            accessibilityRole="button"
            onPress={() => handleRemove(index)}
            style={styles.removeButton}>
            <Text style={styles.removeButtonText}>Remove</Text>
          </Pressable>
        </View>

        <View style={styles.itemMeta}>
          <Text style={styles.itemText}>
            {item.soldQuantity} {item.soldUnitType.toUpperCase()}(s) • ₹
            {item.pricePerUnit.toFixed(2)} / {item.soldUnitType}
          </Text>
          <Text style={styles.itemTextSecondary}>
            Batch: {item.batchNo} • ({item.baseUnitsDeducted} units)
          </Text>
        </View>

        <View style={styles.itemPriceRow}>
          <Text style={styles.itemSubtotalLabel}>Subtotal</Text>
          <Text style={styles.itemSubtotal}>
            {formatRupees(item.soldQuantity * item.pricePerUnit)}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.safeArea}>
        <View style={styles.header}>
          <Text style={styles.title}>Velangini Medicals</Text>
          <Text style={styles.subtitle}>Make Bill</Text>
        </View>

        {cartStore.items.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconCircle}>
              <Text style={styles.emptyIcon}>🛒</Text>
            </View>
            <Text style={styles.emptyTitle}>Your cart is empty</Text>
            <Text style={styles.emptyText}>
              Go to Find tab, choose medicines and add them here to make one bill.
            </Text>
          </View>
        ) : (
          <View style={styles.container}>
            <FlatList
              data={cartStore.items}
              keyExtractor={(item, index) => `${item.medicineId}-${index}`}
              renderItem={renderItem}
              contentContainerStyle={styles.listContent}
              initialNumToRender={15}
              maxToRenderPerBatch={15}
              windowSize={11}
              removeClippedSubviews={Platform.OS === 'android'}
              ListFooterComponent={
                <View style={styles.checkoutForm}>
                  <Text style={styles.label}>Payment</Text>
                  <View style={styles.paymentModeRow}>
                    <Pressable
                      onPress={() => cartStore.setPaymentMode('paid')}
                      style={[
                        styles.paymentModeChip,
                        cartStore.paymentMode === 'paid' && styles.paymentModePaidActive,
                      ]}>
                      <Text
                        style={[
                          styles.paymentModeText,
                          cartStore.paymentMode === 'paid' && styles.paymentModeTextActive,
                        ]}>
                        🟢 Paid (Cash/UPI)
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => cartStore.setPaymentMode('credit')}
                      style={[
                        styles.paymentModeChip,
                        cartStore.paymentMode === 'credit' && styles.paymentModeCreditActive,
                      ]}>
                      <Text
                        style={[
                          styles.paymentModeText,
                          cartStore.paymentMode === 'credit' && styles.paymentModeTextActive,
                        ]}>
                        🔴 Pay Later (Credit)
                      </Text>
                    </Pressable>
                  </View>

                  <Pressable
                    onPress={() => cartStore.setPaymentMode('partial')}
                    style={[
                      styles.partialPaymentButton,
                      cartStore.paymentMode === 'partial' &&
                        styles.paymentModePartialActive,
                    ]}>
                    <Text style={styles.paymentModeText}>Part Paid</Text>
                  </Pressable>

                  {cartStore.paymentMode !== 'credit' && (
                    <>
                      <Text style={styles.label}>Payment Method</Text>
                      <View style={styles.paymentModeRow}>
                        {(['cash', 'upi', 'other'] as const).map(method => (
                          <Pressable
                            accessibilityRole="button"
                            key={method}
                            onPress={() => cartStore.setPaymentMethod(method)}
                            style={[
                              styles.paymentModeChip,
                              cartStore.paymentMethod === method &&
                                styles.paymentModePaidActive,
                            ]}>
                            <Text style={styles.paymentModeText}>
                              {method === 'upi'
                                ? 'UPI'
                                : method[0].toUpperCase() + method.slice(1)}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </>
                  )}

                  {cartStore.paymentMode === 'partial' ? (
                    <>
                      <Text style={styles.label}>Amount Paid Now</Text>
                      <TextInput
                        keyboardType="decimal-pad"
                        onChangeText={cartStore.setAmountPaidNow}
                        placeholder="0.00"
                        placeholderTextColor="#7B8794"
                        style={styles.input}
                        value={cartStore.amountPaidNow}
                      />
                    </>
                  ) : null}

                  <Text style={styles.label}>
                    Customer Name {cartStore.paymentMode !== 'paid' ? '(Required)' : '(Optional)'}
                  </Text>
                  <TextInput
                    style={styles.input}
                    placeholder={cartStore.paymentMode !== 'paid' ? 'Customer name for Khatha' : 'Customer name, e.g. Tharun'}
                    placeholderTextColor="#7B8794"
                    value={cartStore.customerName}
                    onChangeText={cartStore.setCustomerName}
                  />
                  {cartStore.paymentMode !== 'paid' ? (
                    <>
                      <Text style={styles.label}>Customer Phone (Required)</Text>
                      <TextInput
                        keyboardType="phone-pad"
                        maxLength={14}
                        onChangeText={cartStore.setCustomerPhone}
                        placeholder="10-digit mobile number"
                        placeholderTextColor="#7B8794"
                        style={styles.input}
                        value={cartStore.customerPhone}
                      />
                    </>
                  ) : null}

                  <View style={styles.summaryCard}>
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>Total Items</Text>
                      <Text style={styles.summaryVal}>{cartStore.items.length}</Text>
                    </View>
                    <View style={[styles.summaryRow, styles.totalRowBorder]}>
                      <Text style={styles.totalLabel}>Total Amount</Text>
                      <Text style={styles.totalValue}>{formatRupees(cartTotal)}</Text>
                    </View>
                  </View>

                  <View style={styles.actionRow}>
                    <Pressable
                      onPress={handleShare}
                      style={[styles.actionBtn, styles.shareBtn]}>
                      <Text style={styles.shareBtnText}>Share Bill</Text>
                    </Pressable>
                    <Pressable
                      onPress={handleDownload}
                      style={[styles.actionBtn, styles.downloadBtn]}>
                      <Text style={styles.downloadBtnText}>Download</Text>
                    </Pressable>
                  </View>

                  <Pressable
                    disabled={isSubmitting}
                    onPress={handleCompleteSale}
                    style={({pressed}) => [
                      styles.checkoutBtn,
                      pressed && styles.checkoutBtnPressed,
                      isSubmitting && styles.btnDisabled,
                    ]}>
                    {isSubmitting ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.checkoutBtnText}>Save Bill</Text>
                    )}
                  </Pressable>
                </View>
              }
            />
          </View>
        )}

        {/* Completed Sale Receipt Modal */}
        <Modal
          visible={showReceiptModal}
          transparent={true}
          animationType="slide"
          onRequestClose={() => setShowReceiptModal(false)}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>✅ Sale Completed!</Text>
              
              <ScrollView style={styles.receiptPreview}>
                <Text style={styles.receiptText}>{completedBillText}</Text>
              </ScrollView>

              <View style={styles.modalActions}>
                <Pressable
                  onPress={async () => {
                    await billService.shareViaWhatsApp(completedBillText);
                  }}
                  style={[styles.modalBtn, styles.modalShareBtn]}>
                  <Text style={styles.modalShareText}>Share to WhatsApp</Text>
                </Pressable>
                <Pressable
                  onPress={() => setShowReceiptModal(false)}
                  style={[styles.modalBtn, styles.modalCloseBtn]}>
                  <Text style={styles.modalCloseText}>Done</Text>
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
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  title: {
    color: '#1B5E20',
    fontSize: 24,
    fontWeight: '900',
  },
  subtitle: {
    color: '#4A6741',
    fontSize: 16,
    marginTop: 2,
  },
  container: {
    flex: 1,
  },
  listContent: {
    padding: 16,
    paddingBottom: 40,
  },
  cartItemCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#C8DFC8',
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 12,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  itemName: {
    color: '#102A43',
    fontSize: 17,
    fontWeight: '800',
    flex: 1,
    marginRight: 10,
  },
  removeButton: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: '#FFF5F5',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  removeButtonText: {
    color: '#C62828',
    fontSize: 13,
    fontWeight: '800',
  },
  itemMeta: {
    marginTop: 8,
  },
  itemText: {
    fontSize: 14,
    color: '#475569',
    fontWeight: '700',
  },
  itemTextSecondary: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  itemPriceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 8,
  },
  itemSubtotalLabel: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '700',
  },
  itemSubtotal: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1B5E20',
  },
  checkoutForm: {
    marginTop: 10,
  },
  label: {
    color: '#1A2E1A',
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 6,
    marginTop: 6,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD5E1',
    borderRadius: 10,
    borderWidth: 1,
    color: '#102A43',
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: 12,
    marginBottom: 16,
  },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#C8DFC8',
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 16,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  summaryLabel: {
    fontSize: 14,
    color: '#475569',
    fontWeight: '700',
  },
  summaryVal: {
    fontSize: 14,
    color: '#102A43',
    fontWeight: '800',
  },
  totalRowBorder: {
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    marginTop: 8,
    paddingTop: 10,
  },
  totalLabel: {
    fontSize: 17,
    color: '#102A43',
    fontWeight: '900',
  },
  totalValue: {
    fontSize: 22,
    fontWeight: '900',
    color: '#1B5E20',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  actionBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    minHeight: 48,
    borderWidth: 1,
  },
  shareBtn: {
    backgroundColor: '#FFFFFF',
    borderColor: '#1B5E20',
  },
  shareBtnText: {
    color: '#1B5E20',
    fontSize: 16,
    fontWeight: '900',
  },
  downloadBtn: {
    backgroundColor: '#FFFFFF',
    borderColor: '#475569',
  },
  downloadBtnText: {
    color: '#475569',
    fontSize: 16,
    fontWeight: '900',
  },
  checkoutBtn: {
    backgroundColor: '#1B5E20',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 56,
  },
  checkoutBtnPressed: {
    backgroundColor: '#2E7D32',
  },
  checkoutBtnText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
  },
  btnDisabled: {
    opacity: 0.5,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 30,
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#E8F5E9',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyIcon: {
    fontSize: 38,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#102A43',
  },
  emptyText: {
    fontSize: 15,
    color: '#4A6741',
    lineHeight: 22,
    textAlign: 'center',
    marginTop: 8,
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
    maxHeight: '80%',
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
    maxHeight: 300,
  },
  receiptText: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontSize: 13,
    color: '#1E293B',
    lineHeight: 18,
  },
  modalActions: {
    marginTop: 18,
    gap: 10,
  },
  modalBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    minHeight: 48,
  },
  modalShareBtn: {
    backgroundColor: '#1B5E20',
  },
  modalShareText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
  },
  modalCloseBtn: {
    backgroundColor: '#F1F5F9',
  },
  modalCloseText: {
    color: '#475569',
    fontSize: 16,
    fontWeight: '800',
  },
  // Payment mode selectors
  paymentModeRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
    marginBottom: 12,
  },
  paymentModeChip: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderColor: '#CBD5E1',
    borderWidth: 1,
    borderRadius: 12,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paymentModePaidActive: {
    backgroundColor: '#E8F5E9',
    borderColor: '#1B5E20',
  },
  paymentModeCreditActive: {
    backgroundColor: '#FFF5F5',
    borderColor: '#EF4444',
  },
  partialPaymentButton: {
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderColor: '#CBD5E1',
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    marginBottom: 8,
    minHeight: 48,
  },
  paymentModePartialActive: {
    backgroundColor: '#FFF7ED',
    borderColor: '#F97316',
  },
  paymentModeText: {
    color: '#64748B',
    fontSize: 14,
    fontWeight: '800',
  },
  paymentModeTextActive: {
    color: '#1E293B',
    fontWeight: '900',
  },
});
