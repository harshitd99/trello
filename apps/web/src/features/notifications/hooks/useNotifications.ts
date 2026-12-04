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
    onSuccess: invalidateAll,
  });

  const markAllMutation = useMutation({
    mutationFn: () => markAllNotificationsReadRequest(),
    onSuccess: invalidateAll,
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
