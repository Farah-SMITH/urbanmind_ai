"use client";
/**
 * Weather Risk Planning page
 *
 * Key architecture decisions:
 * - Modal rendered via ReactDOM.createPortal to document.body, bypassing
 *   any overflow/stacking context set by ancestor elements.
 * - Leaflet map uses a module-level cache (Map<HTMLElement, L.Map>) so it
 *   survives React StrictMode double-mounts without "already initialized" errors.
 * - Open-Meteo integration: free API, no key required.
 *   Geocoding: https://geocoding-api.open-meteo.com/v1/search
 *   Forecast:  https://api.open-meteo.com/v1/forecast
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import toast from "react-hot-toast";
import { weatherApi, getErrorMessage } from "@/lib/api";
import {
  WeatherForecast, CityRiskSummary, RiskLevel, WeatherType,
  RiskAssessment, FetchWeatherResponse,
} from "@/types";
import { PageLoader } from "@/components/ui/States";
import {
  CloudRain, Snowflake, Zap, Thermometer, Droplets, Sun,
  Plus, X, AlertTriangle, Shield, MapPin, Wrench,
  Calendar, ChevronDown, ChevronUp, Trash2, Info,
  CheckCircle2, Clock, Activity, Search, Loader2, Globe,
} from "lucide-react";

// ── Design tokens ─────────────────────────────────────────────────────────────
const RISK_PALETTE: Record<RiskLevel, {
  bg: string; border: string; text: string; badge: string;
  bar: string; dot: string; hex: string; lightBg: string;
}> = {
  low:      { bg:"bg-emerald-50", border:"border-emerald-200", text:"text-emerald-800",
               badge:"bg-emerald-100 text-emerald-700", bar:"bg-emerald-500",
               dot:"#10b981", hex:"#10b981", lightBg:"bg-emerald-50/60" },
  moderate: { bg:"bg-amber-50",   border:"border-amber-200",   text:"text-amber-800",
               badge:"bg-amber-100 text-amber-700",   bar:"bg-amber-400",
               dot:"#f59e0b", hex:"#f59e0b", lightBg:"bg-amber-50/60"   },
  high:     { bg:"bg-orange-50",  border:"border-orange-200",  text:"text-orange-800",
               badge:"bg-orange-100 text-orange-700", bar:"bg-orange-500",
               dot:"#f97316", hex:"#f97316", lightBg:"bg-orange-50/60"  },
  critical: { bg:"bg-red-50",     border:"border-red-200",     text:"text-red-800",
               badge:"bg-red-100 text-red-700",       bar:"bg-red-500",
               dot:"#ef4444", hex:"#ef4444", lightBg:"bg-red-50/60"     },
};

const WEATHER_LABELS: Record<string, string> = {
  heavy_rain:"Heavy Rain", snow:"Snow", storm:"Storm",
  heatwave:"Heatwave", flood:"Flood", drought:"Drought", none:"Clear",
};
const WEATHER_ICONS: Record<string, React.ReactNode> = {
  heavy_rain: <CloudRain size={14}/>, snow: <Snowflake size={14}/>,
  storm: <Zap size={14}/>, heatwave: <Thermometer size={14}/>,
  flood: <Droplets size={14}/>, drought: <Sun size={14}/>,
};
const URGENCY_STYLE: Record<string, string> = {
  immediate:"bg-red-100 text-red-700 border-red-200",
  standby:"bg-amber-100 text-amber-700 border-amber-200",
  monitor:"bg-slate-100 text-slate-600 border-slate-200",
};
const URGENCY_LABEL: Record<string, string> = {
  immediate:"Deploy Now", standby:"Standby", monitor:"Monitor",
};

// ── Module-level Leaflet cache (survives StrictMode + HMR) ────────────────────
let _L: any = null;
const _maps   = new Map<HTMLElement, any>(); // node → L.Map
const _layers = new Map<HTMLElement, any[]>(); // node → marker array

async function getLeaflet() {
  if (_L) return _L;
  const mod = await import("leaflet");
  delete (mod.Icon.Default.prototype as any)._getIconUrl;
  _L = mod;
  return _L;
}

// ── Leaflet Risk Map component ─────────────────────────────────────────────────
function RiskMap({
  districts,
  onSelect,
}: {
  districts: RiskAssessment[];
  onSelect: (d: RiskAssessment) => void;
}) {
  const divRef    = useRef<HTMLDivElement>(null);
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;

  // Init map once
  useEffect(() => {
    const node = divRef.current;
    if (!node || _maps.has(node) || (node as any)._leaflet_id) return;

    getLeaflet().then(L => {
      if (_maps.has(node) || (node as any)._leaflet_id) return;
      const map = L.map(node, { zoomControl: true, scrollWheelZoom: false })
                   .setView([20, 0], 2);
      _maps.set(node, map);
      _layers.set(node, []);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© <a href='https://openstreetmap.org'>OSM</a>",
      }).addTo(map);
    });

    return () => {
      const map = _maps.get(node);
      (_layers.get(node) ?? []).forEach(l => { try { l.remove(); } catch {} });
      if (map) { try { map.remove(); } catch {} }
      _maps.delete(node);
      _layers.delete(node);
    };
  }, []); // eslint-disable-line

  // Update markers when districts change
  useEffect(() => {
    const node = divRef.current;
    if (!node) return;

    getLeaflet().then(L => {
      const map = _maps.get(node);
      if (!map) return;

      // Remove old markers
      (_layers.get(node) ?? []).forEach(l => { try { l.remove(); } catch {} });
      _layers.set(node, []);

      if (!districts.length) return;

      const withCoords    = districts.filter(d => d.latitude && d.longitude);
      const withoutCoords = districts.filter(d => !d.latitude || !d.longitude);
      const newLayers: any[] = [];

      // ── Placed markers (have real coordinates from reports) ────────────────
      withCoords.forEach(d => {
        const hex = RISK_PALETTE[d.risk_level].hex;

        // Custom teardrop-shaped pin, score inside
        const iconHtml = `
          <div style="position:relative;width:44px;height:52px;">
            <svg viewBox="0 0 44 52" xmlns="http://www.w3.org/2000/svg" style="width:44px;height:52px;filter:drop-shadow(0 2px 4px rgba(0,0,0,.35))">
              <path d="M22 2 C10 2 2 11 2 22 C2 34 22 50 22 50 C22 50 42 34 42 22 C42 11 34 2 22 2Z"
                    fill="${hex}" stroke="white" stroke-width="2"/>
              <circle cx="22" cy="22" r="10" fill="white" fill-opacity="0.85"/>
            </svg>
            <div style="position:absolute;top:13px;left:0;width:44px;text-align:center;
                        font-size:10px;font-weight:800;color:${hex};line-height:1">
              ${Math.round(d.risk_score)}
            </div>
          </div>`;

        const icon = L.divIcon({
          html: iconHtml, className: "",
          iconSize: [44, 52], iconAnchor: [22, 50], popupAnchor: [0, -54],
        });

        const marker = L.marker([d.latitude!, d.longitude!], { icon }).addTo(map);

        const popupContent = `
          <div style="font-family:system-ui,sans-serif;min-width:220px;padding:2px">
            <div style="font-weight:700;font-size:15px;color:#111;margin-bottom:3px">${d.district}</div>
            <div style="display:inline-block;padding:2px 8px;border-radius:99px;
                        background:${hex}20;color:${hex};font-size:11px;font-weight:700;
                        border:1px solid ${hex}50;margin-bottom:8px">
              ${d.risk_level.toUpperCase()} RISK &nbsp;·&nbsp; ${d.risk_score.toFixed(0)}/100
            </div>
            <div style="font-size:12px;color:#374151;line-height:1.5;margin-bottom:8px">
              ${d.risk_explanation}
            </div>
            <div style="font-size:11px;color:#6b7280;margin-bottom:4px">
              <strong style="color:#374151">Issues:</strong> ${d.likely_categories.join(" · ")}
            </div>
            <div style="font-size:11px;color:#6b7280">
              <strong style="color:#374151">Teams:</strong>
              ${d.team_alerts.map(a => a.label).join(" · ") || "—"}
            </div>
            <div style="margin-top:8px;font-size:11px;color:#9ca3af;font-style:italic">
              Click marker for full details
            </div>
          </div>`;

        marker.bindPopup(popupContent, { maxWidth: 280, className: "urbanmind-popup" });
        marker.on("click", () => {
          selectRef.current(d);
          marker.openPopup();
        });
        newLayers.push(marker);
      });

      // ── Districts without coordinates: floating legend panel ───────────────
      if (withoutCoords.length > 0) {
        const ctrl = (L.control as any)({ position: "bottomleft" });
        ctrl.onAdd = () => {
          const div = document.createElement("div");
          div.style.cssText = "background:white;border-radius:10px;padding:10px 12px;box-shadow:0 2px 10px rgba(0,0,0,.2);max-width:240px;pointer-events:auto";
          div.innerHTML = `
            <p style="font-size:10px;font-weight:700;color:#6b7280;margin:0 0 8px;text-transform:uppercase;letter-spacing:.06em">
              Districts (no GPS data yet)
            </p>
            ${withoutCoords.map(d => `
              <div data-district="${d.district}" style="display:flex;align-items:center;gap:7px;
                   margin-bottom:5px;padding:4px 6px;border-radius:6px;cursor:pointer;
                   transition:background .15s" onmouseover="this.style.background='#f8fafc'"
                   onmouseout="this.style.background='none'">
                <span style="width:10px;height:10px;border-radius:50%;background:${RISK_PALETTE[d.risk_level].hex};flex-shrink:0"></span>
                <span style="font-size:12px;font-weight:600;color:#1f2937;flex:1">${d.district}</span>
                <span style="font-size:11px;font-weight:600;color:${RISK_PALETTE[d.risk_level].hex};
                             text-transform:capitalize">${d.risk_level}</span>
              </div>`).join("")}
            <p style="font-size:10px;color:#9ca3af;margin:8px 0 0;line-height:1.4">
              Submit reports with district names to place markers on map
            </p>`;

          // Wire up click on each row
          L.DomEvent.disableClickPropagation(div);
          withoutCoords.forEach(d => {
            const row = div.querySelector(`[data-district="${d.district}"]`);
            if (row) row.addEventListener("click", () => selectRef.current(d));
          });
          return div;
        };
        ctrl.addTo(map);
        newLayers.push(ctrl);
      }

      _layers.set(node, newLayers);

      // Zoom to fit markers
      if (withCoords.length === 1) {
        map.setView([withCoords[0].latitude!, withCoords[0].longitude!], 11);
      } else if (withCoords.length > 1) {
        const bounds = L.latLngBounds(withCoords.map(d => [d.latitude!, d.longitude!] as [number,number]));
        map.fitBounds(bounds.pad(0.35), { maxZoom: 12 });
      }
    });
  }, [districts]); // eslint-disable-line

  return (
    <>
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
      <div ref={divRef} style={{ height: 380, width: "100%" }} />
    </>
  );
}

// ── Shared small helpers ───────────────────────────────────────────────────────
function RiskBadge({ level }: { level: RiskLevel }) {
  const p = RISK_PALETTE[level];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${p.badge} ${p.border}`}>
      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: p.dot }} />
      {level.charAt(0).toUpperCase() + level.slice(1)} Risk
    </span>
  );
}

function ScoreBar({ score, level }: { score: number; level: RiskLevel }) {
  const p = RISK_PALETTE[level];
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${p.bar}`} style={{ width: `${Math.max(3, score)}%` }} />
      </div>
      <span className="text-sm font-bold text-slate-900 w-10 text-right tabular-nums">{score.toFixed(0)}</span>
    </div>
  );
}

// ── District full detail panel ────────────────────────────────────────────────
function DistrictDetail({ d, onClose }: { d: RiskAssessment; onClose: () => void }) {
  const p = RISK_PALETTE[d.risk_level];
  const [showBreakdown, setShowBreakdown] = useState(false);

  return (
    <div className={`rounded-2xl border-2 ${p.border} overflow-hidden`}>
      {/* Header */}
      <div className={`${p.bg} px-5 py-4`}>
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <h3 className={`text-lg font-bold ${p.text} mb-1.5`}>{d.district}</h3>
            <RiskBadge level={d.risk_level} />
          </div>
          <div className="text-right">
            <p className={`text-3xl font-black ${p.text} tabular-nums leading-none`}>{d.risk_score.toFixed(0)}</p>
            <p className="text-xs text-slate-400 mt-1">/ 100</p>
          </div>
        </div>
        <ScoreBar score={d.risk_score} level={d.risk_level} />
        <button onClick={onClose}
          className="mt-2 text-xs text-slate-400 hover:text-slate-700 flex items-center gap-1 mt-3">
          <X size={12} /> Close
        </button>
      </div>

      <div className="px-5 py-4 bg-white space-y-5">
        {/* Human-readable explanation */}
        <div className={`p-3.5 rounded-xl ${p.lightBg} border ${p.border}`}>
          <p className={`text-sm font-medium ${p.text} leading-relaxed`}>{d.risk_explanation}</p>
        </div>

        {/* Why bullets */}
        {d.risk_reasons.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Why this risk level?</p>
            <ul className="space-y-2">
              {d.risk_reasons.map((r, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-slate-700">
                  <span className={`mt-1.5 w-1.5 h-1.5 rounded-full flex-shrink-0 ${p.bar}`} />
                  {r}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Score breakdown toggle */}
        <button onClick={() => setShowBreakdown(s => !s)}
          className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-700 transition-colors">
          {showBreakdown ? <ChevronUp size={13}/> : <ChevronDown size={13}/>}
          {showBreakdown ? "Hide" : "Show"} score breakdown
        </button>

        {showBreakdown && (
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-2.5">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Score calculation</p>
            {[
              { label:"Base weather risk",   val: d.score_breakdown.base_risk,        tip:"Baseline for this weather type" },
              { label:"Severity multiplier", val: d.score_breakdown.severity_bonus,   tip:"Added by forecast severity (critical doubles risk)" },
              { label:"Duration impact",     val: d.score_breakdown.duration_bonus,   tip:"+5 per day, max +30" },
              { label:"Multi-event bonus",   val: d.score_breakdown.combination_bonus,tip:"+15 when 2 or more events combine" },
            ].map(row => (
              <div key={row.label} className="flex items-center justify-between text-sm">
                <span className="text-slate-600 flex items-center gap-1">
                  {row.label}
                  <span title={row.tip} className="text-slate-300 cursor-help"><Info size={11}/></span>
                </span>
                <span className="font-semibold text-slate-800 tabular-nums">
                  {row.val > 0 ? `+${row.val.toFixed(0)}` : "—"}
                </span>
              </div>
            ))}
            <div className={`flex justify-between pt-2 border-t ${p.border}`}>
              <span className="text-sm font-bold text-slate-700">Total</span>
              <span className={`text-base font-bold ${p.text}`}>{d.score_breakdown.total.toFixed(0)} / 100</span>
            </div>
          </div>
        )}

        {/* Likely issues */}
        {d.likely_categories.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Likely infrastructure issues</p>
            <div className="flex flex-wrap gap-2">
              {d.likely_categories.map(c => (
                <span key={c} className="px-3 py-1.5 bg-slate-100 text-slate-700 rounded-lg text-xs font-medium border border-slate-200">{c}</span>
              ))}
            </div>
          </div>
        )}

        {/* Teams on alert */}
        {d.team_alerts.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Teams on alert</p>
            <div className="space-y-2">
              {d.team_alerts.map(a => (
                <div key={a.specialty} className="flex items-start gap-3 p-3 bg-white rounded-xl border border-slate-200">
                  <div className="flex items-center gap-1.5 flex-shrink-0 pt-0.5">
                    <Wrench size={13} className="text-slate-500"/>
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${URGENCY_STYLE[a.urgency]}`}>
                      {URGENCY_LABEL[a.urgency]}
                    </span>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-800">{a.label}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{a.reason}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Recommended actions */}
        {d.action_recommendations.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Recommended actions</p>
            <div className="space-y-2">
              {d.action_recommendations.map((a, i) => (
                <div key={i} className="flex items-start gap-2.5 p-3 bg-white rounded-xl border border-slate-200">
                  <span className="mt-0.5 flex-shrink-0">
                    {a.priority==="urgent" ? <AlertTriangle size={13} className="text-red-500"/>
                    :a.priority==="high"   ? <Activity size={13} className="text-orange-500"/>
                    :                        <Clock size={13} className="text-amber-500"/>}
                  </span>
                  <p className="text-sm text-slate-700">{a.action}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Triggered by */}
        {d.triggered_by.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Triggered by</p>
            <div className="flex flex-wrap gap-1.5">
              {d.triggered_by.map(t => (
                <span key={t} className="px-2.5 py-1 bg-slate-100 text-slate-600 rounded-lg text-xs border border-slate-200">{t}</span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Add Forecast Modal (rendered via createPortal) ─────────────────────────────
function AddForecastModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const today = new Date().toISOString().split("T")[0];
  const [tab, setTab] = useState<"auto"|"manual">("auto");

  // Auto tab
  const [location,    setLocation]    = useState("");
  const [distName,    setDistName]    = useState("");
  const [fetching,    setFetching]    = useState(false);
  const [preview,     setPreview]     = useState<FetchWeatherResponse|null>(null);
  const [fetchError,  setFetchError]  = useState("");

  // Manual tab
  const [form, setForm] = useState({
    title:"", weather_type:"heavy_rain" as WeatherType, severity:"moderate" as RiskLevel,
    start_date:today, end_date:today, description:"", is_citywide:true, affected_districts:"",
  });
  const [saving, setSaving] = useState(false);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const handleFetch = async () => {
    if (!location.trim()) { setFetchError("Enter a location name"); return; }
    setFetching(true); setFetchError(""); setPreview(null);
    try {
      const res: FetchWeatherResponse = await weatherApi.fetchRealWeather({
        location: location.trim(),
        district_name: distName.trim() || location.trim(),
        days: 7,
      });
      if (res.error) { setFetchError(res.error); }
      else           { setPreview(res); }
    } catch (err) {
      setFetchError(getErrorMessage(err, "Failed to fetch forecast. Check your connection."));
    } finally { setFetching(false); }
  };

  const handleSaveAuto = async () => {
    if (!preview || preview.dominant_weather_type === "none") {
      toast("No significant weather risk found for this location — nothing saved.");
      return;
    }
    setSaving(true);
    try {
      await weatherApi.createForecast({
        title:               preview.suggested_title,
        weather_type:        preview.dominant_weather_type,
        severity:            preview.dominant_severity,
        start_date:          preview.suggested_start_date,
        end_date:            preview.suggested_end_date,
        description:         `Live forecast from Open-Meteo for ${preview.location_name} (fetched ${new Date().toLocaleDateString()}).`,
        is_citywide:         false,
        affected_districts:  preview.district_name,
      });
      toast.success(`Forecast saved for ${preview.district_name}`);
      onSaved(); onClose();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to save forecast"));
    } finally { setSaving(false); }
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) { toast.error("Title is required"); return; }
    setSaving(true);
    try {
      await weatherApi.createForecast({
        ...form,
        affected_districts: form.is_citywide ? undefined : (form.affected_districts || undefined),
      });
      toast.success("Forecast event added");
      onSaved(); onClose();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to save forecast"));
    } finally { setSaving(false); }
  };

  const SEV_COLOR: Record<string, string> = {
    low:"text-green-600", moderate:"text-amber-600", high:"text-orange-600", critical:"text-red-600",
  };

  const modalContent = (
    /* Backdrop */
    <div
      className="fixed inset-0 bg-black/50 flex items-start justify-center p-4 pt-16 z-[9999]"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {/* Dialog */}
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Modal header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 flex-shrink-0">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Add Forecast Event</h2>
            <p className="text-xs text-slate-500 mt-0.5">Fetch real weather or enter manually</p>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors">
            <X size={18}/>
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-4 flex-shrink-0">
          <div className="flex gap-1 p-1 bg-slate-100 rounded-xl w-fit">
            <button onClick={() => setTab("auto")}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                tab==="auto" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
              }`}>
              <Globe size={14}/> Live Weather
            </button>
            <button onClick={() => setTab("manual")}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                tab==="manual" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
              }`}>
              <Plus size={14}/> Manual Entry
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="px-6 py-5 overflow-y-auto flex-1">

          {/* ── Live Weather tab ── */}
          {tab === "auto" && (
            <div className="space-y-4">
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-sm text-blue-700 leading-relaxed">
                <strong>Powered by Open-Meteo</strong> — completely free, no API key required.
                Enter any city or district to fetch its real 7-day forecast.
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">City / Location *</label>
                  <input className="input" placeholder="e.g. Casablanca"
                    value={location} onChange={e => setLocation(e.target.value)}
                    onKeyDown={e => e.key==="Enter" && handleFetch()}/>
                </div>
                <div>
                  <label className="label">Save as district name</label>
                  <input className="input" placeholder="e.g. Downtown (optional)"
                    value={distName} onChange={e => setDistName(e.target.value)}/>
                </div>
              </div>

              <button onClick={handleFetch} disabled={fetching || !location.trim()}
                className="btn-primary flex items-center gap-2">
                {fetching ? <Loader2 size={15} className="animate-spin"/> : <Search size={15}/>}
                {fetching ? "Fetching from Open-Meteo…" : "Fetch 7-day forecast"}
              </button>

              {fetchError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 flex items-start gap-2">
                  <AlertTriangle size={15} className="flex-shrink-0 mt-0.5"/>
                  {fetchError}
                </div>
              )}

              {preview && !preview.error && (
                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  {/* Preview header */}
                  <div className="bg-slate-50 px-5 py-3.5 border-b border-slate-200">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-semibold text-slate-900">{preview.location_name}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Saving as district: <strong className="text-slate-700">{preview.district_name}</strong>
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-bold text-slate-800">
                          {WEATHER_LABELS[preview.dominant_weather_type] ?? "Clear"}
                        </p>
                        <p className={`text-xs font-semibold capitalize ${SEV_COLOR[preview.dominant_severity]}`}>
                          {preview.dominant_severity} severity
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* 7-day grid */}
                  <div className="px-5 py-3">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">7-day forecast</p>
                    <div className="grid grid-cols-7 gap-1">
                      {preview.days.map(d => {
                        const sig = d.weather_type !== "none";
                        return (
                          <div key={d.date} className={`p-2 rounded-lg text-center border ${
                            sig ? "bg-orange-50 border-orange-200" : "bg-slate-50 border-slate-100"
                          }`}>
                            <p className="text-xs text-slate-500 mb-1">
                              {new Date(d.date+"T12:00:00").toLocaleDateString("en",{weekday:"narrow"})}
                            </p>
                            <div className="flex justify-center mb-1">
                              {WEATHER_ICONS[d.weather_type] ?? <Sun size={13}/>}
                            </div>
                            {d.precipitation_mm > 0 && (
                              <p className="text-xs text-blue-600 font-medium">{d.precipitation_mm.toFixed(0)}mm</p>
                            )}
                            {sig && (
                              <p className={`text-xs font-semibold capitalize ${SEV_COLOR[d.severity]}`}>
                                {d.severity.slice(0,3)}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    {preview.days.find(d => d.weather_type !== "none") && (
                      <p className="text-xs text-slate-400 italic mt-2 line-clamp-2">
                        {preview.days.find(d => d.weather_type !== "none")?.description}
                      </p>
                    )}
                  </div>

                  {/* Save confirmation */}
                  <div className="px-5 pb-4 space-y-3">
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-sm text-blue-800">
                      <strong>Will save:</strong> "{preview.suggested_title}"
                      <br/>
                      <span className="text-xs text-blue-600">
                        {preview.suggested_start_date} → {preview.suggested_end_date}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={handleSaveAuto}
                        disabled={saving || preview.dominant_weather_type === "none"}
                        className="btn-primary flex-1">
                        {saving ? "Saving…"
                          : preview.dominant_weather_type === "none"
                          ? "No risk detected — clear weather"
                          : "Save forecast & update risk map"}
                      </button>
                      <button onClick={() => { setPreview(null); setLocation(""); setDistName(""); }}
                        className="btn-secondary">Clear</button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── Manual Entry tab ── */}
          {tab === "manual" && (
            <form onSubmit={handleSaveManual} className="space-y-4">
              <div>
                <label className="label">Title *</label>
                <input className="input" placeholder="e.g. 3-day heavy rain warning — Eastside"
                  value={form.title} onChange={e => setForm({...form, title:e.target.value})} required/>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Weather Type</label>
                  <select className="input" value={form.weather_type}
                    onChange={e => setForm({...form, weather_type:e.target.value as WeatherType})}>
                    {Object.entries(WEATHER_LABELS).filter(([k]) => k !== "none").map(([k,v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Severity</label>
                  <select className="input" value={form.severity}
                    onChange={e => setForm({...form, severity:e.target.value as RiskLevel})}>
                    {["low","moderate","high","critical"].map(l => (
                      <option key={l} value={l}>{l.charAt(0).toUpperCase()+l.slice(1)}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Start Date</label>
                  <input className="input" type="date" value={form.start_date}
                    onChange={e => setForm({...form, start_date:e.target.value})} required/>
                </div>
                <div>
                  <label className="label">End Date</label>
                  <input className="input" type="date" value={form.end_date}
                    onChange={e => setForm({...form, end_date:e.target.value})} required/>
                </div>
              </div>
              <div>
                <label className="label">Description (optional)</label>
                <input className="input" placeholder="Additional context…"
                  value={form.description} onChange={e => setForm({...form, description:e.target.value})}/>
              </div>
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <input type="checkbox" checked={form.is_citywide}
                  onChange={e => setForm({...form, is_citywide:e.target.checked})}
                  className="w-4 h-4 rounded border-slate-300 text-blue-600"/>
                <div>
                  <p className="text-sm font-medium text-slate-800">Affects entire city</p>
                  <p className="text-xs text-slate-400">Uncheck to specify districts</p>
                </div>
              </label>
              {!form.is_citywide && (
                <div>
                  <label className="label">Affected Districts (comma-separated)</label>
                  <input className="input" placeholder="Downtown, Midtown, Eastside"
                    value={form.affected_districts}
                    onChange={e => setForm({...form, affected_districts:e.target.value})}/>
                </div>
              )}
              <div className="flex gap-3 pt-1">
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? "Saving…" : "Add Forecast"}
                </button>
                <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );

  // createPortal renders into document.body — bypasses any overflow clipping
  return typeof document !== "undefined"
    ? createPortal(modalContent, document.body)
    : null;
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function WeatherRiskPage() {
  const [forecasts,   setForecasts]   = useState<WeatherForecast[]>([]);
  const [riskSummary, setRiskSummary] = useState<CityRiskSummary | null>(null);
  const [loading,     setLoading]     = useState(true);
  const [showModal,   setShowModal]   = useState(false);
  const [selected,    setSelected]    = useState<RiskAssessment | null>(null);

  const load = async () => {
    try {
      const [f, r] = await Promise.all([weatherApi.listForecasts(), weatherApi.riskSummary()]);
      setForecasts(f); setRiskSummary(r);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load weather data"));
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []); // eslint-disable-line

  const handleDelete = async (id: string) => {
    try {
      await weatherApi.deleteForecast(id);
      toast.success("Forecast removed");
      setSelected(null);
      await load();
    } catch { toast.error("Failed to remove forecast"); }
  };

  const cityRisk      = riskSummary?.citywide_risk ?? "low";
  const cp            = RISK_PALETTE[cityRisk];
  const activeForecasts = forecasts.filter(f => f.is_active);

  if (loading) return <div className="p-6"><PageLoader /></div>;

  return (
    /* Scrollable page wrapper — modal is portaled to body, NOT inside here */
    <div className="overflow-y-auto h-screen">

      {/* Modal portal */}
      {showModal && (
        <AddForecastModal onClose={() => setShowModal(false)} onSaved={load} />
      )}

      <div className="p-6 space-y-6 max-w-7xl mx-auto">

        {/* ── Header ──────────────────────────────────────────────── */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Weather Risk Planning</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Preventive infrastructure risk management · Live weather via Open-Meteo
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="btn-primary flex items-center gap-2 flex-shrink-0"
          >
            <Plus size={16}/> Add Forecast
          </button>
        </div>

        {/* ── City-wide status ────────────────────────────────────── */}
        <div className={`rounded-2xl border-2 ${cp.border} ${cp.bg} p-5`}>
          <div className="flex flex-col sm:flex-row sm:items-start gap-4">
            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <Activity size={18} className={cp.text}/>
                <span className={`font-bold text-base ${cp.text}`}>City-wide Status</span>
                <RiskBadge level={cityRisk}/>
                {riskSummary && riskSummary.active_forecasts > 0 && (
                  <span className="text-xs text-slate-500">
                    ({riskSummary.active_forecasts} active)
                  </span>
                )}
              </div>
              <p className={`text-sm ${cp.text} leading-relaxed`}>
                {riskSummary?.citywide_explanation ?? "No active forecasts. City infrastructure operating normally."}
              </p>
            </div>
            {riskSummary && riskSummary.team_alerts.length > 0 && (
              <div className="flex-shrink-0">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Teams on alert</p>
                <div className="flex flex-wrap gap-1.5">
                  {riskSummary.team_alerts.map(a => (
                    <div key={a.specialty} title={a.reason}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${URGENCY_STYLE[a.urgency]}`}>
                      <Wrench size={11}/> {a.label}
                      <span className="opacity-60">· {URGENCY_LABEL[a.urgency]}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Top city actions ─────────────────────────────────────── */}
        {riskSummary && riskSummary.top_actions.length > 0 && (
          <div className="card p-5">
            <h2 className="font-semibold text-slate-800 mb-3 flex items-center gap-2">
              <CheckCircle2 size={16} className="text-blue-500"/>
              What the city should do now
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {riskSummary.top_actions.map((a, i) => (
                <div key={i} className="flex items-start gap-2.5 p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="mt-0.5 flex-shrink-0">
                    {a.priority==="urgent" ? <AlertTriangle size={13} className="text-red-500"/>
                    :a.priority==="high"   ? <Activity size={13} className="text-orange-500"/>
                    :                        <Clock size={13} className="text-amber-500"/>}
                  </span>
                  <div>
                    <p className="text-sm text-slate-700">{a.action}</p>
                    {a.district && (
                      <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1">
                        <MapPin size={10}/> {a.district}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Main 2-col: Map + Detail ─────────────────────────────── */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">

          {/* Left: Leaflet map + active forecasts */}
          <div className="space-y-5">

            {/* Real Leaflet map */}
            <div className="card overflow-hidden">
              <div className="px-4 pt-4 pb-2">
                <h2 className="font-semibold text-slate-800 flex items-center gap-2">
                  <MapPin size={16} className="text-purple-500"/>
                  District Risk Map
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Coloured markers = risk level · Click marker or district name for details
                </p>
              </div>

              <RiskMap districts={riskSummary?.districts_at_risk ?? []} onSelect={setSelected}/>

              {/* Legend */}
              <div className="px-4 py-3 border-t border-slate-100 flex flex-wrap items-center gap-4">
                {(["low","moderate","high","critical"] as RiskLevel[]).map(lvl => (
                  <span key={lvl} className="flex items-center gap-1.5 text-xs text-slate-600">
                    <span className="w-3 h-3 rounded-full" style={{ background: RISK_PALETTE[lvl].hex }}/>
                    {lvl.charAt(0).toUpperCase()+lvl.slice(1)}
                  </span>
                ))}
                {(!riskSummary?.districts_at_risk.length) && (
                  <span className="text-xs text-slate-400 ml-auto">
                    Add forecasts + submit reports with district names to see markers
                  </span>
                )}
              </div>
            </div>

            {/* Active forecast events */}
            <div className="space-y-3">
              <h2 className="font-semibold text-slate-800 flex items-center gap-2">
                <CloudRain size={16} className="text-blue-500"/>
                Active Forecasts
                {activeForecasts.length > 0 && (
                  <span className="px-2 py-0.5 bg-blue-100 text-blue-700 text-xs rounded-full font-medium">
                    {activeForecasts.length}
                  </span>
                )}
              </h2>

              {activeForecasts.length === 0 ? (
                <div className="card p-6 text-center">
                  <Shield size={28} className="mx-auto text-emerald-500 mb-2"/>
                  <p className="font-medium text-slate-700 text-sm">No active weather alerts</p>
                  <p className="text-xs text-slate-400 mt-1">
                    Click "Add Forecast" above to fetch live weather or enter manually
                  </p>
                </div>
              ) : activeForecasts.map(f => {
                const p = RISK_PALETTE[f.severity as RiskLevel];
                const days = Math.round(
                  (new Date(f.end_date+"T12:00:00").getTime() - new Date(f.start_date+"T12:00:00").getTime())
                  / 86400000) + 1;
                return (
                  <div key={f.id} className={`card p-4 border-l-4 ${p.border.replace("border","border-l")}`}>
                    <div className="flex items-start gap-3">
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${p.badge} border ${p.border}`}>
                        {WEATHER_ICONS[f.weather_type] ?? <CloudRain size={14}/>}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold text-slate-900 text-sm">{f.title}</p>
                          <button onClick={() => handleDelete(f.id)}
                            className="text-slate-300 hover:text-red-400 flex-shrink-0 transition-colors" title="Remove">
                            <Trash2 size={14}/>
                          </button>
                        </div>
                        <p className={`text-xs mt-0.5 ${p.text}`}>
                          {WEATHER_LABELS[f.weather_type] ?? f.weather_type} · {f.severity} severity
                        </p>
                        <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-slate-500">
                          <span className="flex items-center gap-1"><Calendar size={10}/>{f.start_date} → {f.end_date}</span>
                          <span className="flex items-center gap-1"><Clock size={10}/>{days} day{days!==1?"s":""}</span>
                          <span className="flex items-center gap-1">
                            <MapPin size={10}/>{f.is_citywide ? "Entire city" : f.affected_districts}
                          </span>
                        </div>
                        {f.description && (
                          <p className="text-xs text-slate-400 mt-1.5 italic line-clamp-2">{f.description}</p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {forecasts.filter(f => !f.is_active).length > 0 && (
                <details className="text-sm text-slate-400">
                  <summary className="cursor-pointer hover:text-slate-600 py-1 list-none flex items-center gap-1">
                    <ChevronDown size={13}/> {forecasts.filter(f=>!f.is_active).length} past forecast(s)
                  </summary>
                  <div className="mt-2 space-y-2">
                    {forecasts.filter(f=>!f.is_active).map(f => (
                      <div key={f.id} className="card p-3 opacity-60 flex items-center justify-between">
                        <span className="text-sm">{f.title} ({f.start_date})</span>
                        <button onClick={() => handleDelete(f.id)} className="hover:text-red-500">
                          <Trash2 size={13}/>
                        </button>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          </div>

          {/* Right: District detail OR instructions + district list */}
          <div>
            {selected ? (
              <DistrictDetail d={selected} onClose={() => setSelected(null)}/>
            ) : (
              <div className="space-y-4 sticky top-6">
                {/* District quick-select list */}
                {(riskSummary?.districts_at_risk ?? []).length > 0 && (
                  <div className="card p-5">
                    <h3 className="font-semibold text-slate-800 mb-3">All Districts</h3>
                    <div className="space-y-2">
                      {riskSummary!.districts_at_risk.map(d => {
                        const p = RISK_PALETTE[d.risk_level];
                        return (
                          <button key={d.district} onClick={() => setSelected(d)}
                            className={`w-full text-left p-3 rounded-xl border-2 transition-all hover:shadow-sm ${p.bg} ${p.border}`}>
                            <div className="flex items-center justify-between mb-1.5">
                              <div className="flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: p.dot }}/>
                                <span className="font-semibold text-slate-900 text-sm">{d.district}</span>
                              </div>
                              <RiskBadge level={d.risk_level}/>
                            </div>
                            <ScoreBar score={d.risk_score} level={d.risk_level}/>
                            <p className={`text-xs mt-1.5 ${p.text} line-clamp-2`}>{d.risk_explanation}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* How scoring works */}
                <div className="card p-5">
                  <h3 className="font-semibold text-slate-800 mb-3 text-sm">How risk scores are calculated</h3>
                  <div className="space-y-3">
                    {[
                      { label:"Base weather risk",   color:"bg-blue-400",   desc:"Flood=80, Storm=70, Heavy Rain=60, Snow=55, Heatwave=40, Drought=25" },
                      { label:"Severity multiplier", color:"bg-purple-400", desc:"Critical doubles the score. High=×1.5, Moderate=×1, Low=×0.5" },
                      { label:"Duration impact",     color:"bg-amber-400",  desc:"+5 per day the event lasts, maximum bonus of +30" },
                      { label:"Multi-event bonus",   color:"bg-red-400",    desc:"+15 when 2 or more weather events hit the same district" },
                    ].map(r => (
                      <div key={r.label} className="flex items-start gap-3">
                        <div className={`w-2.5 h-2.5 rounded-sm mt-1 flex-shrink-0 ${r.color}`}/>
                        <div>
                          <p className="text-xs font-semibold text-slate-800">{r.label}</p>
                          <p className="text-xs text-slate-500 mt-0.5">{r.desc}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className={`mt-4 pt-4 border-t border-slate-100`}>
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                      Risk thresholds
                    </p>
                    {[
                      { level:"low" as RiskLevel,      range:"0–29",   desc:"Standard monitoring" },
                      { level:"moderate" as RiskLevel, range:"30–59",  desc:"Teams on standby" },
                      { level:"high" as RiskLevel,     range:"60–84",  desc:"Proactive deployment" },
                      { level:"critical" as RiskLevel, range:"85–100", desc:"Immediate action required" },
                    ].map(r => (
                      <div key={r.level} className="flex items-center gap-3 py-1.5 border-b border-slate-50 last:border-0">
                        <RiskBadge level={r.level}/>
                        <span className="text-xs font-mono text-slate-400 w-12">{r.range}</span>
                        <span className="text-xs text-slate-600">{r.desc}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom padding */}
        <div className="h-8"/>
      </div>
    </div>
  );
}
