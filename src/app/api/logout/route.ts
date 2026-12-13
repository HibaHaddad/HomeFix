import { NextResponse } from "next/server";
import { destroySession, getSessionClaims } from "@/app/lib/session";
import { TAB_SESSION_HEADER } from "@/lib/tab-session";

export async function POST(request: Request) {
  const tabSessionId = request.headers.get(TAB_SESSION_HEADER);
  if (tabSessionId !== null && (await getSessionClaims())?.tabSessionId !== tabSessionId) {
    return NextResponse.json({ ok: true });
  }
  await destroySession();
  return NextResponse.json({ ok: true });
}
