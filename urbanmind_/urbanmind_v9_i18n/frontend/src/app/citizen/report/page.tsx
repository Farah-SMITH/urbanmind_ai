"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import toast from "react-hot-toast";
import { reportsApi, categoriesApi } from "@/lib/api";
import { getErrorMessage } from "@/lib/api";
import { Category, SeverityLevel } from "@/types";
import { useLang } from "@/lib/lang-context";
import { tx, t } from "@/lib/i18n";
import { Upload, X, MapPin } from "lucide-react";

const LocationPicker = dynamic(
  () => import("@/components/maps/LocationPicker"),
  { ssr: false, loading: () => (
    <div className="h-[340px] bg-slate-100 rounded-xl flex items-center justify-center text-slate-400 text-sm">
      {/* loading text handled by skeleton */}
    </div>
  )}
);

export default function SubmitReportPage() {
  const router = useRouter();
  const { locale } = useLang();
  const [categories, setCategories] = useState<Category[]>([]);
  const [photoFile,    setPhotoFile]    = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);

  const [form, setForm] = useState({
    title: "", description: "", category_id: "",
    severity: "medium" as SeverityLevel,
    address: "", borough: "", weather_risk: false,
    latitude: null as number | null, longitude: null as number | null,
  });

  // Severity options — rebuilt on locale change so labels update live
  const SEVERITIES = [
    { value: "low"      as SeverityLevel, label: t(tx.severity.low.label,      locale), desc: t(tx.severity.low.desc,      locale), color: "border-green-300 bg-green-50 text-green-800"   },
    { value: "medium"   as SeverityLevel, label: t(tx.severity.medium.label,   locale), desc: t(tx.severity.medium.desc,   locale), color: "border-yellow-300 bg-yellow-50 text-yellow-800" },
    { value: "high"     as SeverityLevel, label: t(tx.severity.high.label,     locale), desc: t(tx.severity.high.desc,     locale), color: "border-orange-300 bg-orange-50 text-orange-800" },
    { value: "critical" as SeverityLevel, label: t(tx.severity.critical.label, locale), desc: t(tx.severity.critical.desc, locale), color: "border-red-300 bg-red-50 text-red-800"         },
  ];

  useEffect(() => { categoriesApi.list().then(setCategories).catch(() => {}); }, []);

  const handleLocationChange = (lat: number, lng: number, addr: string, bor: string) => {
    setForm(prev => ({ ...prev, latitude: lat, longitude: lng, address: addr || prev.address, borough: bor || prev.borough }));
  };

  const handlePhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.category_id) { toast.error(t(tx.report.errNoCategory, locale)); return; }
    if (!form.title.trim()) { toast.error(t(tx.report.errNoTitle, locale)); return; }

    const fd = new FormData();
    fd.append("title",        form.title);
    fd.append("description",  form.description);
    fd.append("category_id",  form.category_id);
    fd.append("severity",     form.severity);
    fd.append("address",      form.address);
    fd.append("borough",      form.borough);
    fd.append("weather_risk", String(form.weather_risk));
    if (form.latitude  != null) fd.append("latitude",  String(form.latitude));
    if (form.longitude != null) fd.append("longitude", String(form.longitude));
    if (photoFile) fd.append("photo", photoFile);

    setLoading(true);
    try {
      await reportsApi.create(fd);
      toast.success(t(tx.report.successMsg, locale));
      router.push("/citizen");
    } catch (err) {
      const msg = getErrorMessage(err, t(tx.report.errFailed, locale));
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">{t(tx.report.submitTitle, locale)}</h1>
        <p className="text-sm text-slate-500 mt-0.5">{t(tx.report.submitSubtitle, locale)}</p>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">

        {/* Issue Details */}
        <div className="card p-5 space-y-4">
          <h3 className="font-semibold text-slate-800 border-b border-slate-100 pb-2">{t(tx.report.issueDetails, locale)}</h3>

          <div>
            <label className="label">{t(tx.report.category, locale)} <span className="text-red-500">*</span></label>
            <select className="input" value={form.category_id}
              onChange={e => setForm({ ...form, category_id: e.target.value })} required>
              <option value="">{t(tx.report.selectCat, locale)}</option>
              {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>

          <div>
            <label className="label">{t(tx.report.titleField, locale)} <span className="text-red-500">*</span></label>
            <input className="input" placeholder={t(tx.report.titlePlaceholder, locale)}
              value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} required/>
          </div>

          <div>
            <label className="label">{t(tx.report.description, locale)} <span className="text-red-500">*</span></label>
            <textarea className="input resize-none" rows={4}
              placeholder={t(tx.report.descPlaceholder, locale)}
              value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} required/>
          </div>

          <div>
            <label className="label">{t(tx.report.severity, locale)}</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {SEVERITIES.map(s => (
                <button key={s.value} type="button"
                  onClick={() => setForm({ ...form, severity: s.value })}
                  className={`p-3 rounded-lg border-2 text-left transition-all ${
                    form.severity === s.value ? s.color + " border-current" : "border-slate-200 hover:border-slate-300 bg-white"
                  }`}>
                  <p className="text-sm font-semibold">{s.label}</p>
                  <p className="text-xs opacity-70 mt-0.5">{s.desc}</p>
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-3 cursor-pointer select-none">
            <input type="checkbox" checked={form.weather_risk}
              onChange={e => setForm({ ...form, weather_risk: e.target.checked })}
              className="w-4 h-4 rounded border-slate-300 text-brand-600"/>
            <div>
              <p className="text-sm font-medium text-slate-800">{t(tx.report.weatherRisk, locale)}</p>
              <p className="text-xs text-slate-500">{t(tx.report.weatherRiskSub, locale)}</p>
            </div>
          </label>
        </div>

        {/* Location */}
        <div className="card p-5 space-y-4">
          <h3 className="font-semibold text-slate-800 border-b border-slate-100 pb-2">{t(tx.report.location, locale)}</h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">{t(tx.report.address, locale)}</label>
              <input className="input" placeholder={t(tx.report.addressAuto, locale)}
                value={form.address} onChange={e => setForm({ ...form, address: e.target.value })}/>
            </div>
            <div>
              <label className="label">{t(tx.report.district, locale)}</label>
              <input className="input" placeholder={t(tx.report.addressAuto, locale)}
                value={form.borough} onChange={e => setForm({ ...form, borough: e.target.value })}/>
            </div>
          </div>
          <p className="text-xs text-slate-400 flex items-center gap-1">
            <MapPin size={11}/>{t(tx.report.mapHint, locale)}
          </p>
          <LocationPicker lat={form.latitude} lng={form.longitude}
            address={form.address} borough={form.borough} onChange={handleLocationChange}/>
        </div>

        {/* Photo */}
        <div className="card p-5 space-y-3">
          <h3 className="font-semibold text-slate-800 border-b border-slate-100 pb-2">
            {t(tx.report.photo, locale)} <span className="text-slate-400 font-normal text-sm">({t(tx.report.photoOptional, locale)})</span>
          </h3>
          {photoPreview ? (
            <div className="relative inline-block">
              <img src={photoPreview} alt="Preview" className="h-40 rounded-lg object-cover"/>
              <button type="button" onClick={() => { setPhotoFile(null); setPhotoPreview(null); }}
                className="absolute -top-2 -right-2 w-6 h-6 bg-red-500 text-white rounded-full flex items-center justify-center hover:bg-red-600">
                <X size={12}/>
              </button>
            </div>
          ) : (
            <label className="flex flex-col items-center justify-center h-28 border-2 border-dashed border-slate-300 rounded-xl cursor-pointer hover:border-brand-400 hover:bg-brand-50 transition-colors">
              <Upload size={22} className="text-slate-400 mb-2"/>
              <span className="text-sm text-slate-500">{t(tx.report.clickUpload, locale)}</span>
              <span className="text-xs text-slate-400 mt-0.5">{t(tx.report.photoFormats, locale)}</span>
              <input type="file" accept="image/*" className="hidden" onChange={handlePhoto}/>
            </label>
          )}
        </div>

        <button type="submit" className="btn-primary w-full py-3 text-base" disabled={loading}>
          {loading ? (
            <span className="flex items-center justify-center gap-2">
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"/>
              {t(tx.report.submitting, locale)}
            </span>
          ) : t(tx.report.submitBtn, locale)}
        </button>
      </form>
    </div>
  );
}
