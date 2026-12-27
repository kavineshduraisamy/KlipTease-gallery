import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { DEFAULT_SETTINGS } from '../utils/constants';
import SettingsService from '../services/SettingsService';

const SettingsContext = createContext({
  settings: DEFAULT_SETTINGS,
  loaded: false,
  updateSetting: async () => {},
  updateSettings: async () => {},
});

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    SettingsService.loadSettings().then((saved) => {
      if (active) {
        setSettings(saved);
        setLoaded(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const updateSettings = useCallback(async (patch) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      SettingsService.saveSettings(next);
      return next;
    });
  }, []);

  const updateSetting = useCallback(
    async (key, value) => {
      await updateSettings({ [key]: value });
    },
    [updateSettings],
  );

  return (
    <SettingsContext.Provider value={{ settings, loaded, updateSetting, updateSettings }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  return useContext(SettingsContext);
}
