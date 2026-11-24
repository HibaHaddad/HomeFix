import { adminMutation } from "@/app/lib/admin-http";
import { publishContract, readContractBody } from "@/app/lib/professional-contracts";
import { AdminActionError, adminObject } from "@/lib/admin-validation";

export async function POST(request: Request) {
  return adminMutation(request, async admin => {
    const body = adminObject(await readContractBody(request, 32_000), ["clauses", "effectiveDate", "basedOn"]);
    if (typeof body.basedOn !== "number" || !Number.isInteger(body.basedOn) || typeof body.clauses !== "string") {
      throw new AdminActionError("Les clauses et la version de départ sont requises.");
    }
    const version = await publishContract(admin, { ...body, basedOn: body.basedOn });
    return Response.json({ id: version.id, effectiveAt: version.effectiveAt });
  });
}
