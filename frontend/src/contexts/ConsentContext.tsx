import { type ReactNode, useCallback, useEffect, useState } from "react";
import { clearAnalyticsCookies, isGa4Configured, syncGa4Consent } from "@/services/analytics";
import {
  CONSENT_STORAGE_KEY,
  ConsentContext,
  type ConsentPreferences,
  MERIDIAN_LOCAL_STORAGE_KEYS,
} from "@/contexts/consent";

function readStoredConsent(): ConsentPreferences | null {
  try {
    const raw = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ConsentPreferences>;
    if (parsed && parsed.version === 1 && typeof parsed.analytics === "boolean" && typeof parsed.updatedAt === "string") {
      return {
        version: 1,
        analytics: parsed.analytics,
        updatedAt: parsed.updatedAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function ConsentProvider({ children }: { children: ReactNode }) {
  const [consent, setConsent] = useState<ConsentPreferences | null>(() => readStoredConsent());
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const ga4Configured = isGa4Configured();
  const analyticsGranted = Boolean(consent?.analytics);

  useEffect(() => {
    syncGa4Consent(analyticsGranted);
  }, [analyticsGranted]);

  const persistConsent = useCallback((analytics: boolean) => {
    const record: ConsentPreferences = {
      version: 1,
      analytics,
      updatedAt: new Date().toISOString(),
    };
    setConsent(record);
    try {
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(record));
    } catch {
      // Ignore storage quota or private-mode restrictions.
    }
    setPreferencesOpen(false);
  }, []);

  const acceptAll = useCallback(() => persistConsent(true), [persistConsent]);
  const rejectOptional = useCallback(() => persistConsent(false), [persistConsent]);
  const savePreferences = useCallback(
    (next: { analytics: boolean }) => persistConsent(Boolean(next.analytics)),
    [persistConsent]
  );

  const clearAllLocalData = useCallback(() => {
    let removed = 0;
    try {
      for (const key of MERIDIAN_LOCAL_STORAGE_KEYS) {
        if (localStorage.getItem(key) !== null) {
          localStorage.removeItem(key);
          removed++;
        }
      }
    } catch {
      // Ignore restricted storage contexts.
    }
    clearAnalyticsCookies();
    setConsent(null);
    return removed;
  }, []);

  return (
    <ConsentContext.Provider
      value={{
        consent,
        analyticsGranted,
        hasMadeChoice: consent !== null,
        ga4Configured,
        preferencesOpen,
        openPreferences: () => setPreferencesOpen(true),
        closePreferences: () => setPreferencesOpen(false),
        acceptAll,
        rejectOptional,
        savePreferences,
        clearAllLocalData,
      }}
    >
      {children}
    </ConsentContext.Provider>
  );
}
