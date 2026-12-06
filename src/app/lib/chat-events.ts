import { chatSecret } from "./chat-auth";

export const relayPath = "/internal/chat-events";
export const relayBatchSize = 50;
export const relayBodyLimit = 256 * 1024;
const eventNames = ["chat:message", "chat:message-updated", "chat:receipts", "chat:typing",
  "notifications:read", "notification:new", "intervention:updated"] as const;
type EventName = typeof eventNames[number];
export type ChatEvent = { userIds: number[] } & (
  { event: EventName; payload: unknown } | { event: "disconnect" }
);
type Dispatcher = (events: ChatEvent[]) => Promise<void>;

const hub = globalThis as typeof globalThis & { homefixChatDispatch?: Dispatcher };
export function setChatDispatcher(dispatch: Dispatcher) { hub.homefixChatDispatch = dispatch; }
export const userRoom = (id: number) => `user:${id}`;

export function isChatEventBatch(value: unknown): value is ChatEvent[] {
  return Array.isArray(value) && value.length > 0 && value.length <= relayBatchSize && value.every((item) =>
    item && typeof item === "object" && Array.isArray(item.userIds) && item.userIds.length > 0 &&
    item.userIds.length <= relayBatchSize && item.userIds.every((id: unknown) =>
      typeof id === "number" && Number.isInteger(id) && id > 0 && id <= 2147483647) &&
    (item.event === "disconnect" || (eventNames.includes(item.event) && Object.hasOwn(item, "payload"))));
}

export async function publishChatEvents(events: ChatEvent[]) {
  if (!events.length) return;
  try {
    if (hub.homefixChatDispatch) return await hub.homefixChatDispatch(events);
    const endpoint = process.env.CHAT_SOCKET_URL;
    if (!endpoint) {
      if (process.env.NEXT_PUBLIC_CHAT_SOCKET_URL) throw new Error("CHAT_SOCKET_URL is not set");
      return;
    }
    const url = new URL(relayPath, endpoint);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))) {
      throw new Error("CHAT_SOCKET_URL must use HTTPS outside loopback");
    }
    const signal = AbortSignal.timeout(4000);
    const headers = { Authorization: `Bearer ${chatSecret("CHAT_RELAY_SECRET")}`, "Content-Type": "application/json" };
    for (let index = 0; index < events.length; index += relayBatchSize) {
      const response = await fetch(url, { method: "POST", headers, signal, redirect: "error", cache: "no-store",
        body: JSON.stringify(events.slice(index, index + relayBatchSize)) });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`Relay HTTP ${response.status}`);
      }
    }
  } catch {
    // A realtime delivery failure must not roll back or misreport a committed mutation.
    console.warn("HomeFix chat event delivery unavailable");
  }
}

export function emitChatEvent(userIds: number | number[], event: EventName, payload: unknown) {
  return publishChatEvents([{ userIds: typeof userIds === "number" ? [userIds] : userIds, event, payload }]);
}
