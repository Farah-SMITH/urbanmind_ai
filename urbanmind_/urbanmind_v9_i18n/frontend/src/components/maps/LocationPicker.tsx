"use client";
/**
 * LocationPicker — fully bidirectional map + address search.
 *
 * HOW IT WORKS
 * ─────────────
 * • The map div is rendered immediately with a stable ref.
 * • Leaflet is imported dynamically (SSR-safe) and stored in a module-level
 *   cache so the same import is reused across React Strict Mode double-mounts.
 * • The map instance itself is also stored in a module-level WeakMap keyed
 *   on the DOM node — this is the only reliable way to survive React 18
 *   StrictMode double-mount and Next.js HMR without the
 *   "Map container is already initialized" error.
 *
 * SYNC CONTRACT
 * ─────────────
 * • User clicks map  →  reverse-geocode  →  calls onChange(lat,lng,addr,bor)
 * • User searches address  →  forward-geocode  →  moves marker  →  onChange
 * • Parent changes lat/lng (e.g. form reset)  →  marker moves via effect
 */

import { useEffect, useRef, useState } from "react";
import { Search, Loader2, MapPin, X } from "lucide-react";

// ── module-level caches (survive HMR + StrictMode double-mount) ──────────────
let _leafletPromise: Promise<any> | null = null;
const _mapCache = new Map<HTMLElement, any>();   // DOM node → L.Map instance
const _markerCache = new Map<HTMLElement, any>(); // DOM node → L.Marker instance

function getLeaflet(): Promise<any> {
  if (!_leafletPromise) {
    _leafletPromise = import("leaflet").then((L) => {
      // Fix default icon URLs (Webpack asset fingerprinting breaks them)
      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
        iconUrl:       "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
        shadowUrl:     "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      });
      return L;
    });
  }
  return _leafletPromise;
}

// ── geocoding helpers ─────────────────────────────────────────────────────────
async function reverseGeocode(lat: number, lng: number) {
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`,
      { headers: { "Accept-Language": "en" } }
    );
    const d = await r.json();
    const a = d.address || {};
    const road = a.road || a.pedestrian || a.footway || a.path || "";
    const num  = a.house_number || "";
    const addr = [num, road].filter(Boolean).join(" ") || d.display_name?.split(",")[0] || "";
    const bor  = a.suburb || a.neighbourhood || a.quarter || a.city_district ||
                 a.county || a.city || a.town || a.village || "";
    return { address: addr, borough: bor };
  } catch {
    return { address: "", borough: "" };
  }
}

async function forwardGeocode(query: string) {
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`,
      { headers: { "Accept-Language": "en" } }
    );
    const d = await r.json();
    if (!d.length) return null;
    return { lat: parseFloat(d[0].lat), lng: parseFloat(d[0].lon) };
  } catch {
    return null;
  }
}

// ── helpers to move/create the cached marker ─────────────────────────────────
function setMarker(node: HTMLElement, L: any, map: any, lat: number, lng: number) {
  const existing = _markerCache.get(node);
  if (existing) {
    existing.setLatLng([lat, lng]);
  } else {
    const m = L.marker([lat, lng]).addTo(map);
    _markerCache.set(node, m);
  }
  map.setView([lat, lng], Math.max(map.getZoom(), 15), { animate: true });
}

// ── Props ─────────────────────────────────────────────────────────────────────
interface Props {
  lat: number | null;
  lng: number | null;
  address: string;
  borough: string;
  onChange: (lat: number, lng: number, address: string, borough: string) => void;
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function LocationPicker({ lat, lng, address, borough, onChange }: Props) {
  const divRef        = useRef<HTMLDivElement>(null);
  const onChangeRef   = useRef(onChange);         // stable ref so effects don't re-run
  onChangeRef.current = onChange;

  const [searchVal,   setSearchVal]   = useState(address || "");
  const [searching,   setSearching]   = useState(false);
  const [searchError, setSearchError] = useState("");

  // ── Initialize map once ────────────────────────────────────────────────────
  useEffect(() => {
    const node = divRef.current;
    if (!node) return;

    // Already initialised for this DOM node?
    if (_mapCache.has(node)) return;

    getLeaflet().then((L) => {
      // Double-check after the async gap
      if (_mapCache.has(node)) return;
      if ((node as any)._leaflet_id) {
        // Leaflet already attached externally — just read it back
        return;
      }

      const center: [number, number] = lat && lng ? [lat, lng] : [34.0522, -118.2437];
      const zoom = lat && lng ? 15 : 12;

      const map = L.map(node, { zoomControl: true }).setView(center, zoom);
      _mapCache.set(node, map);

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© OpenStreetMap contributors",
      }).addTo(map);

      // Place initial marker
      if (lat && lng) {
        setMarker(node, L, map, lat, lng);
      }

      // Map click handler
      map.on("click", async (e: any) => {
        const { lat: cLat, lng: cLng } = e.latlng;
        const geo = await reverseGeocode(cLat, cLng);
        setMarker(node, L, map, cLat, cLng);
        onChangeRef.current(cLat, cLng, geo.address, geo.borough);
        setSearchVal(geo.address || `${cLat.toFixed(5)}, ${cLng.toFixed(5)}`);
        setSearchError("");
      });
    });

    // Cleanup: remove map when the component unmounts
    return () => {
      const map    = _mapCache.get(node);
      const marker = _markerCache.get(node);
      if (marker) { try { marker.remove(); } catch {} }
      if (map)    { try { map.remove();   } catch {} }
      _mapCache.delete(node);
      _markerCache.delete(node);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Sync marker when parent coords change ──────────────────────────────────
  useEffect(() => {
    const node = divRef.current;
    if (!node || !lat || !lng) return;

    getLeaflet().then((L) => {
      const map = _mapCache.get(node);
      if (!map) return;
      setMarker(node, L, map, lat, lng);
    });
  }, [lat, lng]);

  // ── Search handler ─────────────────────────────────────────────────────────
  const handleSearch = async () => {
    const q = searchVal.trim();
    if (!q) return;

    setSearching(true);
    setSearchError("");

    const result = await forwardGeocode(q);
    setSearching(false);

    if (!result) {
      setSearchError("Address not found. Try adding a city or country.");
      return;
    }

    const node = divRef.current;
    if (node) {
      getLeaflet().then((L) => {
        const map = _mapCache.get(node);
        if (map) setMarker(node, L, map, result.lat, result.lng);
      });
    }

    // Reverse-geocode the resolved point to get a clean address
    const geo = await reverseGeocode(result.lat, result.lng);
    const finalAddr = geo.address || q;
    setSearchVal(finalAddr);
    onChangeRef.current(result.lat, result.lng, finalAddr, geo.borough);
  };

  const clearSearch = () => { setSearchVal(""); setSearchError(""); };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <>
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />

      <div className="space-y-2">
        {/* Search bar */}
        <div className="flex gap-2">
          <div className="relative flex-1">
            <input
              className="input pr-8"
              placeholder="Type an address to move the map, or click directly on the map…"
              value={searchVal}
              onChange={(e) => { setSearchVal(e.target.value); setSearchError(""); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleSearch(); } }}
            />
            {searchVal && (
              <button
                type="button"
                onClick={clearSearch}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={handleSearch}
            disabled={searching || !searchVal.trim()}
            className="btn-secondary flex items-center gap-1.5 px-3 flex-shrink-0"
          >
            {searching ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
            {searching ? "Searching…" : "Find"}
          </button>
        </div>

        {searchError && (
          <p className="text-xs text-red-600 flex items-center gap-1">
            <span>⚠</span> {searchError}
          </p>
        )}

        {/* Map container */}
        <div className="rounded-xl overflow-hidden border border-slate-200 shadow-sm">
          <div ref={divRef} style={{ height: "300px", width: "100%" }} />
          <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center gap-1.5 text-xs text-slate-500">
            <MapPin size={12} className="text-slate-400 flex-shrink-0" />
            {lat && lng
              ? <span className="font-mono">{lat.toFixed(5)}, {lng.toFixed(5)}{borough ? <> &nbsp;·&nbsp; {borough}</> : null}</span>
              : <span>No location selected — type an address above or click the map</span>
            }
          </div>
        </div>
      </div>
    </>
  );
}
