import { createContext, useContext } from "react";

export const CONSENT_STORAGE_KEY = "meridian_consent_v1";

export const MERIDIAN_LOCAL_STORAGE_KEYS = [
  "aurora_language",
  "aurora_theme",
  "aurora_portal_favorites_v1",
  "aurora_fx_basket",
  "aurora_conversion_history",
  "aurora_favorite_pairs",
  CONSENT_STORAGE_KEY,
] as const;

export interface ConsentPreferences {
  version: 1;
  analytics: boolean;
  updatedAt: string;
}

export interface ConsentContextValue {
  consent: ConsentPreferences | null;
  analyticsGranted: boolean;
  hasMadeChoice: boolean;
  ga4Configured: boolean;
  preferencesOpen: boolean;
  openPreferences: () => void;
  closePreferences: () => void;
  acceptAll: () => void;
  rejectOptional: () => void;
  savePreferences: (next: { analytics: boolean }) => void;
  clearAllLocalData: () => number;
}

const DEFAULT_CONSENT_CONTEXT: ConsentContextValue = {
  consent: null,
  analyticsGranted: false,
  hasMadeChoice: false,
  ga4Configured: false,
  preferencesOpen: false,
  openPreferences: () => {},
  closePreferences: () => {},
  acceptAll: () => {},
  rejectOptional: () => {},
  savePreferences: () => {},
  clearAllLocalData: () => 0,
};

export const ConsentContext = createContext<ConsentContextValue>(DEFAULT_CONSENT_CONTEXT);

export function useConsent(): ConsentContextValue {
  return useContext(ConsentContext);
}
