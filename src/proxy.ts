import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { prisma } from "@/app/lib/prisma";
import { contractRequiredResponse, signedContractVersion } from "@/app/lib/contract-access";
import { contractGatePath } from "@/lib/professional-contracts";

const jwtSecret = process.env.JWT_SECRET;

if (!jwtSecret) {
  throw new Error("JWT_SECRET is not set");
}

const secret = new TextEncoder().encode(jwtSecret);

export async function proxy(req: NextRequest) {
  const token = req.cookies.get("session")?.value;
  let isAuth = false;
  let userId = 0;
  let isTabSession = false;

  if (token) {
    try {
      const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });
      if (typeof payload.userId === "number" && Number.isSafeInteger(payload.userId) && payload.userId > 0 && payload.userId <= 2147483647) {
        userId = payload.userId;
        isAuth = true;
        isTabSession = typeof payload.tabSessionId === "string";
      }
    } catch {
      isAuth = false;
    }
  }

  const { pathname } = req.nextUrl;
  const isAuthPage = pathname === "/login" || pathname === "/register";
  const professionalPage = pathname === "/professionnel" || pathname.startsWith("/professionnel/");
  const api = pathname.startsWith("/api/");

  // A document request shares its cookies across tabs. Check the initiating tab
  // before serving account HTML. Client-side navigation has already passed this check.
  if (isTabSession && req.method === "GET" && !api && pathname !== "/verification-session" &&
      req.headers.get("accept")?.includes("text/html")) {
    const verification = new URL("/verification-session", req.url);
    verification.searchParams.set("destination", pathname + req.nextUrl.search);
    return NextResponse.redirect(verification, { headers: { "Cache-Control": "private, no-store" } });
  }

  if ((pathname.startsWith("/dashboard") || pathname.startsWith("/professionnel")) && !isAuth) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  if (isAuthPage && isAuth) {
    const actor = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, status: true, isSuspended: true } });
    if (!actor || actor.isSuspended || (actor.role === "CLIENT" && actor.status !== "ACTIVE") || (actor.role === "PROFESSIONAL" && actor.status !== "APPROVED")) {
      const response = NextResponse.next();
      response.cookies.delete("session");
      return response;
    }
    const destination = actor.role === "ADMIN" ? "/admin" : actor.role === "PROFESSIONAL"
      ? (await signedContractVersion(userId) ? "/professionnel" : contractGatePath)
      : "/dashboard";
    return NextResponse.redirect(new URL(destination, req.url));
  }

  if (isAuth && (professionalPage || api) && !pathname.startsWith("/api/professionnel/contrats/")) {
    const actor = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, status: true, isSuspended: true } });
    if (actor?.role === "PROFESSIONAL") {
      if (actor.status !== "APPROVED" || actor.isSuspended) {
        return api ? Response.json({ error: "Professionnel approuvé requis." }, { status: 403 }) : NextResponse.redirect(new URL("/login", req.url));
      }
      if (!await signedContractVersion(userId)) {
        return api ? contractRequiredResponse() : NextResponse.redirect(new URL(contractGatePath, req.url));
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    {
      source: "/((?!api/|_next/|.*\\.).*)",
      has: [{ type: "cookie", key: "session" }, { type: "header", key: "accept", value: ".*text/html.*" }],
    },
    "/dashboard/:path*", "/professionnel/:path*", "/login", "/register",
    "/api/professionnel/:path*", "/api/interactions", "/api/reviews/:path*", "/api/notifications",
    "/api/client/conversations/:path*", "/api/client/fichiers/:path*", "/api/client/professionnels/:id/disponibilites",
  ],
};
