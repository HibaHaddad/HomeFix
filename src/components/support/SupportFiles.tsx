import { useCallback, useState } from "react";
import { FileText, UploadCloud, X } from "lucide-react";
import { SUPPORT_FILE_LIMIT, SUPPORT_TOTAL_LIMIT } from "@/lib/support-complaints";
import hub from "./CareHub.module.css";

type Props = {
  files: File[];
  onChange: (files: File[]) => void;
  disabled: boolean;
  error: string;
  setError: (message: string) => void;
};

function Thumbnail({ file }: { file: File }) {
  const preview = useCallback((node: HTMLImageElement | null) => {
    if (!node) return;
    const url = URL.createObjectURL(file);
    node.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  // Local blob URLs do not need server image optimisation.
  // eslint-disable-next-line @next/next/no-img-element
  return <img alt="" ref={preview}/>;
}

export default function SupportFiles({ files, onChange, disabled, error, setError }: Props) {
  const [dragging, setDragging] = useState(false);
  function add(selection: FileList | null) {
    if (disabled || !selection?.length) return;
    const next = [...files, ...Array.from(selection)];
    if (next.some(file => !file.size || !/\.(pdf|jpe?g|png)$/i.test(file.name))) {
      setError("Choisissez des fichiers PDF, JPG ou PNG non vides.");
      return;
    }
    if (next.length > 3 || next.some(file => file.size > SUPPORT_FILE_LIMIT) ||
      next.reduce((total, file) => total + file.size, 0) > SUPPORT_TOTAL_LIMIT) {
      setError("Joignez au maximum 3 fichiers de 5 Mo chacun, pour un total de 10 Mo.");
      return;
    }
    setError("");
    onChange(next);
  }
  return <div className={hub.files}>
    <label data-dragging={dragging}
      onDragOver={event => { event.preventDefault(); if (!disabled) setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => { event.preventDefault(); setDragging(false); add(event.dataTransfer.files); }}>
      <UploadCloud size={22}/>
      <span>Pièces jointes <small>(facultatif)</small></span>
      Glissez vos fichiers ici ou cliquez pour les choisir
      <small>PDF, JPG ou PNG · 3 fichiers maximum · 5 Mo par fichier, 10 Mo au total.</small>
      <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png" aria-label="Pièces jointes"
        onChange={event => { add(event.currentTarget.files); event.currentTarget.value = ""; }}/>
    </label>
    {error && <p role="alert">{error}</p>}
    {files.map((file, index) => <div key={index} className={hub.file}>
      {/\.pdf$/i.test(file.name) ? <FileText size={22}/> : <Thumbnail file={file}/>}
      <span>{file.name} <small>({Math.ceil(file.size / 1024)} Ko)</small></span>
      <button type="button" aria-label={`Retirer ${file.name}`} onClick={() => {
        setError("");
        onChange(files.filter((_, i) => i !== index));
      }}><X size={16}/></button>
    </div>)}
  </div>;
}
