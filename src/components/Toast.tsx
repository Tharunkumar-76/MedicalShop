import React, {useEffect} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import {useStore} from '../store/useStore';

const backgrounds = {
  success: '#166534',
  error: '#B91C1C',
  info: '#1D4ED8',
} as const;

export function Toast(): React.JSX.Element | null {
  const insets = useSafeAreaInsets();
  const toast = useStore(state => state.toast);
  const hideToast = useStore(state => state.hideToast);

  useEffect(() => {
    if (!toast) {
      return;
    }

    const timer = setTimeout(() => hideToast(toast.id), toast.duration);
    return () => clearTimeout(timer);
  }, [hideToast, toast]);

  if (!toast) {
    return null;
  }

  return (
    <View
      accessibilityLiveRegion="polite"
      pointerEvents="none"
      style={[
        styles.toast,
        {
          backgroundColor: backgrounds[toast.type],
          bottom: Math.max(insets.bottom + 78, 90),
        },
      ]}>
      <Text style={styles.text}>{toast.message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  toast: {
    alignSelf: 'center',
    borderRadius: 11,
    elevation: 8,
    left: 20,
    maxWidth: 520,
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 13,
    position: 'absolute',
    right: 20,
    shadowColor: '#000000',
    shadowOffset: {width: 0, height: 3},
    shadowOpacity: 0.25,
    shadowRadius: 6,
    zIndex: 1000,
  },
  text: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
    textAlign: 'center',
  },
});
