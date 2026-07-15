import React, {useEffect} from 'react';

import {settingsService} from '../services/settingsService';
import {useStore} from '../store/useStore';

/** Loads non-critical app defaults once without holding up the main UI. */
export function SettingsHydrator(): React.JSX.Element | null {
  const setShopSettings = useStore(state => state.setShopSettings);

  useEffect(() => {
    let isActive = true;

    settingsService
      .getShopSettings()
      .then(settings => {
        if (isActive) {
          setShopSettings(settings);
        }
      })
      .catch(() => undefined);

    return () => {
      isActive = false;
    };
  }, [setShopSettings]);

  return null;
}
