"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { TAB_SESSION_HEADER, TAB_SESSION_STORAGE_KEY } from "@/lib/tab-session";

export default function VerifyTabSession({ tabSessionId, returnTo }: { tabSessionId: string; returnTo: string }) {
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let belongsToTab = false;
    try {
      belongsToTab = sessionStorage.getItem(TAB_SESSION_STORAGE_KEY) === tabSessionId;
    } catch {
      // If browser storage is unavailable, this tab cannot resume the session.
    }

    if (belongsToTab) {
      router.replace(returnTo + window.location.hash);
      return;
    }

    const controller = new AbortController();
    void fetch("/api/auth/logout", {
      method: "POST",
      headers: { [TAB_SESSION_HEADER]: tabSessionId },
      signal: controller.signal,
    }).then((response) => {
      if (response.ok) router.replace("/login");
      else setFailed(true);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [returnTo, router, tabSessionId]);

  return failed ? <p role="alert">Impossible de vérifier votre session. Actualisez la page pour réessayer.</p> : null;
}
