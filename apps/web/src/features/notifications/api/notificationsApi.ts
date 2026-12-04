import type {
  ApiSuccessResponse,
  Notification,
  NotificationUnreadCount,
  PaginatedApiResponse,
  PaginatedResult,
} from '@trello/types';
import type { ListNotificationsQuery } from '@trello/validation';
import { apiClient, unwrapApiResponse } from '../../../services/apiClient';

export function getNotificationsQueryKey(unreadOnly = false) {
  return ['notifications', 'list', unreadOnly] as const;
}

export function getUnreadCountQueryKey() {
  return ['notifications', 'unread-count'] as const;
}

export async function listNotificationsRequest(
  query: Partial<ListNotificationsQuery> = {},
): Promise<PaginatedResult<Notification>> {
  const response = await apiClient.get<PaginatedApiResponse<Notification>>('/notifications', {
    params: query,
  });
  return {
    items: unwrapApiResponse(response),
    meta: response.data.meta,
  };
}

export async function getUnreadCountRequest(): Promise<NotificationUnreadCount> {
  const response = await apiClient.get<ApiSuccessResponse<NotificationUnreadCount>>(
    '/notifications/unread-count',
  );
  return unwrapApiResponse(response);
}

export async function markNotificationReadRequest(notificationId: string): Promise<Notification> {
  const response = await apiClient.patch<ApiSuccessResponse<Notification>>(
    `/notifications/${encodeURIComponent(notificationId)}/read`,
  );
  return unwrapApiResponse(response);
}

export async function markAllNotificationsReadRequest(): Promise<{ modifiedCount: number }> {
  const response =
    await apiClient.patch<ApiSuccessResponse<{ modifiedCount: number }>>('/notifications/read-all');
  return unwrapApiResponse(response);
}

export async function deleteNotificationRequest(
  notificationId: string,
): Promise<{ deleted: true; id: string }> {
  const response = await apiClient.delete<ApiSuccessResponse<{ deleted: true; id: string }>>(
    `/notifications/${encodeURIComponent(notificationId)}`,
  );
  return unwrapApiResponse(response);
}
