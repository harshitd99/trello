import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { Notification } from '@trello/types';
import { useAuth } from '../../auth';
import {
  deleteNotificationRequest,
  getNotificationsQueryKey,
  getUnreadCountQueryKey,
  getUnreadCountRequest,
  listNotificationsRequest,
  markAllNotificationsReadRequest,
  markNotificationReadRequest,
} from '../api/notificationsApi';

export interface UseNotificationsResult {
  notifications: Notification[];
  unreadCount: number;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  unreadOnly: boolean;
  setUnreadOnly: (value: boolean) => void;
  markAsRead: (notificationId: string) => Promise<Notification>;
  markAllAsRead: () => Promise<{ modifiedCount: number }>;
  deleteNotification: (notificationId: string) => Promise<{ deleted: true; id: string }>;
  refetch: () => Promise<void>;
  isMarkingAllRead: boolean;
}

export function useNotifications(panelOpen: boolean): UseNotificationsResult {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);

  const unreadQuery = useQuery({
    queryKey: getUnreadCountQueryKey(),
    queryFn: () => getUnreadCountRequest(),
    enabled: Boolean(user),
  });

  const listQuery = useQuery({
    queryKey: getNotificationsQueryKey(unreadOnly),
    queryFn: () => listNotificationsRequest({ page: 1, limit: 30, sortOrder: 'desc', unreadOnly }),
    enabled: Boolean(user && panelOpen),
  });

  const invalidateAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  const markOneMutation = useMutation({
    mutationFn: (id: string) => markNotificationReadRequest(id),
    onMutate: async (id: string) => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      const previousUnread = queryClient.getQueryData<{ unreadCount: number }>(
        getUnreadCountQueryKey(),
      );
      const listKey = getNotificationsQueryKey(unreadOnly);
      const previousList = queryClient.getQueryData<{
        items: Notification[];
        meta: Record<string, unknown>;
      }>(listKey);

      if (previousUnread) {
        queryClient.setQueryData(getUnreadCountQueryKey(), {
          unreadCount: Math.max(0, previousUnread.unreadCount - 1),
        });
      }
      if (previousList) {
        const nextItems = unreadOnly
          ? previousList.items.filter((item) => item.id !== id)
          : previousList.items.map((item) =>
              item.id === id ? { ...item, isRead: true, readAt: new Date().toISOString() } : item,
            );
        queryClient.setQueryData(listKey, { ...previousList, items: nextItems });
      }
      return { previousUnread, previousList, listKey };
    },
    onError: (_err, _id, context) => {
      if (context?.previousUnread) {
        queryClient.setQueryData(getUnreadCountQueryKey(), context.previousUnread);
      }
      if (context?.previousList) {
        queryClient.setQueryData(context.listKey, context.previousList);
      }
    },
    onSettled: invalidateAll,
  });

  const markAllMutation = useMutation({
    mutationFn: () => markAllNotificationsReadRequest(),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      const previousUnread = queryClient.getQueryData<{ unreadCount: number }>(
        getUnreadCountQueryKey(),
      );
      const listKey = getNotificationsQueryKey(unreadOnly);
      const previousList = queryClient.getQueryData<{
        items: Notification[];
        meta: Record<string, unknown>;
      }>(listKey);

      if (previousUnread) {
        queryClient.setQueryData(getUnreadCountQueryKey(), { unreadCount: 0 });
      }
      if (previousList) {
        const nextItems = unreadOnly
          ? []
          : previousList.items.map((item) => ({
              ...item,
              isRead: true,
              readAt: item.readAt ?? new Date().toISOString(),
            }));
        queryClient.setQueryData(listKey, { ...previousList, items: nextItems });
      }
      return { previousUnread, previousList, listKey };
    },
    onError: (_err, _vars, context) => {
      if (context?.previousUnread) {
        queryClient.setQueryData(getUnreadCountQueryKey(), context.previousUnread);
      }
      if (context?.previousList) {
        queryClient.setQueryData(context.listKey, context.previousList);
      }
    },
    onSettled: invalidateAll,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteNotificationRequest(id),
    onSuccess: invalidateAll,
  });

  return {
    notifications: listQuery.data?.items ?? [],
    unreadCount: unreadQuery.data?.unreadCount ?? 0,
    isLoading: listQuery.isLoading,
    isError: listQuery.isError,
    error: listQuery.error ?? null,
    unreadOnly,
    setUnreadOnly,
    markAsRead: (id) => markOneMutation.mutateAsync(id),
    markAllAsRead: () => markAllMutation.mutateAsync(),
    deleteNotification: (id) => deleteMutation.mutateAsync(id),
    refetch: async () => {
      await Promise.all([unreadQuery.refetch(), listQuery.refetch()]);
    },
    isMarkingAllRead: markAllMutation.isPending,
  };
}
