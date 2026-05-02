"use client";
/**
 * Language context for UrbanMind.
 * Persists locale in localStorage under key "um_locale".
 * Sets html[lang] and html[dir] for correct RTL rendering with Darija.
 */
import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { Locale, LOCALES } from "./i18n";

const LS_KEY = "um_locale";

interface LangCtx {
  locale: Locale;
  setLocale: (l: Locale) => void;
}

const LangContext = createContext<LangCtx>({ locale: "en", setLocale: () => {} });

export function LangProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("en");

  // Hydrate from localStorage on mount (client-only)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = localStorage.getItem(LS_KEY) as Locale | null;
    if (stored && LOCALES.find(l => l.code === stored)) {
      applyLocale(stored);
      setLocaleState(stored);
    }
  }, []);

  const setLocale = (l: Locale) => {
    if (typeof window !== "undefined") {
      localStorage.setItem(LS_KEY, l);
    }
    applyLocale(l);
    setLocaleState(l);
  };

  return (
    <LangContext.Provider value={{ locale, setLocale }}>
      {children}
    </LangContext.Provider>
  );
}

/** Apply lang/dir attributes to <html> */
function applyLocale(l: Locale) {
  const info = LOCALES.find(x => x.code === l);
  document.documentElement.lang = l;
  document.documentElement.dir  = info?.dir ?? "ltr";
}

export function useLang() {
  return useContext(LangContext);
}
