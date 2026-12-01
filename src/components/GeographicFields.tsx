"use client";

import { useEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import styles from "./GeographicFields.module.css";

export type GeographicFormValue = {
  latitude: string;
  longitude: string;
  radius: string;
};

type Props = {
  value: GeographicFormValue;
  onChange: (value: GeographicFormValue) => void;
  professional?: boolean;
  required?: boolean;
  disabled?: boolean;
  showManualCoordinates?: boolean;
};

export default function GeographicFields({
  value,
  onChange,
  professional = false,
  required = false,
  disabled = false,
  showManualCoordinates = true,
}: Props) {

  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");

  const requestVersion = useRef(0);
  const latestValue = useRef(value);

  useEffect(() => {
    latestValue.current = value;
  }, [value]);

  useEffect(() => {
    if (disabled) {
      requestVersion.current++;
      setLocating(false);
    }
  }, [disabled]);

  useEffect(() => {
    return () => {
      requestVersion.current++;
    };
  }, []);

  function update(next: GeographicFormValue) {
    requestVersion.current++;
    setLocating(false);
    setError("");
    latestValue.current = next;
    onChange(next);
  }

  function locate() {

    if (disabled || locating) return;

    setError("");

    if (!navigator.geolocation) {
      setError("La géolocalisation n’est pas disponible.");
      return;
    }

    const version = ++requestVersion.current;

    setLocating(true);

    navigator.geolocation.getCurrentPosition(
      (position) => {

        if (version !== requestVersion.current) return;

        const current = latestValue.current;

        const next = {
          latitude: position.coords.latitude.toFixed(6),
          longitude: position.coords.longitude.toFixed(6),
          radius: professional
            ? current.radius || "15"
            : "",
        };

        latestValue.current = next;

        onChange(next);

        setLocating(false);
      },

      (failure) => {

        if (version !== requestVersion.current) return;

        setLocating(false);

        if (failure.code === 1) {
          setError(showManualCoordinates
            ? "Autorisation GPS refusée. Vous pouvez saisir les coordonnées manuellement."
            : "Autorisez la géolocalisation dans votre navigateur, puis réessayez.");
        } else if (failure.code === 3) {
          setError("La localisation a pris trop de temps. Réessayez.");
        } else {
          setError("Impossible de déterminer votre position.");
        }
      },

      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );
  }

  const hasValues = Boolean(
    value.latitude ||
    value.longitude ||
    (professional && value.radius)
  );

  return (
    <div
      className={`pro-field-wide ${styles.container}`}
    >
      <strong>
        {professional
          ? "Zone géographique d’intervention"
          : "Localisation de l’intervention"}
      </strong>

      <small>
        {professional
          ? "Indiquez le centre de votre zone de service, pas nécessairement votre domicile."
          : "Indiquez le lieu réel de l’intervention. Utilisez le GPS uniquement si vous êtes sur place."}
      </small>

      <small>
        {required
          ? "La localisation est nécessaire pour rechercher les professionnels proches de votre intervention."
          : "Ces informations sont facultatives et servent notamment au calcul des distances."}
      </small>

      <button
        type="button"
        className="cx-btn"
        disabled={disabled || locating}
        onClick={locate}
      >
        <MapPin size={16} />
        {locating
          ? "Localisation en cours…"
          : "Utiliser ma position actuelle"}
      </button>

      {showManualCoordinates ? (
        <div className={styles.coordinates}>
          <label className={styles.field}>
            <span>Latitude</span>
            <input
              type="number"
              min="-90"
              max="90"
              step="any"
              value={value.latitude}
              disabled={disabled}
              required={required || hasValues}
              placeholder="Ex. 36.8065"
              onChange={(event) =>
                update({
                  ...value,
                  latitude: event.target.value,
                })
              }
            />
          </label>

          <label className={styles.field}>
            <span>Longitude</span>
            <input
              type="number"
              min="-180"
              max="180"
              step="any"
              value={value.longitude}
              disabled={disabled}
              required={required || hasValues}
              placeholder="Ex. 10.1815"
              onChange={(event) =>
                update({
                  ...value,
                  longitude: event.target.value,
                })
              }
            />
          </label>
        </div>
      ) : (
        <small role="status">{value.latitude && value.longitude ? "Position actuelle détectée." : ""}</small>
      )}

      {professional && (
        <label className={styles.field}>
          <span>Rayon d’intervention (km)</span>
          <input
            type="number"
            min="1"
            max="100"
            step="any"
            value={value.radius}
            disabled={disabled}
            required={required || hasValues}
            placeholder="Ex. 15"
            onChange={(event) =>
              update({
                ...value,
                radius: event.target.value,
              })
            }
          />
        </label>
      )}

      {hasValues && (
        <button
          type="button"
          className="cx-text-btn"
          disabled={disabled}
          onClick={() =>
            update({
              latitude: "",
              longitude: "",
              radius: "",
            })
          }
        >
          Supprimer la localisation
        </button>
      )}

      {error && (
        <p className="cx-feedback is-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
