"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { ClerkProvider } from "@clerk/nextjs";
import {
  enUS,
  enGB,
  hiIN,
  taIN,
  teIN,
  bnIN,
  frFR,
  deDE,
  esES,
  jaJP,
  zhCN,
} from "@clerk/localizations";
import { Globe } from "lucide-react";

export type SupportedLocale =
  | "enUS"
  | "enGB"
  | "hiIN"
  | "taIN"
  | "teIN"
  | "bnIN"
  | "frFR"
  | "deDE"
  | "esES"
  | "jaJP"
  | "zhCN";

export const LANGUAGE_OPTIONS: { code: SupportedLocale; label: string }[] = [
  { code: "enUS", label: "English (US)" },
  { code: "enGB", label: "English (UK)" },
  { code: "hiIN", label: "हिन्दी (Hindi)" },
  { code: "taIN", label: "தமிழ் (Tamil)" },
  { code: "teIN", label: "తెలుగు (Telugu)" },
  { code: "bnIN", label: "বাংলা (Bengali)" },
  { code: "frFR", label: "Français (French)" },
  { code: "deDE", label: "Deutsch (German)" },
  { code: "esES", label: "Español (Spanish)" },
  { code: "jaJP", label: "日本語 (Japanese)" },
  { code: "zhCN", label: "中文 (Chinese)" },
];

const CLERK_LOCALIZATIONS = {
  enUS,
  enGB,
  hiIN,
  taIN,
  teIN,
  bnIN,
  frFR,
  deDE,
  esES,
  jaJP,
  zhCN,
} as const;

interface LanguageContextValue {
  locale: SupportedLocale;
  setLocale: (locale: SupportedLocale) => void;
}

const LanguageContext = createContext<LanguageContextValue>({
  locale: "enUS",
  setLocale: () => {},
});

export function useLanguage() {
  return useContext(LanguageContext);
}

export function LanguageProvider({
  clerkEnabled,
  children,
}: {
  clerkEnabled: boolean;
  children: React.ReactNode;
}) {
  const [locale, setLocaleState] = useState<SupportedLocale>("enUS");

  useEffect(() => {
    const saved = localStorage.getItem("caldor_clerk_locale") as SupportedLocale | null;
    if (saved && saved in CLERK_LOCALIZATIONS) {
      setLocaleState(saved);
    }
  }, []);

  const setLocale = (next: SupportedLocale) => {
    setLocaleState(next);
    localStorage.setItem("caldor_clerk_locale", next);
    document.cookie = `caldor_clerk_locale=${next}; path=/; max-age=31536000; samesite=lax`;
  };

  const inner = (
    <LanguageContext.Provider value={{ locale, setLocale }}>
      {children}
    </LanguageContext.Provider>
  );

  if (clerkEnabled) {
    return (
      <ClerkProvider localization={CLERK_LOCALIZATIONS[locale]}>
        {inner}
      </ClerkProvider>
    );
  }

  return inner;
}

export function LanguageSelector({ className = "" }: { className?: string }) {
  const { locale, setLocale } = useLanguage();

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#111827] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 ${className}`}
    >
      <Globe className="h-3.5 w-3.5 shrink-0 text-[#123E3C]" />
      <select
        aria-label="Select Clerk Language"
        value={locale}
        onChange={(e) => setLocale(e.target.value as SupportedLocale)}
        className="bg-transparent text-xs font-medium focus:outline-none cursor-pointer"
      >
        {LANGUAGE_OPTIONS.map((opt) => (
          <option key={opt.code} value={opt.code} className="text-slate-900">
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
