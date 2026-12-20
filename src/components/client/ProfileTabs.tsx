"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import s from "./ClientProProfile.module.css";

const tabs = [
  ["presentation", "Présentation"],
  ["services", "Services et expertise"],
  ["avis", "Avis clients"],
];

export default function ProfileTabs({ children, initialReviews }: { children: ReactNode[]; initialReviews: boolean }) {
  const [active, setActive] = useState(initialReviews ? 2 : 0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    function sync() {
      const target = tabs.findIndex(([id]) => location.hash === "#" + id);
      if (target !== -1) setActive(target);
    }
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [initialReviews]);

  function select(index: number) {
    setActive(index);
    history.replaceState(history.state, "", "#" + tabs[index][0]);
    buttons.current[index]?.focus({ preventScroll: true });
  }

  return <div className={s.discovery}>
    <div className={s.tabs} role="tablist" aria-label="Découvrir le professionnel">
      {tabs.map(([id, label], index) => <button key={id} id={id} role="tab" type="button"
        ref={node => { buttons.current[index] = node; }}
        aria-controls={id + "-panel"} aria-selected={active === index} tabIndex={active === index ? 0 : -1}
        onClick={() => select(index)}
        onKeyDown={event => {
          const keys: Record<string, number> = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 };
          if (Object.hasOwn(keys, event.key)) { event.preventDefault(); select(keys[event.key]); }
        }}>{label}</button>)}
    </div>
    {tabs.map(([id], index) => <div role="tabpanel" key={id} id={id + "-panel"} aria-labelledby={id} tabIndex={0} hidden={index !== active}>
      {children[index]}
    </div>)}
  </div>;
}
