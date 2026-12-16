"use client";

import { useEffect, useRef, useState } from "react";
import type { Circle, CircleMarker, Map as LeafletMap } from "leaflet";
import { LocateFixed, MapPinned } from "lucide-react";
import type { GeographicFormValue } from "@/components/GeographicFields";
import { MAX_SERVICE_RADIUS_KM, MIN_SERVICE_RADIUS_KM } from "@/lib/geographic-validation";
import "leaflet/dist/leaflet.css";
import styles from "./ProfessionalProfile.module.css";

type Layers = { map: LeafletMap; area: Circle; center: CircleMarker };

function frame({ map, area }: Layers) {
  map.invalidateSize({ pan: false });
  map.fitBounds(area.getLatLng().toBounds(area.getRadius() * 2), { padding: [26, 26], animate: false });
}

function RadiusMap({ latitude, longitude, radius }: { latitude: number; longitude: number; radius: number }) {
  const host = useRef<HTMLDivElement>(null);
  const [layers, setLayers] = useState<Layers | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let disposed = false;
    let instance: LeafletMap | undefined;
    void import("leaflet").then(L => {
      if (disposed || !host.current) return;
      const map = L.map(host.current, { scrollWheelZoom: false, zoomSnap: 0.25, attributionControl: false });
      instance = map;
      L.control.attribution({ prefix: false }).addTo(map);
      const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      });
      tiles.on("tileerror", () => setFailed(true));
      tiles.on("tileload", () => setFailed(false));
      tiles.addTo(map);
      const area = L.circle([0, 0], { radius: 0, color: "#a55128", fillOpacity: 0.14, weight: 2 });
      const center = L.circleMarker([0, 0], { color: "#fff", weight: 3, fillColor: "#101f36", fillOpacity: 1, radius: 8 });
      setLayers({ map, area, center });
    }).catch(() => { if (!disposed) setFailed(true); });
    return () => { disposed = true; instance?.remove(); };
  }, []);

  useEffect(() => {
    if (!layers || !host.current) return;
    const { map, center, area } = layers;
    area.setLatLng([latitude, longitude]).setRadius(radius * 1000).addTo(map);
    center.setLatLng([latitude, longitude]).addTo(map);
    frame(layers);
    const observer = new ResizeObserver(() => frame(layers));
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [layers, latitude, longitude, radius]);

  return <div className={styles.map}>
    <div ref={host} className={styles.canvas} role="region" aria-label={`Zone d’intervention de ${radius} km`}/>
    <div className={styles.caption}>
      <strong>Rayon de {radius.toLocaleString("fr-TN")} km</strong>
      <button type="button" disabled={!layers} onClick={() => layers && frame(layers)}><LocateFixed size={15}/>Recentrer</button>
    </div>
    {failed && <small role="status">Fond de carte indisponible. Vous pouvez enregistrer votre zone.</small>}
  </div>;
}

export default function ServiceAreaMap({ value }: { value: GeographicFormValue }) {
  const radius = Number(value.radius);
  const located = Boolean(value.latitude && value.longitude);
  if (!located || !(radius >= MIN_SERVICE_RADIUS_KM && radius <= MAX_SERVICE_RADIUS_KM)) {
    return <div className={styles.placeholder}><MapPinned size={30}/>
      {located ? "Renseignez un rayon entre 1 et 100 km pour afficher la zone." :
        "Sélectionnez un gouvernorat ou utilisez votre position pour visualiser la zone."}
    </div>;
  }
  return <RadiusMap latitude={Number(value.latitude)} longitude={Number(value.longitude)} radius={radius}/>;
}
