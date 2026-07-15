import React, {useEffect} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import {queryDocuments} from '../firebase/firestoreRest';
import {type SyncStatus, useStore} from '../store/useStore';

const labels: Record<Exclude<SyncStatus, 'synced'>, string> = {
  pending: 'Saving changes',
  offline: 'Offline - saved on this phone',
  error: 'Cloud sync needs attention',
};

async function checkServer(): Promise<void> {
  await queryDocuments('medicines', {limit: 1});
}

export function SyncStatusIndicator(): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const status = useStore(state => state.syncStatus);
  const setSyncStatus = useStore(state => state.setSyncStatus);

  useEffect(() => {
    let active = true;
    const runCheck = () => {
      checkServer()
        .then(() => active && setSyncStatus('synced'))
        .catch(() => active && setSyncStatus('error'));
    };

    runCheck();
    const interval = setInterval(runCheck, 60000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [setSyncStatus]);

  // Keep the normal shop screens clean. A status chip is useful only when a
  // save requires attention, and it must never cover a form field.
  if (status === 'synced') {
    return <></>;
  }

  const isError = status === 'error';
  return (
    <View
      accessibilityLabel={`Cloud sync status: ${labels[status]}`}
      pointerEvents="none"
      style={[
        styles.container,
        isError ? styles.errorContainer : styles.unsyncedContainer,
        {top: Math.max(insets.top + 8, 14)},
      ]}>
      <Text style={[styles.label, isError ? styles.errorLabel : styles.unsyncedLabel]}>
        {labels[status]}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 14,
    elevation: 4,
    maxWidth: 230,
    minHeight: 32,
    paddingHorizontal: 12,
    paddingVertical: 7,
    position: 'absolute',
    right: 10,
    shadowColor: '#000000',
    shadowOffset: {width: 0, height: 2},
    shadowOpacity: 0.14,
    shadowRadius: 3,
    zIndex: 900,
  },
  label: {
    fontSize: 13,
    fontWeight: '800',
  },
  unsyncedContainer: {backgroundColor: '#FFEDD5'},
  errorContainer: {backgroundColor: '#FEE2E2'},
  unsyncedLabel: {color: '#9A3412'},
  errorLabel: {color: '#7F1D1D'},
});
