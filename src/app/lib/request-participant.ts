import "server-only";
import { getSession } from "./session";
import { findRequestParticipant } from "./chat-attachments";

export async function requestParticipant(requestId: number) {
  const session = await getSession();
  return session ? findRequestParticipant(session.userId, requestId) : null;
}
