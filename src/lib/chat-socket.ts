"use client";
import { io, type Socket } from "socket.io-client";
const socketUrl = process.env.NEXT_PUBLIC_CHAT_SOCKET_URL;
let socket: Socket | undefined;

async function fetchToken(purpose: "connect" | "upload") {
  const response = await fetch(`/api/chat/socket-token?purpose=${purpose}`, {
    method: "POST", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Connexion au chat indisponible.");
  return (await response.json()).token as string;
}

export function getChatSocket() {
  if (!socket) {
    const options = { autoConnect: false, retries: 3, ackTimeout: 10000 };
    socket = socketUrl ? io(socketUrl, { ...options, auth: (done) => {
      void fetchToken("connect").then((token) => done({ token }), () => done({}));
    } }) : io(options);
  }
  return socket;
}

export async function uploadChatAttachment(form: FormData) {
  if (!socketUrl) return fetch("/api/client/fichiers", { method: "POST", body: form });
  const token = await fetchToken("upload");
  return fetch(new URL("/chat/attachments", socketUrl), {
    method: "POST", body: form, headers: { Authorization: `Bearer ${token}` }, credentials: "omit", redirect: "error",
  });
}
export async function chatCommand<T = unknown>(event: string, input: unknown): Promise<T> {
  const socket = getChatSocket();
  if (!socket.connected) throw new Error("Connexion interrompue. Patientez jusqu’à la reconnexion.");
  const response = await socket.emitWithAck(event, input);
  if (!response.ok) throw new Error(response.error || "Action impossible.");
  return response.result;
}
