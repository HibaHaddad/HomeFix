"use client";

import { useEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { tunisianGovernorates } from "@/lib/directory-filters";
import { governorateCenter } from "@/lib/governorate-centers";
import { reverseGeocodeGovernorate } from "@/lib/reverse-geocode";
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
  governorate?: { value: string; onChange: (value: string) => void };
};

export default function GeographicFields({
  value,
  onChange,
  professional = false,
  required = false,
  disabled = false,
  showManualCoordinates = true,
  governorate,
}: Props) {

  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");
  const [wasDisabled, setWasDisabled] = useState(disabled);

  if (disabled !== wasDisabled) {
    setWasDisabled(disabled);
    if (disabled) setLocating(false);
  }

  const requestVersion = useRef(0);
  const latestValue = useRef(value);

  useEffect(() => {
    latestValue.current = value;
  }, [value]);

  useEffect(() => {
    if (disabled) requestVersion.current += 1;
  }, [disabled]);

  useEffect(() => {
    return () => {
      requestVersion.current += 1;
    };
  }, []);

  function cancelLocationRequest() {
    requestVersion.current++;
    setLocating(false);
    setError("");
  }

  function update(next: GeographicFormValue) {
    cancelLocationRequest();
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
      async (position) => {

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

        if (governorate) {
          try {
            const detected = await reverseGeocodeGovernorate(position.coords.latitude, position.coords.longitude);
            if (version === requestVersion.current) governorate.onChange(detected);
          } catch (failure) {
            if (version !== requestVersion.current) return;
            setError(failure instanceof Error && failure.name === "Error"
              ? failure.message
              : "Le gouvernorat n’a pas pu être détecté. Choisissez-le dans la liste.");
          }
        }

        if (version === requestVersion.current) setLocating(false);
      },

      (failure) => {

        if (version !== requestVersion.current) return;

        setLocating(false);

        if (failure.code === 1) {
          setError(governorate
            ? "Autorisation GPS refusée. Vous pouvez choisir votre gouvernorat dans la liste."
            : showManualCoordinates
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

  const hasCoordinates = Boolean(value.latitude && value.longitude);
  const hasValues = Boolean(
    value.latitude ||
    value.longitude ||
    (professional && value.radius)
  );
  const reference = governorateCenter(governorate?.value ?? "");
  const usesReference = reference && (!hasCoordinates || (
    Number(value.latitude) === Number(reference.latitude) && Number(value.longitude) === Number(reference.longitude)
  ));
  const radiusAvailable = !governorate || hasCoordinates || Boolean(reference);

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
        {governorate
          ? "Choisissez un gouvernorat pour centrer le rayon sur son chef-lieu, ou utilisez votre position exacte."
          : required
          ? "La localisation est nécessaire pour rechercher les professionnels proches de votre intervention."
          : "Ces informations sont facultatives et servent notamment au calcul des distances."}
      </small>

      <button
        type="button"
        className={`cx-btn${professional ? ` ${styles.professionalLocate}` : ""}`}
        disabled={disabled || locating}
        onClick={locate}
      >
        <MapPin size={16} aria-hidden="true" />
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
        <small role="status">{!locating && (usesReference
          ? <>Centre du rayon : {governorate?.value} (chef-lieu). <a href="https://www.geonames.org/TN/administrative-division-tunisia.html" target="_blank" rel="noreferrer">GeoNames</a></>
          : hasCoordinates ? governorate ? "Position GPS renseignée." : "Position actuelle détectée." : "")}</small>
      )}

      {governorate && (
        <label className={styles.field}>
          <span>Gouvernorat d’intervention</span>
          <select required value={governorate.value} disabled={disabled} onChange={(event) => {
            const selected = event.target.value;
            const center = governorateCenter(selected);
            if (center) update({ ...center, radius: value.radius || "15" });
            else cancelLocationRequest();
            governorate.onChange(selected);
          }}>
            <option value="" disabled>Choisir un gouvernorat</option>
            {governorate.value && !tunisianGovernorates.some((name) => name === governorate.value) && (
              <option value={governorate.value}>{governorate.value} (valeur actuelle)</option>
            )}
            {tunisianGovernorates.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
      )}

      {professional && (
        <label className={styles.field}>
          <span>Rayon d’intervention (km)</span>
          <input
            type="number"
            min="1"
            max="100"
            step="any"
            value={radiusAvailable ? value.radius : ""}
            disabled={disabled || !radiusAvailable}
            required={radiusAvailable && (required || hasValues)}
            placeholder="Ex. 15"
            onChange={(event) =>
              update({
                ...value,
                ...(!hasCoordinates && reference ? reference : {}),
                radius: event.target.value,
              })
            }
          />
          {!radiusAvailable && <small>Choisissez un gouvernorat ou utilisez votre position GPS pour activer le rayon d’intervention.</small>}
        </label>
      )}

      {hasValues && (!governorate || hasCoordinates) && (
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
