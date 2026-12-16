import Link from "next/link";
import { ArrowUpRight, House, ShieldCheck, Wrench, UsersRound, ScrollText } from "lucide-react";
import s from "./AdminDashboard.module.css";

export default function AdminOverviewHero({ pending, complaints, reports }: { pending?: number; complaints?: number; reports?: number }) {
  const review = "/admin/professionnels?status=PENDING_VERIFICATION";
  return <section className={s.hero} aria-labelledby="admin-overview-title">
    <div>
      <span className={s.eyebrow}>Espace administrateur</span>
      <h1 id="admin-overview-title">HomeFix, <em>en un regard.</em></h1>
      <div className={s.actions}>
        <Link href={review}>Examiner les dossiers<ArrowUpRight size={16}/></Link>
        <Link href="/admin/activites"><ScrollText size={16}/>Journal d’activité</Link>
      </div>
    </div>
    {[pending, complaints, reports].some(value => value !== undefined) && <nav className={s.priorities} aria-label="Vos priorités">
      {pending !== undefined && <Link href={review}><strong>{pending}</strong>dossier{pending > 1 ? "s" : ""} à valider<ArrowUpRight size={15}/></Link>}
      {complaints !== undefined && <Link href="/admin/reclamations"><strong>{complaints}</strong>réclamation{complaints > 1 ? "s" : ""} à traiter<ArrowUpRight size={15}/></Link>}
      {reports !== undefined && <Link href="/admin/avis?status=REPORTED"><strong>{reports}</strong>signalement{reports > 1 ? "s" : ""} à examiner<ArrowUpRight size={15}/></Link>}
    </nav>}
    <div className={s.art} aria-hidden="true">
      <House size={56} strokeWidth={1.25}/>
      <b>HomeFix <span>TN</span></b>
      <i><Wrench size={18}/></i><i><ShieldCheck size={22}/></i><i><UsersRound size={17}/></i>
    </div>
  </section>;
}
