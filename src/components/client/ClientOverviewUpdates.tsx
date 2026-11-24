"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getChatSocket } from "@/lib/chat-socket";

export default function ClientOverviewUpdates() {
  const router = useRouter();
  useEffect(() => {
    const socket = getChatSocket();
    let timer: ReturnType<typeof setTimeout>;
    let connected = socket.connected;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (document.visibilityState === "visible") router.refresh();
      }, 300);
    };
    const reconnect = () => {
      if (connected) refresh();
      connected = true;
    };
    const events = ["chat:message", "chat:message-updated", "intervention:updated"];
    events.forEach(event => socket.on(event, refresh));
    socket.on("connect", reconnect);
    window.addEventListener("focus", refresh);
    return () => {
      clearTimeout(timer);
      events.forEach(event => socket.off(event, refresh));
      socket.off("connect", reconnect);
      window.removeEventListener("focus", refresh);
    };
  }, [router]);
  return null;
}
