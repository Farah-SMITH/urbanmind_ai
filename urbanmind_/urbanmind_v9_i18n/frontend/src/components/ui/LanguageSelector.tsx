"use client";
import { useState, useRef, useEffect } from "react";
import { Globe } from "lucide-react";
import { useLang } from "@/lib/lang-context";
import { LOCALES } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export default function LanguageSelector() {
  const { locale, setLocale } = useLang();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    const fn = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", fn);
    return () => document.removeEventListener("mousedown", fn);
  }, []);

  const current = LOCALES.find(l => l.code === locale) ?? LOCALES[0];

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className={cn(
          "flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm w-full",
          "text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
        )}
        aria-label="Change language"
        title="Language / Langue / اللغة"
      >
        <Globe size={15} className="text-slate-400 shrink-0" />
        <span className="text-sm">{current.flag}</span>
        <span className="text-xs font-medium flex-1 text-left">{current.label}</span>
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-1 z-50 bg-white border border-slate-200 rounded-xl shadow-lg py-1 w-40">
          {LOCALES.map(l => (
            <button
              key={l.code}
              onClick={() => { setLocale(l.code); setOpen(false); }}
              className={cn(
                "w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left transition-colors",
                locale === l.code
                  ? "bg-blue-50 text-blue-700 font-semibold"
                  : "text-slate-700 hover:bg-slate-50"
              )}
            >
              <span>{l.flag}</span>
              <span className="flex-1">{l.label}</span>
              {locale === l.code && (
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
