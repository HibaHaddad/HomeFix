"use client";

import { useState, type ReactNode } from "react";
import { LayoutDashboard, Percent } from "lucide-react";

const tabs = [
  { id: "dashboard", label: "Personnalisation du dashboard", icon: LayoutDashboard },
  { id: "commission", label: "Commission HomeFix", icon: Percent },
];

export default function AdminSettingsTabs({ dashboard, commission }: { dashboard: ReactNode; commission: ReactNode }) {
  const [active, setActive] = useState(0);
  return <div id="personnaliser-dashboard">
    <div className="ads-tabs" role="tablist" aria-label="Paramètres Admin">
      {tabs.map(({ id, label, icon: Icon }, index) =>
        <button key={id} id={`ads-tab-${id}`} role="tab" aria-controls={`ads-panel-${id}`} aria-selected={active === index}
          tabIndex={active === index ? 0 : -1} onClick={() => setActive(index)}
          onKeyDown={event => {
            if (!["ArrowRight","ArrowLeft","Home","End"].includes(event.key)) return;
            event.preventDefault();
            const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : 1 - index;
            setActive(next);
            document.getElementById(`ads-tab-${tabs[next].id}`)?.focus();
          }}>
          <Icon size={17}/>{label}
        </button>)}
    </div>
    {tabs.map(({ id }, index) => <div key={id} id={`ads-panel-${id}`} role="tabpanel"
      aria-labelledby={`ads-tab-${id}`} hidden={active !== index}>{index === 0 ? dashboard : commission}</div>)}
  </div>;
}
