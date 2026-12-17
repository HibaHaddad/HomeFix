"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, CircleCheck, ClipboardCheck, Layers, RotateCcw, ChevronDown, Droplets, Flame, Hammer, KeyRound, Leaf, Pencil, Plug, Plus, Power, Save, Search, Shapes, Snowflake, Sparkles, Trash2, Users, Wrench, X, Zap, Paintbrush } from "lucide-react";
import type { getAdminCategoryInventory } from "@/app/lib/admin-categories";
import { categoryIconNames, normalizeCategoryName, type CategoryIconName } from "@/lib/service-categories";

import s from "./AdminUsersList.module.css";

type Category = Awaited<ReturnType<typeof getAdminCategoryInventory>>[number];
type Modal = { mode: "create" } | { mode: "edit" | "delete" | "toggle"; category: Category };
const icons = { wrench: Wrench, droplets: Droplets, zap: Zap, snowflake: Snowflake, flame: Flame, key: KeyRound, hammer: Hammer, paintbrush: Paintbrush, sparkles: Sparkles, plug: Plug, leaf: Leaf, shapes: Shapes };
const iconLabels: Record<CategoryIconName, string> = { wrench: "Outils", droplets: "Eau", zap: "Électricité", snowflake: "Froid", flame: "Chaleur", key: "Clé", hammer: "Travaux", paintbrush: "Peinture", sparkles: "Entretien", plug: "Appareils", leaf: "Nature", shapes: "Autre" };
const number = new Intl.NumberFormat("fr-FR");
const pageSize = 4;
function CategoryIcon({ name, size = 22 }: { name: string; size?: number }) {
  const Icon = icons[name as CategoryIconName] ?? Wrench;
  return <Icon size={size} strokeWidth={1.7} aria-hidden="true"/>;
}

export default function AdminCategories({ inventory }: { inventory: Category[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("ALL");
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<Modal | null>(null);
  const [icon, setIcon] = useState("wrench");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const selected = modal && modal.mode !== "create" ? modal.category : null;
  const used = selected ? selected.professionals + selected.interventions + selected.equipment > 0 : false;
  const search = normalizeCategoryName(query);
  const filtered = Boolean(query || status !== "ALL");
  const visible = inventory.filter(category =>
    (status === "ALL" || category.isActive === (status === "ACTIVE")) &&
    normalizeCategoryName(`${category.name} ${category.description}`).includes(search)
  );
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  // Keep the last valid page after a refresh removes the final card.
  if (page > pageCount) setPage(pageCount);
  const pageCategories = visible.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  useEffect(() => {
    if (modal && !dialog.current?.open) dialog.current?.showModal();
    else if (!modal) dialog.current?.close();
  }, [modal]);

  function open(next: Modal) {
    setError(""); setFeedback(""); setIcon(next.mode === "create" ? "wrench" : next.category.icon); setModal(next);
  }

  async function mutate(method: string, id?: number, value?: unknown) {
    if (busy) return;
    setBusy(true); setError(""); setFeedback("");
    try {
      const response = await fetch(`/api/admin/categories${id ? `/${id}` : ""}`, {
        method, headers: { "Content-Type": "application/json" }, ...(value === undefined ? {} : { body: JSON.stringify(value) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Action impossible.");
      setFeedback(result.deactivated ? "Cette catégorie est utilisée. Elle a été désactivée et ses données sont conservées." : method === "DELETE" ? "Catégorie supprimée." : "Catégorie enregistrée. Le catalogue de la plateforme est à jour.");
      setModal(null); router.refresh();
    } catch (error) { setError(error instanceof Error ? error.message : "Connexion impossible."); }
    finally { setBusy(false); }
  }

  const stats = [
    { label: "Catégories", value: inventory.length, note: "Tous les métiers du catalogue", icon: Layers },
    { label: "Actives", value: inventory.filter(category => category.isActive).length, note: "Proposées sur la plateforme", icon: CircleCheck },
    { label: "Professionnels", value: inventory.reduce((sum, category) => sum + category.professionals, 0), note: "Inscrits dans ces catégories", icon: Users },
    { label: "Interventions", value: inventory.reduce((sum, category) => sum + category.interventions, 0), note: "Associations et historique conservés", icon: ClipboardCheck },
  ];
  const deleting = modal?.mode === "delete";
  const action = deleting ? (used ? "Désactiver" : "Supprimer") : selected?.isActive ? "Désactiver" : "Activer";

  function close() {
    setError("");
    setModal(null);
  }

  return <div className={`admin-content ${s.directory} catalog`}>
    <header className={`${s.hero} catalog-hero`}>
      <div>
        <span>Catalogue de services</span>
        <h1>Catégories et spécialités</h1>
        <p>Organisez les métiers proposés sur HomeFix et suivez les professionnels de chaque catégorie.</p>
      </div>
      <button onClick={() => open({ mode: "create" })}><Plus size={18} />Ajouter une catégorie</button>
    </header>

    <section className={`${s.metrics} catalog-stats`} aria-label="Statistiques des catégories">
      {stats.map(({ label, value, icon: Icon, note }) => <div key={label}>
        <i><Icon size={22} strokeWidth={1.7} /></i>
        <span>{label}</span><strong>{number.format(value)}</strong><small>{note}</small>
      </div>)}
    </section>

    <div className={`${s.filters} ${s.panel} catalog-toolbar`}>
      <label className={s.search}>Recherche
        <Search size={17} />
        <input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }}
          placeholder="Rechercher une catégorie…" aria-label="Rechercher une catégorie" maxLength={120} />
      </label>
      <label>Statut
        <select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
          <option value="ALL">Tous les statuts</option><option value="ACTIVE">Actives</option>
          <option value="INACTIVE">Désactivées</option>
        </select><ChevronDown size={15} />
      </label>
      <div>
        {filtered && <button onClick={() => { setQuery(""); setStatus("ALL"); setPage(1); }}>
          <RotateCcw size={14} />Réinitialiser
        </button>}
        <span role="status">{number.format(visible.length)} catégorie{visible.length > 1 ? "s" : ""}</span>
      </div>
    </div>

    {feedback && <p className="catalog-feedback" role="status">{feedback}</p>}
    {visible.length === 0 ? <div className={`${s.panel} ${s.empty}`}>
      <Shapes size={30} /><h2>Aucune catégorie trouvée</h2>
      <p>{filtered ? "Ajustez votre recherche ou le statut sélectionné." : "Ajoutez votre première catégorie pour enrichir le catalogue."}</p>
    </div> : <div key={currentPage} className="catalog-grid">
      {pageCategories.map(category => {
        const toggle = category.isActive ? "Désactiver" : "Activer";
        return <article className="catalog-card" key={category.id}>
          <header>
            <span className="catalog-icon" data-icon={category.icon}><CategoryIcon name={category.icon} size={24} /></span>
            <span className={s.status} data-active={category.isActive}>
              {category.isActive ? <><Check size={13} />Active</> : <><i />Désactivée</>}
            </span>
          </header>
          <h2>{category.name}</h2>
          <p tabIndex={0}>{category.description || "Une expertise au service des maisons de Tunisie."}</p>
          <dl>
            <div><dt>Inscrits</dt><dd>{number.format(category.professionals)}</dd></div>
            <div><dt>Approuvés</dt><dd>{number.format(category.approved)}</dd></div>
            <div><dt>Interventions</dt><dd>{number.format(category.interventions)}</dd></div>
          </dl>
          <Link href={`/admin/professionnels?specialty=${encodeURIComponent(category.name)}`}>
            <Users size={15} />Voir les professionnels<ArrowRight size={15} />
          </Link>
          <footer>
            <button onClick={() => open({ mode: "edit", category })} disabled={busy}><Pencil size={14} />Modifier</button>
            <button onClick={() => open({ mode: "toggle", category })} disabled={busy}
              aria-label={`${toggle} ${category.name}`} data-tip={`${toggle} la catégorie`} data-activate={!category.isActive}>
              <Power size={16} />
            </button>
            <button onClick={() => open({ mode: "delete", category })} disabled={busy} className="catalog-remove"
              aria-label={`Supprimer ${category.name}`} data-tip="Supprimer la catégorie"><Trash2 size={16} /></button>
          </footer>
        </article>;
      })}
    </div>}

    {pageCount > 1 && <nav className="catalog-pages" aria-label="Pagination des catégories">
      <button disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ArrowLeft size={15} />Précédent</button>
      <span aria-live="polite">Page {currentPage} / {pageCount}</span>
      <button disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Suivant<ArrowRight size={15} /></button>
    </nav>}

    <dialog ref={dialog} className="catalog-dialog" aria-labelledby="category-dialog-title"
      onCancel={event => { if (busy) event.preventDefault(); else close(); }}>
      {modal && <>
        <header>
          <h2 id="category-dialog-title">{modal.mode === "create" ? "Ajouter une catégorie"
            : modal.mode === "edit" ? "Modifier la catégorie" : `${action} cette catégorie ?`}</h2>
          <button aria-label="Fermer" title="Fermer" disabled={busy} onClick={close}><X size={18} /></button>
        </header>
        {modal.mode === "delete" || modal.mode === "toggle" ? <>
          <p><strong>{modal.category.name}</strong>{deleting
            ? used ? " est utilisée par des profils, des interventions ou des équipements. Elle sera désactivée pour préserver ces associations."
              : " sera retirée du catalogue. Cette suppression est définitive."
            : modal.category.isActive
              ? " ne sera plus proposée à l’inscription ni dans les recherches. Les associations existantes seront conservées."
              : " sera proposée à l’inscription et dans les recherches."}</p>
          <footer>
            <button disabled={busy} onClick={close}>Annuler</button>
            <button className={deleting && !used ? "catalog-danger" : "catalog-primary"} disabled={busy}
              onClick={() => deleting ? void mutate("DELETE", modal.category.id)
                : void mutate("PATCH", modal.category.id, { isActive: !modal.category.isActive })}>
              {busy ? "Traitement…" : deleting && !used ? "Confirmer la suppression" : `${action} la catégorie`}
            </button>
          </footer>
        </> : <form key={`${modal.mode}-${selected?.id ?? "new"}`} onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void mutate(modal.mode === "create" ? "POST" : "PUT", selected?.id, {
            name: String(form.get("name") ?? ""), description: String(form.get("description") ?? ""),
            icon, isActive: form.get("isActive") === "on",
          });
        }}>
          <fieldset disabled={busy}>
            <label>Nom de la catégorie
              <input name="name" defaultValue={selected?.name ?? ""} required minLength={2} maxLength={80} placeholder="Ex. Jardinage" autoFocus />
            </label>
            <label>Description
              <textarea name="description" defaultValue={selected?.description ?? ""} maxLength={1000} rows={3} placeholder="Décrivez les services de cette catégorie…" />
            </label>
            <fieldset className="catalog-picker">
              <legend>Icône</legend>
              <div>{categoryIconNames.map(name => <button type="button" key={name} aria-label={iconLabels[name]}
                title={iconLabels[name]} aria-pressed={icon === name} onClick={() => setIcon(name)}>
                <CategoryIcon name={name} size={21} />
              </button>)}</div>
            </fieldset>
            <label className="catalog-active">
              <input type="checkbox" name="isActive" defaultChecked={selected?.isActive ?? true} />
              <span>Catégorie active<small>Disponible à l’inscription et dans les recherches.</small></span>
            </label>
          </fieldset>
          <footer>
            <button type="button" disabled={busy} onClick={close}>Annuler</button>
            <button type="submit" className="catalog-primary" disabled={busy}><Save size={15} />{busy ? "Enregistrement…" : "Enregistrer"}</button>
          </footer>
        </form>}
        {error && <p role="alert">{error}</p>}
      </>}
    </dialog>
  </div>;
}
