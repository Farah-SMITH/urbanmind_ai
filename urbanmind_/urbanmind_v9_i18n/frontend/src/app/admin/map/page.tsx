"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { reportsApi, getErrorMessage } from "@/lib/api";
import { MapPoint } from "@/types";
import { PageLoader } from "@/components/ui/States";
import { PriorityBadge } from "@/components/ui/Badges";
import { Map, AlertTriangle } from "lucide-react";

const ReportMap = dynamic(() => import("@/components/maps/ReportMap"), {
  ssr: false,
  loading: () => (
    <div className="h-[520px] bg-slate-100 rounded-xl flex items-center justify-center text-slate-400 text-sm">
      Loading map…
    </div>
  ),
});

const LEGEND = [
  { label:"Critical", color:"#ef4444" },
  { label:"High",     color:"#f97316" },
  { label:"Medium",   color:"#eab308" },
  { label:"Low",      color:"#22c55e" },
];

export default function AdminMapPage() {
  const [points,   setPoints]   = useState<MapPoint[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState<string|null>(null);
  const [selected, setSelected] = useState<MapPoint|null>(null);

  const load = async () => {
    setError(null);
    setLoading(true);
    try {
      const data = await reportsApi.mapPoints();
      setPoints(data);
    } catch (err) {
      setError(getErrorMessage(err, "Failed to load map data"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []); // eslint-disable-line

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Issue Map</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {loading ? "Loading…" : `${points.length} geo-tagged report${points.length !== 1 ? "s" : ""}`}
          </p>
        </div>
        <div className="flex items-center gap-4">
          {LEGEND.map(l => (
            <div key={l.label} className="flex items-center gap-1.5 text-sm text-slate-600">
              <div className="w-3 h-3 rounded-full" style={{ backgroundColor: l.color }}/>
              {l.label}
            </div>
          ))}
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <div className="card p-4 bg-red-50 border-red-200 flex items-start gap-3">
          <AlertTriangle size={16} className="text-red-500 flex-shrink-0 mt-0.5"/>
          <div className="flex-1">
            <p className="text-sm font-semibold text-red-700">Could not load map data</p>
            <p className="text-xs text-red-600 mt-0.5">{error}</p>
          </div>
          <button onClick={load} className="text-xs text-red-600 underline hover:no-underline flex-shrink-0">
            Retry
          </button>
        </div>
      )}

      {/* Stats strip */}
      {!loading && !error && (
        <div className="grid grid-cols-4 gap-3">
          {LEGEND.map(l => {
            const count = points.filter(p => p.priority_label === l.label.toLowerCase()).length;
            return (
              <div key={l.label} className="card p-3 flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg flex items-center justify-center"
                  style={{ backgroundColor: `${l.color}20` }}>
                  <div className="w-3 h-3 rounded-full" style={{ backgroundColor: l.color }}/>
                </div>
                <div>
                  <p className="font-bold text-slate-900">{count}</p>
                  <p className="text-xs text-slate-500">{l.label}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Map panel */}
        <div className="lg:col-span-2">
          {loading ? (
            <div className="card flex items-center justify-center h-96"><PageLoader /></div>
          ) : error ? (
            <div className="card flex flex-col items-center justify-center h-96 text-slate-400">
              <AlertTriangle size={40} className="mb-3 opacity-40"/>
              <p className="text-sm">Map unavailable</p>
              <button onClick={load} className="mt-2 text-sm text-blue-600 hover:underline">Try again</button>
            </div>
          ) : points.length === 0 ? (
            <div className="card flex flex-col items-center justify-center h-96 text-slate-400">
              <Map size={40} className="mb-3 opacity-40"/>
              <p className="text-sm font-medium">No geo-tagged reports yet</p>
              <p className="text-xs mt-1 text-slate-300 text-center max-w-48">
                Reports need latitude/longitude to appear here.
                Encourage citizens to select a map location when submitting.
              </p>
            </div>
          ) : (
            <ReportMap points={points} height="520px" onMarkerClick={setSelected}/>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-3">
          <h3 className="font-semibold text-slate-800">
            {selected ? "Selected Report" : "Click a marker to inspect"}
          </h3>

          {selected ? (
            <div className="card p-4 space-y-3">
              <PriorityBadge priority={selected.priority_label}/>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500">Category</span>
                  <span className="font-medium text-slate-800">{selected.category_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Status</span>
                  <span className="text-slate-700 capitalize">{selected.status.replace("_"," ")}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Score</span>
                  <span className="font-mono font-bold text-slate-900">{selected.priority_score}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Coordinates</span>
                  <span className="font-mono text-xs text-slate-500">
                    {selected.latitude.toFixed(4)}, {selected.longitude.toFixed(4)}
                  </span>
                </div>
              </div>
              <a href={`/admin/reports/${selected.id}`}
                className="btn-primary w-full block text-center text-sm">
                View Full Report
              </a>
            </div>
          ) : (
            <div className="card p-6 text-center text-slate-400">
              <Map size={32} className="mx-auto mb-2 opacity-40"/>
              <p className="text-sm">No marker selected</p>
            </div>
          )}

          {/* Pinned list */}
          {points.length > 0 && (
            <div className="card overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  All Pinned Reports ({points.length})
                </p>
              </div>
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {points.map(p => (
                  <button key={p.id} onClick={() => setSelected(p)}
                    className={`w-full text-left px-4 py-2.5 text-sm hover:bg-slate-50 transition-colors ${
                      selected?.id === p.id ? "bg-blue-50" : ""
                    }`}>
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-800 truncate">{p.category_name}</span>
                      <PriorityBadge priority={p.priority_label}/>
                    </div>
                    <p className="text-xs text-slate-400 capitalize mt-0.5">
                      {p.status.replace("_"," ")} · {p.priority_score} pts
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
