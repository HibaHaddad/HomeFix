import { SignJWT, jwtVerify } from "jose";

type Purpose = "connect" | "upload";
const issuer = "homefix-next";
const audience = (purpose: Purpose) => `homefix-chat-${purpose}`;
const encoder = new TextEncoder();

export function chatSecret(name: "CHAT_TOKEN_SECRET" | "CHAT_RELAY_SECRET") {
  const value = process.env[name];
  if (!value || value.length < 32) throw new Error(`${name} must contain at least 32 characters`);
  return value;
}

export function issueChatToken(userId: number, sessionExpiry: number, purpose: Purpose) {
  return new SignJWT({ sessionExpiry })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(issuer)
    .setAudience(audience(purpose))
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(Math.min(sessionExpiry, Math.floor(Date.now() / 1000) + 60))
    .sign(encoder.encode(chatSecret("CHAT_TOKEN_SECRET")));
}

export async function verifyChatToken(token: unknown, purpose: Purpose) {
  if (typeof token !== "string" || token.length > 2048) throw new Error("Invalid chat token");
  const { payload } = await jwtVerify(token, encoder.encode(chatSecret("CHAT_TOKEN_SECRET")), {
    algorithms: ["HS256"], issuer, audience: audience(purpose), typ: "JWT", maxTokenAge: "60s",
    requiredClaims: ["sub", "exp", "iat", "sessionExpiry"],
  });
  const userId = Number(payload.sub);
  const expiresAt = Number(payload.sessionExpiry) * 1000;
  if (!Number.isInteger(userId) || userId < 1 || userId > 2147483647 ||
      typeof payload.sessionExpiry !== "number" || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    throw new Error("Invalid chat token");
  }
  return { userId, expiresAt };
}
