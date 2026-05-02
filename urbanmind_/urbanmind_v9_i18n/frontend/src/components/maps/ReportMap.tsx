"use client";
import { useEffect, useRef } from "react";
import { MapPoint } from "@/types";
import { markerColor } from "@/lib/utils";

interface Props {
  points: MapPoint[];
  center?: [number, number];
  zoom?: number;
  height?: string;
  onMarkerClick?: (point: MapPoint) => void;
}

export default function ReportMap({
  points,
  center = [34.0522, -118.2437],
  zoom = 12,
  height = "500px",
  onMarkerClick,
}: Props) {
  const mapRef         = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  // Store callbacks ref so we can update without re-init
  const cbRef          = useRef(onMarkerClick);
  useEffect(() => { cbRef.current = onMarkerClick; }, [onMarkerClick]);

  // ── Build a single marker and attach events ───────────────────────────────
  const addMarker = (L: any, map: any, pt: MapPoint) => {
    const color = markerColor(pt.priority_label);

    const icon = L.divIcon({
      className: "",
      html: `<div style="
        width:14px;height:14px;
        background:${color};
        border:2.5px solid white;
        border-radius:50%;
        box-shadow:0 1px 6px rgba(0,0,0,.35);
        cursor:pointer;
        transition:transform .1s;
      " onmouseenter="this.style.transform='scale(1.4)'"
        onmouseleave="this.style.transform='scale(1)'"
      ></div>`,
      iconSize:   [14, 14],
      iconAnchor: [7, 7],
    });

    // Popup with a real anchor tag — works even without JS onclick
    const popupHtml = `
      <div style="font-family:system-ui;font-size:13px;min-width:180px;line-height:1.5">
        <strong style="font-size:14px">${pt.category_name}</strong><br/>
        <span style="color:#64748b">Status:</span>
          <span style="text-transform:capitalize">${pt.status.replace("_", " ")}</span><br/>
        <span style="color:#64748b">Priority:</span>
          <span style="color:${color};font-weight:700">${pt.priority_label.toUpperCase()}</span>
          &nbsp;<span style="color:#94a3b8;font-size:11px">${pt.priority_score} pts</span><br/>
        <a
          href="/admin/reports/${pt.id}"
          style="
            display:inline-block;
            margin-top:8px;
            padding:4px 12px;
            background:${color};
            color:#fff;
            border-radius:6px;
            text-decoration:none;
            font-weight:600;
            font-size:12px;
            transition:opacity .15s;
          "
          onmouseenter="this.style.opacity='.85'"
          onmouseleave="this.style.opacity='1'"
        >
          View Full Report →
        </a>
      </div>`;

    const marker = L.marker([pt.latitude, pt.longitude], { icon })
      .addTo(map)
      .bindPopup(popupHtml, {
        maxWidth: 240,
        className: "urbanmind-popup",
      });

    // Clicking the marker: open popup AND call sidebar callback
    marker.on("click", () => {
      cbRef.current?.(pt);
      marker.openPopup();
    });

    return marker;
  };

  // ── Initialise map once ───────────────────────────────────────────────────
  useEffect(() => {
    if (typeof window === "undefined" || !mapRef.current) return;
    if (mapInstanceRef.current) return;

    import("leaflet").then((L) => {
      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
        iconUrl:       "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
        shadowUrl:     "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      });

      const map = L.map(mapRef.current!).setView(center, zoom);
      mapInstanceRef.current = map;

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© OpenStreetMap contributors",
      }).addTo(map);

      // Auto-fit bounds if we have points
      if (points.length > 0) {
        const coords = points.map(p => [p.latitude, p.longitude] as [number, number]);
        if (coords.length === 1) {
          map.setView(coords[0], 15);
        } else {
          map.fitBounds(coords as any, { padding: [40, 40] });
        }
        points.forEach(pt => addMarker(L, map, pt));
      }
    });

    return () => {
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
    };
  }, []); // eslint-disable-line

  // ── Refresh markers when points change ───────────────────────────────────
  useEffect(() => {
    if (!mapInstanceRef.current || !points.length) return;
    import("leaflet").then((L) => {
      const map = mapInstanceRef.current;
      // Remove existing markers
      map.eachLayer((layer: any) => {
        if (layer instanceof L.Marker) map.removeLayer(layer);
      });
      points.forEach(pt => addMarker(L, map, pt));
      // Re-fit bounds
      const coords = points.map(p => [p.latitude, p.longitude] as [number, number]);
      if (coords.length === 1) {
        map.setView(coords[0], 15);
      } else {
        map.fitBounds(coords as any, { padding: [40, 40] });
      }
    });
  }, [points]); // eslint-disable-line

  return (
    <>
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
      <style>{`
        .urbanmind-popup .leaflet-popup-content-wrapper {
          border-radius: 10px;
          box-shadow: 0 4px 20px rgba(0,0,0,.18);
          padding: 2px;
        }
        .urbanmind-popup .leaflet-popup-content { margin: 10px 12px; }
        .urbanmind-popup .leaflet-popup-tip-container { margin-top: -1px; }
      `}</style>
      <div ref={mapRef} style={{ height, width: "100%" }} className="rounded-xl z-0" />
    </>
  );
}
