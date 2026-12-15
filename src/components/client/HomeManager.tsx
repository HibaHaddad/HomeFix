"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowUpRight, Bell, CalendarCheck, CalendarPlus, CheckCircle2, Droplets, Flame,
  Hammer, History, House, Leaf, LoaderCircle, LockKeyhole, PaintRoller, Plug,
  Plus, Shapes, Snowflake, Sparkles, Wrench, X, Zap, type LucideIcon,
} from "lucide-react";
import type { WorkspaceData } from "@/app/lib/client-workspace";
import { tunisDay } from "@/lib/availability";
import { statusLabels } from "@/lib/client-domain";
import { normalizeCategoryName, type CategoryIconName } from "@/lib/service-categories";
import WorkspaceForm, { workspaceAction } from "./WorkspaceForm";
import styles from "./HomeManager.module.css";

type Props = Pick<WorkspaceData, "equipment" | "categories" | "requests"> & {
  now: number;
  info: { title: string; description: string; eyebrow: string };
};
type Equipment = Props["equipment"][number];
const icons: Record<CategoryIconName, LucideIcon> = {
  wrench: Wrench, droplets: Droplets, zap: Zap, snowflake: Snowflake, flame: Flame,
  key: LockKeyhole, hammer: Hammer, paintbrush: PaintRoller, sparkles: Sparkles,
  plug: Plug, leaf: Leaf, shapes: Shapes,
};
const date = new Intl.DateTimeFormat("fr-TN", { timeZone: "Africa/Tunis", dateStyle: "medium" });
const repeatLabel = (months: number) => months === 1 ? "Tous les mois" : `Tous les ${months} mois`;

function HomeDialog({ equipment, categories, onClose, onSaved }: {
  equipment: Equipment | null;
  categories: Props["categories"];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const firstField = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  useEffect(() => {
    dialog.current?.showModal();
    firstField.current?.focus();
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      if (equipment) await workspaceAction("reminder.create", { ...fields, equipmentId: equipment.id });
      else await workspaceAction("equipment.create", fields);
      dialog.current?.close();
      onSaved(equipment ? `Rappel créé pour « ${equipment.name} ».` : "Équipement enregistré.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enregistrement impossible. Réessayez.");
      setBusy(false);
    }
  }

  return <dialog ref={dialog} aria-labelledby="home-dialog-title" className={`flow-dialog ${styles.dialog}`}
    onClose={onClose} onCancel={event => { if (busy) event.preventDefault(); }}>
    <div className={styles.dialogTitle}>
      <span>{equipment ? <CalendarPlus size={20}/> : <House size={20}/>}</span>
      <h2 id="home-dialog-title">{equipment ? "Programmer un entretien" : "Ajouter un équipement"}</h2>
      <button type="button" aria-label="Fermer" disabled={busy} onClick={() => dialog.current?.close()}><X size={19}/></button>
    </div>
    <form onSubmit={save} aria-busy={busy}>
      <fieldset disabled={busy}>
        {equipment ? <>
          <p className={styles.selected}>{equipment.name}</p>
          <label>Entretien<input ref={firstField} name="title" required minLength={3} maxLength={120}/></label>
          <div className={styles.fields}>
            <label>Date<input type="date" name="dueAt" required/></label>
            <label>Répétition<select name="intervalMonths">
              <option value="">Une seule fois</option>
              {[1, 3, 6, 12, 24].map(n => <option key={n} value={n}>{repeatLabel(n)}</option>)}
            </select></label>
          </div>
        </> : <>
          <label>Nom de l’équipement<input ref={firstField} name="name" required minLength={2} maxLength={120} placeholder="Climatiseur du salon"/></label>
          <div className={styles.fields}>
            <label>Catégorie<select name="category" required>
              {categories.map(category => <option key={category.id} value={category.name}>{category.name}</option>)}
            </select></label>
            <label>Marque / modèle<input name="brand" maxLength={120}/></label>
          </div>
          <label>Notes<textarea name="notes" rows={3} maxLength={1000}/></label>
        </>}
      </fieldset>
      {!equipment && !categories.length && <p role="alert">Aucune catégorie disponible pour le moment.</p>}
      {error && <p role="alert">{error}</p>}
      <div className={styles.buttons}>
        <button type="button" className={styles.cancel} disabled={busy} onClick={() => dialog.current?.close()}>Annuler</button>
        <button type="submit" className={styles.primary} disabled={busy || (!equipment && !categories.length)}>
          {busy && <LoaderCircle size={16} className="cx-spin"/>}
          {busy ? "Enregistrement…" : equipment ? "Créer le rappel" : "Enregistrer l’équipement"}
        </button>
      </div>
    </form>
  </dialog>;
}

export default function HomeManager({ equipment, categories, requests, now, info }: Props) {
  // undefined closes the dialog, null opens equipment creation, an item opens its reminder form.
  const [dialogItem, setDialogItem] = useState<Equipment | null>();
  const [notice, setNotice] = useState("");
  const today = tunisDay(new Date(now));
  const weekEnd = tunisDay(new Date(now + 7 * 86400000));
  const items = equipment.map(item => ({
    item, reminders: item.reminders.filter(r => !r.completedAt).sort((a,b) => Date.parse(a.dueAt) - Date.parse(b.dueAt)),
  }));
  const reminders = items.flatMap(item => item.reminders);
  const stats = [
    { label: "Équipements enregistrés", value: items.length, icon: House },
    { label: "Entretiens programmés", value: reminders.length, icon: CalendarCheck },
    { label: "Prochains rappels", note: "Sous 7 jours", icon: Bell, value: reminders.filter(r => {
      const day = tunisDay(r.dueAt);
      return day >= today && day < weekEnd;
    }).length },
  ];
  function open(item: Equipment | null) {
    setNotice("");
    setDialogItem(item);
  }

  return <div className={styles.home}>
    <header className={styles.hero}>
      <div><span>{info.eyebrow}</span><h1>{info.title}</h1><p>{info.description}</p></div>
      <button type="button" className={styles.primary} aria-haspopup="dialog" onClick={() => open(null)}>
        <Plus size={18}/>Ajouter un équipement
      </button>
    </header>
    <dl className={styles.stats}>
      {stats.map(({ label, note, icon: Icon, value }) => <div key={label}>
        <dt><Icon size={18}/><span>{label}{note && <small>{note}</small>}</span></dt>
        <dd>{value}</dd>
      </div>)}
    </dl>
    <div role="status">{notice && <p className={styles.notice}><CheckCircle2 size={16}/>{notice}</p>}</div>
    {items.length ? <section className={styles.list} aria-label="Équipements de mon logement">
      {items.map(({ item, reminders }) => {
        const category = categories.find(c => c.id === item.categoryId) ||
          categories.find(c => normalizeCategoryName(c.name) === normalizeCategoryName(item.category));
        const Icon = category && Object.hasOwn(icons, category.icon) ? icons[category.icon as CategoryIconName] : Wrench;
        const history = requests.filter(r => r.equipmentId === item.id);
        return <article id={`equipement-${item.id}`} key={item.id} className={styles.card}>
          <div className={styles.identity}>
            <span className={styles.icon}><Icon size={22}/></span>
            <div><span>{item.category}</span><h2>{item.name}</h2>
              {item.brand && <p>{item.brand}</p>}
              {item.notes && <p className={styles.notes}>{item.notes}</p>}
            </div>
          </div>
          <div className={styles.maintenance}>
            <h3><CalendarCheck size={15}/>Entretiens à faire</h3>
            {reminders.length ? <ul>{reminders.map(r => {
              const late = tunisDay(r.dueAt) < today;
              return <li key={r.id}>
                <div><strong>{r.title}</strong>
                  <time dateTime={r.dueAt} data-late={late}>{late && "En retard · "}{date.format(new Date(r.dueAt))}</time>
                  {r.intervalMonths && <small>{repeatLabel(r.intervalMonths)}</small>}
                </div>
                <WorkspaceForm action="reminder.complete" values={{ reminderId: r.id }} label="Fait"
                  className={styles.complete} onSuccess={() => setNotice(`Entretien « ${r.title} » terminé.`)}/>
              </li>;
            })}</ul> : <p>Aucun entretien programmé.</p>}
          </div>
          <div className={styles.actions}>
            <button type="button" className={styles.primary} aria-haspopup="dialog" onClick={() => open(item)}>
              <CalendarPlus size={16}/>Programmer un entretien
            </button>
            <Link href="/dashboard/interventions"><History size={15}/>Historique des interventions<ArrowUpRight size={14}/></Link>
          </div>
          {!!history.length && <details className={styles.history}>
            <summary>Interventions liées ({history.length})</summary>
            {history.map(r => <p key={r.id}>{r.title} · {statusLabels[r.status] || r.status}</p>)}
          </details>}
        </article>;
      })}
    </section> : <section className={styles.empty}>
      <House size={30}/><h2>Aucun équipement enregistré</h2>
      <p>Ajoutez votre premier équipement pour planifier son entretien et recevoir des rappels.</p>
      <button type="button" className={styles.primary} aria-haspopup="dialog" onClick={() => open(null)}><Plus size={16}/>Ajouter un équipement</button>
    </section>}
    {dialogItem !== undefined && <HomeDialog equipment={dialogItem} categories={categories} onClose={() => setDialogItem(undefined)} onSaved={setNotice}/>}
  </div>;
}
