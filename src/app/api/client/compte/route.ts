import bcrypt from "bcrypt";
import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { getSession } from "@/app/lib/session";
import { approvedProfessional, contractRequiredResponse, signedContractVersion } from "@/app/lib/contract-access";
import { prisma } from "@/app/lib/prisma";

export async function POST(request: Request) {
  if (!hasAllowedRequestOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  const session = await getSession();
  if (!session) return Response.json({ error: "Connexion requise." }, { status: 401 });

  const account = {
    id: session.userId,
    isSuspended: false,
    OR: [{ role: "CLIENT", status: "ACTIVE" }, approvedProfessional],
  };
  try {
    const user = await prisma.user.findFirst({ where: account, select: { role: true, password: true } });
    if (!user) return Response.json({ error: "Accès non autorisé." }, { status: 403 });
    if (user.role === "PROFESSIONAL" && !await signedContractVersion(session.userId)) return contractRequiredResponse();

    const body = await request.json().catch(() => null);
    if (!body || typeof body.currentPassword !== "string" || !body.currentPassword || body.currentPassword.length > 200) {
      return Response.json({ error: "Saisissez votre mot de passe actuel." }, { status: 400 });
    }
    if (typeof body.password !== "string" || body.password.length < 12 || Buffer.byteLength(body.password) > 72) {
      return Response.json({ error: "Le nouveau mot de passe doit contenir au moins 12 caractères (72 octets maximum)." }, { status: 400 });
    }
    if (body.password !== body.confirmPassword) {
      return Response.json({ error: "Les nouveaux mots de passe ne correspondent pas." }, { status: 400 });
    }
    if (!await bcrypt.compare(body.currentPassword, user.password)) {
      return Response.json({ error: "Le mot de passe actuel est incorrect." }, { status: 400 });
    }
    const password = await bcrypt.hash(body.password, 12);
    const { count } = await prisma.user.updateMany({
      where: { ...account, role: user.role, password: user.password },
      data: { password },
    });
    if (!count) return Response.json({ error: "Le compte a changé. Veuillez réessayer." }, { status: 409 });
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "Modification impossible. Veuillez réessayer." }, { status: 500 });
  }
}
