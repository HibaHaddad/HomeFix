import { adminMutation } from "@/app/lib/admin-http";
import { publishContract } from "@/app/lib/professional-contracts";
import { AdminActionError, adminObject } from "@/lib/admin-validation";
import { validateSanctionRules } from "@/lib/sanctions";
export async function PUT(request: Request) {
  return adminMutation(request, async admin => {
    const body = adminObject(await request.json().catch(() => null), ["rules"]);
    let rules; try { rules = validateSanctionRules(body.rules); } catch (e) { throw new AdminActionError(e instanceof Error ? e.message : "Règles invalides."); }
    const version = await publishContract(admin, { rules });
    return Response.json({ ok: true, versionId: version.id });
  });
}
