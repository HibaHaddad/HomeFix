import { clientWorkspaceMutation } from "@/app/lib/client-workspace-http";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return clientWorkspaceMutation(request, (await params).id);
}
