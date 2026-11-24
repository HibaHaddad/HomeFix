import { clientWorkspaceMutation } from "@/app/lib/client-workspace-http";

export function POST(request: Request) {
  return clientWorkspaceMutation(request);
}
