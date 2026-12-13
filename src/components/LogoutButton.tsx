"use client";

import { useRouter } from "next/navigation";
import { TAB_SESSION_STORAGE_KEY } from "@/lib/tab-session";

export default function LogoutButton() {
  const router = useRouter();

  async function logout() {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) return;
    try {
      sessionStorage.removeItem(TAB_SESSION_STORAGE_KEY);
    } catch {
      // The server has already cleared the authentication cookie.
    }
    router.push("/login");
    router.refresh();
  }

  return (
    <button
      onClick={logout}
      className="rounded-md bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-700"
    >
      Se deconnecter
    </button>
  );
}
