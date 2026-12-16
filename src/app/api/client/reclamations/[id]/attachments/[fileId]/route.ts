import { downloadAttachment } from "@/app/lib/support-http";

export async function GET(_request: Request, context: { params: Promise<{ id: string; fileId: string }> }) {
  return downloadAttachment(false, context);
}
