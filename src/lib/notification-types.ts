export const NOTIFICATIONS_PAGE_SIZE = 6;

export type WorkspaceNotification = { id: number; title: string; href: string; createdAt: string; type: string };
export type NotificationRecord = WorkspaceNotification & { readAt: string | null };
export type NotificationsPageData = { notifications: NotificationRecord[]; unreadCount: number; page: number; pageCount: number };
export type NotificationReadEvent = { unreadCount: number; all: boolean; ids: number[] };
export type InterventionUpdate = { requestId: number; status: string };
