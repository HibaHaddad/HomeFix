import "server-only";
import { prisma } from "@/app/lib/prisma";

// Pass only IDs from the authenticated professional’s visible records. Process originals in small batches.
export async function professionalClientPhotos(clientIds: number[]) {
  const photos: Record<number, string> = {};
  if (!clientIds.length) return photos;
  const { default: sharp } = await import("sharp");
  for (let i = 0; i < clientIds.length; i += 6) {
    const clients = await prisma.user.findMany({
      where: { id: { in: clientIds.slice(i, i + 6) }, role: "CLIENT", profilePhotoMime: { not: null } },
      select: { id: true, profilePhoto: true },
    });
    await Promise.all(clients.map(async client => {
      if (!client.profilePhoto) return;
      try {
        const thumb = await sharp(client.profilePhoto, { limitInputPixels: 50000000 })
          .rotate().resize(96, 96).webp({ quality: 82 }).toBuffer();
        photos[client.id] = "data:image/webp;base64," + thumb.toString("base64");
      } catch { /* Keep the initials for unreadable photos. */ }
    }));
  }
  return photos;
}
