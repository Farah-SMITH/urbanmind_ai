"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import toast, { Toaster } from "react-hot-toast";
import { authApi, getErrorMessage } from "@/lib/api";
import { useAuthStore } from "@/lib/store";
import { useLang } from "@/lib/lang-context";
import { tx, t } from "@/lib/i18n";
import { MapPin, Eye, EyeOff, AlertTriangle, CheckCircle } from "lucide-react";
import LanguageSelector from "@/components/ui/LanguageSelector";

// Read from env var — same source as the API client.
// Local dev:  set NEXT_PUBLIC_API_URL=http://localhost:8000/api in .env.local
// Production: set NEXT_PUBLIC_API_URL in the Vercel dashboard
const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

export default function LoginPage() {
  const router  = useRouter();
  const setAuth = useAuthStore(s => s.setAuth);
  const { locale } = useLang();

  const [form,    setForm]    = useState({ email: "", password: "" });
  const [showPw,  setShowPw]  = useState(false);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string|null>(null);
  const [apiOk,   setApiOk]   = useState<boolean|null>(null);

  useEffect(() => {
    const base = API_BASE.replace(/\/api\/?$/, "");
    fetch(`${base}/api/health`, { signal: AbortSignal.timeout(5000) })
      .then(r => r.ok ? setApiOk(true) : setApiOk(false))
      .catch(() => setApiOk(false));
  }, []);

  const redirectByRole = (role: string) => {
    if      (role === "admin")       router.replace("/admin");
    else if (role === "maintenance") router.replace("/maintenance");
    else                             router.replace("/citizen");
  };

  const doLogin = async (email: string, pw: string) => {
    setError(null);
    setLoading(true);
    try {
      const data = await authApi.login(email, pw);
      setAuth(data.user, data.access_token);
      toast.success(`${t(tx.auth.welcomeBack, locale)}, ${data.user.name}!`);
      redirectByRole(data.user.role);
    } catch (err) {
      const msg = getErrorMessage(err, t(tx.auth.loginFailed, locale));
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handle = (e: React.FormEvent) => { e.preventDefault(); doLogin(form.email, form.password); };

  return (
    <>
      <Toaster position="top-right"/>
      <div className="min-h-screen flex">
        {/* Left hero — Ifrane photo (unchanged) */}
        <div
          className="hidden lg:flex w-1/2 flex-col justify-between p-12 relative overflow-hidden"
          style={{ backgroundImage: "url('/ifrane.jpg')", backgroundSize: "cover", backgroundPosition: "center" }}
        >
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/30 to-black/20" />
          <div className="relative flex items-center gap-2 text-white">
            <MapPin size={24} /> <span className="text-xl font-bold">UrbanMind</span>
          </div>
          <div className="relative">
            <h1 className="text-4xl font-bold text-white leading-tight mb-4 drop-shadow-lg">
              {t(tx.auth.tagline, locale)}
            </h1>
            <p className="text-white/80 text-lg drop-shadow">{t(tx.auth.taglineSub, locale)}</p>
          </div>
          <div className="relative flex items-end justify-between">
            <p className="text-white/60 text-sm">© 2024 UrbanMind Platform</p>
            <p className="text-white/50 text-xs">Ifrane, Morocco</p>
          </div>
        </div>

        {/* Right form */}
        <div className="flex-1 flex items-center justify-center p-6 bg-slate-50">
          <div className="w-full max-w-md">
            {/* Mobile logo + language selector */}
            <div className="flex items-center justify-between mb-8 lg:mb-0">
              <div className="flex items-center gap-2 lg:hidden">
                <MapPin size={20} className="text-blue-600"/>
                <span className="text-lg font-bold text-blue-700">UrbanMind</span>
              </div>
              {/* Language selector — top right on the form side */}
              <div className="ml-auto">
                <LanguageSelector />
              </div>
            </div>

            {/* Backend status */}
            {apiOk === false && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
                <AlertTriangle size={16} className="text-red-500 flex-shrink-0 mt-0.5"/>
                <div>
                  <p className="text-sm font-semibold text-red-700">{t(tx.auth.backendDown, locale)}</p>
                  <p className="text-xs text-red-600 mt-0.5">
                    Could not connect to <code className="bg-red-100 px-1 rounded">{API_BASE}</code>.
                  </p>
                </div>
              </div>
            )}
            {apiOk === true && (
              <div className="mb-4 p-2.5 bg-green-50 border border-green-200 rounded-lg flex items-center gap-2 text-xs text-green-700">
                <CheckCircle size={13}/> {t(tx.auth.backendOk, locale)} ({API_BASE})
              </div>
            )}

            <h2 className="text-2xl font-bold text-slate-900 mb-1">{t(tx.auth.signIn, locale)}</h2>
            <p className="text-slate-500 text-sm mb-6">{t(tx.auth.accessDash, locale)}</p>

            {error && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
                <AlertTriangle size={14} className="text-red-500 flex-shrink-0 mt-0.5"/>
                <p className="text-sm text-red-700">{error}</p>
              </div>
            )}

            <form onSubmit={handle} className="space-y-4 bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
              <div>
                <label className="label">{t(tx.auth.email, locale)}</label>
                <input className="input" type="email" placeholder="you@example.com"
                  value={form.email} onChange={e => setForm({...form, email:e.target.value})}
                  autoComplete="email" required/>
              </div>
              <div>
                <label className="label">{t(tx.auth.password, locale)}</label>
                <div className="relative">
                  <input className="input pr-10" type={showPw ? "text" : "password"}
                    placeholder="••••••••" value={form.password}
                    onChange={e => setForm({...form, password:e.target.value})}
                    autoComplete="current-password" required/>
                  <button type="button" onClick={() => setShowPw(!showPw)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                    {showPw ? <EyeOff size={16}/> : <Eye size={16}/>}
                  </button>
                </div>
              </div>
              <button type="submit" className="btn-primary w-full py-2.5" disabled={loading}>
                {loading
                  ? <span className="flex items-center justify-center gap-2">
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"/>
                      {t(tx.auth.signingIn, locale)}
                    </span>
                  : t(tx.auth.signIn, locale)}
              </button>
            </form>

            <p className="text-center text-sm text-slate-500 mt-4">
              {t(tx.auth.noAccount, locale)}{" "}
              <Link href="/auth/register" className="text-blue-600 hover:underline font-medium">
                {t(tx.auth.register, locale)}
              </Link>
            </p>

            {/* Demo accounts — logic completely unchanged */}
            <div className="mt-6 p-4 bg-white rounded-xl border border-slate-200">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                {t(tx.auth.demoAccounts, locale)}
              </p>
              <p className="text-xs text-slate-400 mb-3">
                {t(tx.auth.demoNote, locale)}
              </p>
              <div className="space-y-2">
                {[
                  { label:"Admin",       email:"admin@urbanmind.com",       pw:"admin123",       color:"text-blue-700" },
                  { label:"Citizen",     email:"citizen@urbanmind.com",     pw:"citizen123",     color:"text-green-700" },
                  { label:"Maintenance", email:"maintenance@urbanmind.com", pw:"maintenance123", color:"text-orange-700" },
                ].map(a => (
                  <button key={a.email} type="button" disabled={loading}
                    onClick={() => doLogin(a.email, a.pw)}
                    className="w-full flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg hover:border-blue-300 hover:bg-blue-50 transition-colors text-sm disabled:opacity-50">
                    <span className={`font-semibold ${a.color}`}>{a.label}</span>
                    <span className="text-slate-400 font-mono text-xs">{a.email}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
