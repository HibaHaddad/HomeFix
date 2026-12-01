import { featuredProfessionalPhoto } from "@/app/lib/featured-professionals";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const headers = { "Cache-Control": "no-store" };
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) {
    return new Response(null, { status: 404, headers });
  }

  const photo = await featuredProfessionalPhoto(id);
  if (!photo) return new Response(null, { status: 404, headers });

  return new Response(new Uint8Array(photo.bytes), {
    headers: { ...headers, "Content-Type": photo.mime, "X-Content-Type-Options": "nosniff" },
  });
}
