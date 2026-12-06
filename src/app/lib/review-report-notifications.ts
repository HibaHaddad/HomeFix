import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { publishChatEvents } from "./chat-events";

export const REVIEW_REPORT_NOTIFICATION_TITLE = "Un avis a été signalé et doit être vérifié";

export async function createReviewReportNotifications(tx: Prisma.TransactionClient, reviewId: number) {
  const admins = await tx.user.findMany({
    where: { role: "ADMIN", isSuspended: false },
    select: { id: true },
  });
  if (!admins.length) return [];
  return tx.clientNotification.createManyAndReturn({
    data: admins.map(admin => ({
      userId: admin.id,
      title: REVIEW_REPORT_NOTIFICATION_TITLE,
      type: "INFO",
      href: `/admin/avis?reviewId=${reviewId}`,
    })),
    select: { id: true, userId: true, title: true, href: true, type: true, createdAt: true },
  });
}

export function emitReviewNotifications(notifications: Awaited<ReturnType<typeof createReviewReportNotifications>>) {
  return publishChatEvents(notifications.map(({ userId, createdAt, ...notification }) => ({
    userIds: [userId], event: "notification:new", payload: { ...notification, createdAt: createdAt.toISOString() },
  })));
}
