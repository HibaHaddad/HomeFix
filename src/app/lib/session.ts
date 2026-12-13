import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

const jwtSecret = process.env.JWT_SECRET;

if (!jwtSecret) {
  throw new Error("JWT_SECRET is not set");
}

const secret = new TextEncoder().encode(jwtSecret);
export const COOKIE_NAME = "session";
const SECONDS_PER_DAY = 24 * 60 * 60;
const sessionLifetimes = {
  browser: SECONDS_PER_DAY,
  remembered: 30 * SECONDS_PER_DAY,
  registration: 7 * SECONDS_PER_DAY,
};

export async function createSession(userId: number, policy: keyof typeof sessionLifetimes) {
  const lifetime = sessionLifetimes[policy];
  const issuedAt = Math.floor(Date.now() / 1000);
  const tabSessionId = policy === "browser" ? crypto.randomUUID() : undefined;
  const token = await new SignJWT({ userId, tabSessionId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + lifetime)
    .sign(secret);
 
  const store = await cookies();
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    ...(policy === "browser" ? {} : { maxAge: lifetime }),
  });
  return tabSessionId;
}
export async function getSessionClaims() {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });
    if (typeof payload.userId !== "number" || !Number.isSafeInteger(payload.userId) || payload.userId < 1 || payload.userId > 2147483647) return null;
    if (typeof payload.exp !== "number") return null;
    return {
      userId: payload.userId,
      expiresAt: payload.exp,
      tabSessionId: typeof payload.tabSessionId === "string" ? payload.tabSessionId : undefined,
    };
  } catch {
    return null; // token invalide ou expiré
  }
}

export async function getSession(): Promise<{ userId: number } | null> {
  const claims = await getSessionClaims();
  return claims && { userId: claims.userId };
}
 
export async function destroySession() {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}
