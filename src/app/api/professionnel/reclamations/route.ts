import { submitComplaint } from "@/app/lib/support-http";

export async function POST(request: Request) {
  return submitComplaint(request, true);
}
