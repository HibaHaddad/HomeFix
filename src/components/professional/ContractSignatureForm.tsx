"use client";

import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import { ArrowRight, Eraser, PenLine } from "lucide-react";
import { useRouter } from "next/navigation";
import { contractConsent, validateContractDrawing, type ContractDrawing } from "@/lib/professional-contracts";
import styles from "./ProfessionalContracts.module.css";

export default function ContractSignatureForm({ versionId, required }: { versionId: number; required: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<ContractDrawing>([]);
  const pointer = useRef<number | null>(null);
  const [ink, setInk] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  function render() {
    const board = canvas.current;
    const ctx = board?.getContext("2d");
    if (!board || !ctx) return;
    ctx.clearRect(0, 0, board.width, board.height);
    ctx.strokeStyle = "#126450";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const stroke of strokes.current) {
      ctx.beginPath();
      ctx.moveTo(stroke[0][0] * board.width, stroke[0][1] * board.height);
      for (const [x, y] of stroke.slice(1)) ctx.lineTo(x * board.width, y * board.height);
      ctx.stroke();
    }
  }

  useEffect(() => { render(); }, []);

  function position(event: PointerEvent<HTMLCanvasElement>): [number, number] {
    const box = event.currentTarget.getBoundingClientRect();
    const normalize = (value: number) => Math.round(Math.max(0, Math.min(1, value)) * 10000) / 10000;
    return [normalize((event.clientX - box.left) / box.width), normalize((event.clientY - box.top) / box.height)];
  }
  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (busy || pointer.current !== null || event.button !== 0 || strokes.current.length >= 100) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = event.pointerId;
    strokes.current.push([position(event)]);
    setError("");
  }
  function move(event: PointerEvent<HTMLCanvasElement>) {
    if (pointer.current !== event.pointerId) return;
    if (strokes.current.reduce((total, stroke) => total + stroke.length, 0) >= 2500) return;
    const stroke = strokes.current[strokes.current.length - 1];
    stroke.push(position(event));
    setInk(true);
    render();
  }
  function end(event: PointerEvent<HTMLCanvasElement>) {
    if (pointer.current === event.pointerId) pointer.current = null;
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !accepted) return;
    setBusy(true); setError("");
    try {
      const drawing = validateContractDrawing(strokes.current);
      const response = await fetch("/api/professionnel/contrats/signature", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ versionId, accepted, drawing }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Signature indisponible.");
      if (required) router.replace("/professionnel/contrats");
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Signature indisponible.");
    }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className={`${styles.panel} ${styles.signature}`} aria-labelledby="contract-signature-title">
      <div className={styles.sectionHeading}>
        <span className={styles.iconTile}><PenLine size={19} aria-hidden="true"/></span>
        <h2 id="contract-signature-title">Votre signature</h2>
      </div>
      <p id="contract-signature-instructions">Dessinez votre signature avec la souris, le stylet ou le doigt.</p>
      <div className={styles.signatureBoard}>
        <span className={styles.signatureGuide} aria-hidden="true"/>
        <canvas ref={canvas} width={900} height={330} className={styles.canvas}
          aria-label="Zone de signature dessinée" aria-describedby="contract-signature-instructions"
          onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}/>
      </div>
      <div className={styles.signatureTools}>
        <button type="button" className={styles.clear} disabled={busy || !ink} onClick={() => {
          strokes.current = []; setInk(false); setError(""); render();
        }}><Eraser size={16} aria-hidden="true"/>Effacer</button>
      </div>
      <label className={styles.consent}>
        <input type="checkbox" required checked={accepted} disabled={busy} onChange={event => setAccepted(event.target.checked)}/>
        <span>{contractConsent}</span>
      </label>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <button type="submit" className={styles.primary} disabled={busy || !accepted || !ink}>
        {busy ? "Enregistrement…" : "Signer mon contrat"}
        <ArrowRight size={17} aria-hidden="true"/>
      </button>
    </form>
  );
}
