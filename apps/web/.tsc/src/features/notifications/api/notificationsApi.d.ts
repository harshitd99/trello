import type { Notification, NotificationUnreadCount, PaginatedResult } from '@trello/types';
import type { ListNotificationsQuery } from '@trello/validation';
export declare function getNotificationsQueryKey(unreadOnly?: boolean): readonly ["notifications", "list", boolean];
export declare function getUnreadCountQueryKey(): readonly ["notifications", "unread-count"];
export declare function listNotificationsRequest(query?: Partial<ListNotificationsQuery>): Promise<PaginatedResult<Notification>>;
export declare function getUnreadCountRequest(): Promise<NotificationUnreadCount>;
export declare function markNotificationReadRequest(notificationId: string): Promise<Notification>;
export declare function markAllNotificationsReadRequest(): Promise<{
    modifiedCount: number;
}>;
export declare function deleteNotificationRequest(notificationId: string): Promise<{
    deleted: true;
    id: string;
}>;
//# sourceMappingURL=notificationsApi.d.ts.map