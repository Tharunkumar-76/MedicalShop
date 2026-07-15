import React from 'react';
import {StatusBar, StyleSheet, View} from 'react-native';
import {SafeAreaProvider} from 'react-native-safe-area-context';

import {ErrorBoundary} from './src/components/ErrorBoundary';
import {SyncStatusIndicator} from './src/components/SyncStatusIndicator';
import {Toast} from './src/components/Toast';
import {AppNavigator} from './src/navigation/AppNavigator';

function App(): React.JSX.Element {
  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <StatusBar backgroundColor="#FFFFFF" barStyle="dark-content" />
        <View style={styles.container}>
          <AppNavigator />
          <SyncStatusIndicator />
          <Toast />
        </View>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});

export default App;
