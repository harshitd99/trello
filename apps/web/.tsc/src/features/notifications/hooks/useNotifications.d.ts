import type { Notification } from '@trello/types';
export interface UseNotificationsResult {
    notifications: Notification[];
    unreadCount: number;
    isLoading: boolean;
    isError: boolean;
    error: Error | null;
    unreadOnly: boolean;
    setUnreadOnly: (value: boolean) => void;
    markAsRead: (notificationId: string) => Promise<Notification>;
    markAllAsRead: () => Promise<{
        modifiedCount: number;
    }>;
    deleteNotification: (notificationId: string) => Promise<{
        deleted: true;
        id: string;
    }>;
    refetch: () => Promise<void>;
    isMarkingAllRead: boolean;
}
export declare function useNotifications(panelOpen: boolean): UseNotificationsResult;
//# sourceMappingURL=useNotifications.d.ts.map