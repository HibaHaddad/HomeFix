import { redirect } from "next/navigation";
import { getSessionClaims } from "@/app/lib/session";
import VerifyTabSession from "./VerifyTabSession";

export default async function VerifySessionPage({ searchParams }: PageProps<"/verification-session">) {
  const [session, { destination }] = await Promise.all([getSessionClaims(), searchParams]);
  if (!session?.tabSessionId) redirect("/login");

  const origin = "https://homefix.invalid";
  const path = typeof destination === "string" && destination.startsWith("/") ? destination : "/login";
  const target = new URL(origin + path);
  const returnTo = !target.pathname.startsWith("//") && target.pathname !== "/verification-session"
    ? target.pathname + target.search
    : "/login";

  return <VerifyTabSession tabSessionId={session.tabSessionId} returnTo={returnTo} />;
}
