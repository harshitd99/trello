import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type {
  BoardPresenceUser,
  Card,
  ClientToServerEvents,
  List,
  NotificationUnreadCount,
  PaginatedResult,
  PresenceStatus,
  ServerToClientEvents,
} from '@trello/types';
import { useToast } from '../../../components';
import { refreshSessionToken } from '../../../services/apiClient';
import { socket as defaultSocket, type TypedClientSocket } from '../../../services/socket';
import { tokenStore } from '../../../services/tokenStore';
import { useAuth } from '../../auth';
import { RealtimeContext, type RealtimeConnectionStatus } from '../context/RealtimeContext';

interface SocketConnectErrorData {
  code?: string;
  statusCode?: number;
}

function isSocketAuthError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }

  const errObj = error as { message?: unknown; data?: SocketConnectErrorData };
  if (errObj.data?.code === 'UNAUTHORIZED' || errObj.data?.statusCode === 401) {
    return true;
  }

  return (
    typeof errObj.message === 'string' &&
    /(?:authentication required|invalid authentication token|jwt expired|unauthorized)/i.test(
      errObj.message,
    )
  );
}

export interface SocketProviderProps {
  children: ReactNode;
  socketClient?: TypedClientSocket;
  autoConnect?: boolean;
}

export function SocketProvider({
  children,
  socketClient = defaultSocket,
  autoConnect = import.meta.env.MODE !== 'test',
}: SocketProviderProps) {
  const { user, status } = useAuth();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [accessToken, setAccessToken] = useState<string | null>(() => tokenStore.getAccessToken());
  const [connectionStatus, setConnectionStatus] =
    useState<RealtimeConnectionStatus>('disconnected');
  const [presenceByBoard, setPresenceByBoard] = useState<Record<string, BoardPresenceUser[]>>({});

  const joinedBoardsRef = useRef(new Set<string>());
  const joinedOrganizationsRef = useRef(new Set<string>());
  const isRefreshingAuthRef = useRef(false);
  const authRefreshFailedRef = useRef(false);

  useEffect(() => {
    return tokenStore.subscribe((nextToken) => {
      setAccessToken(nextToken);
    });
  }, []);

  const joinBoard = useCallback(
    (boardId: string) => {
      if (!boardId) {
        return;
      }
      joinedBoardsRef.current.add(boardId);
      if (socketClient.connected) {
        socketClient.emit('board:join', { boardId });
      }
    },
    [socketClient],
  );

  const leaveBoard = useCallback(
    (boardId: string) => {
      if (!boardId) {
        return;
      }
      joinedBoardsRef.current.delete(boardId);
      setPresenceByBoard((prev) => {
        if (!prev[boardId]) {
          return prev;
        }
        const next = { ...prev };
        delete next[boardId];
        return next;
      });
      if (socketClient.connected) {
        socketClient.emit('board:leave', { boardId });
      }
    },
    [socketClient],
  );

  const joinOrganization = useCallback(
    (organizationId: string) => {
      if (!organizationId) {
        return;
      }
      joinedOrganizationsRef.current.add(organizationId);
      if (socketClient.connected) {
        socketClient.emit('organization:join', { organizationId });
      }
    },
    [socketClient],
  );

  const leaveOrganization = useCallback(
    (organizationId: string) => {
      if (!organizationId) {
        return;
      }
      joinedOrganizationsRef.current.delete(organizationId);
      if (socketClient.connected) {
        socketClient.emit('organization:leave', { organizationId });
      }
    },
    [socketClient],
  );

  const updatePresenceStatus = useCallback(
    (boardId: string, nextStatus: PresenceStatus) => {
      if (!boardId || !socketClient.connected) {
        return;
      }
      socketClient.emit('presence:update', { boardId, status: nextStatus });
    },
    [socketClient],
  );

  useEffect(() => {
    const onConnect = () => {
      authRefreshFailedRef.current = false;
      setConnectionStatus('connected');
      for (const boardId of joinedBoardsRef.current) {
        socketClient.emit('board:join', { boardId });
      }
      for (const organizationId of joinedOrganizationsRef.current) {
        socketClient.emit('organization:join', { organizationId });
      }
    };

    const onDisconnect = () => {
      setConnectionStatus('disconnected');
    };

    const onConnectError = (error?: unknown) => {
      if (
        isSocketAuthError(error) &&
        !isRefreshingAuthRef.current &&
        !authRefreshFailedRef.current
      ) {
        isRefreshingAuthRef.current = true;
        setConnectionStatus('reconnecting');

        void refreshSessionToken({ notifyOnFailure: true })
          .then((payload) => {
            socketClient.auth = { token: payload.accessToken };
            if (!socketClient.connected) {
              socketClient.connect();
            }
          })
          .catch(() => {
            authRefreshFailedRef.current = true;
            setConnectionStatus('error');
          })
          .finally(() => {
            isRefreshingAuthRef.current = false;
          });
        return;
      }

      setConnectionStatus('error');
    };

    const onReconnectAttempt = () => {
      setConnectionStatus('reconnecting');
    };

    const onReconnect = () => {
      setConnectionStatus('connected');
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      for (const boardId of joinedBoardsRef.current) {
        void queryClient.invalidateQueries({ queryKey: ['board', boardId] });
        void queryClient.invalidateQueries({ queryKey: ['board-lists', boardId] });
        void queryClient.invalidateQueries({ queryKey: ['board-cards', boardId] });
      }
    };

    const onPresenceState: ServerToClientEvents['presence:state'] = ({ boardId, users }) => {
      setPresenceByBoard((prev) => ({
        ...prev,
        [boardId]: users,
      }));
    };

    const onPresenceJoined: ServerToClientEvents['presence:joined'] = ({
      boardId,
      user: entry,
    }) => {
      setPresenceByBoard((prev) => {
        const current = prev[boardId] ?? [];
        const existingIndex = current.findIndex((item) => item.user.id === entry.user.id);
        const nextList =
          existingIndex >= 0
            ? current.map((item, idx) => (idx === existingIndex ? entry : item))
            : [...current, entry];
        return {
          ...prev,
          [boardId]: nextList,
        };
      });
    };

    const onPresenceLeft: ServerToClientEvents['presence:left'] = ({ boardId, userId }) => {
      setPresenceByBoard((prev) => {
        const current = prev[boardId];
        if (!current) {
          return prev;
        }
        return {
          ...prev,
          [boardId]: current.filter((item) => item.user.id !== userId),
        };
      });
    };

    const onBoardUpdated: ServerToClientEvents['board:updated'] = ({ boardId, organizationId }) => {
      void queryClient.invalidateQueries({ queryKey: ['board', boardId] });
      void queryClient.invalidateQueries({ queryKey: ['boards', organizationId] });
    };

    const onBoardDeleted: ServerToClientEvents['board:deleted'] = ({ boardId, organizationId }) => {
      joinedBoardsRef.current.delete(boardId);
      setPresenceByBoard((prev) => {
        if (!prev[boardId]) {
          return prev;
        }
        const next = { ...prev };
        delete next[boardId];
        return next;
      });
      void queryClient.invalidateQueries({ queryKey: ['boards', organizationId] });
      void queryClient.invalidateQueries({ queryKey: ['board', boardId] });
    };

    const onBoardMembershipChanged: ServerToClientEvents['board:member_added'] = ({
      boardId,
      organizationId,
    }) => {
      void queryClient.invalidateQueries({ queryKey: ['board-members', boardId] });
      void queryClient.invalidateQueries({ queryKey: ['board', boardId] });
      void queryClient.invalidateQueries({ queryKey: ['boards', organizationId] });
    };

    const onBoardMemberRemoved: ServerToClientEvents['board:member_removed'] = ({
      boardId,
      organizationId,
      userId: removedUserId,
    }) => {
      void queryClient.invalidateQueries({ queryKey: ['board-members', boardId] });
      void queryClient.invalidateQueries({ queryKey: ['board', boardId] });
      void queryClient.invalidateQueries({ queryKey: ['boards', organizationId] });
      if (user?.id && removedUserId === user.id) {
        joinedBoardsRef.current.delete(boardId);
      }
    };

    const onOrgMemberRemoved: ServerToClientEvents['organization:member_removed'] = ({
      organizationId,
      userId: removedUserId,
    }) => {
      void queryClient.invalidateQueries({ queryKey: ['organization-members', organizationId] });
      void queryClient.invalidateQueries({ queryKey: ['organizations'] });
      void queryClient.invalidateQueries({ queryKey: ['boards', organizationId] });
      if (user?.id && removedUserId === user.id) {
        void queryClient.invalidateQueries({ queryKey: ['board'] });
      }
    };

    const onOrgDeleted: ServerToClientEvents['organization:deleted'] = ({ organizationId }) => {
      joinedOrganizationsRef.current.delete(organizationId);
      void queryClient.invalidateQueries({ queryKey: ['organizations'] });
      void queryClient.invalidateQueries({ queryKey: ['boards'] });
      void queryClient.invalidateQueries({ queryKey: ['board'] });
      void queryClient.invalidateQueries({ queryKey: ['organization-members', organizationId] });
      void queryClient.invalidateQueries({
        queryKey: ['activity', 'organization', organizationId],
      });
    };

    const isSelfEcho = (actorId?: string): boolean =>
      Boolean(actorId && user?.id && actorId === user.id);

    const onListChanged = (payload: {
      boardId: string;
      actorId?: string;
      list?: List;
      listId?: string;
    }) => {
      if (payload.list) {
        const updatedList = payload.list;
        for (const includeArchived of [false, true]) {
          queryClient.setQueryData<List[]>(
            ['board-lists', payload.boardId, includeArchived],
            (current) => {
              if (!current) {
                return current;
              }
              const exists = current.some((item) => item.id === updatedList.id);
              if (!exists) {
                return updatedList.isArchived && !includeArchived
                  ? current
                  : [...current, updatedList].sort((a, b) => a.position - b.position);
              }
              return current
                .map((item) => (item.id === updatedList.id ? updatedList : item))
                .filter((item) => includeArchived || !item.isArchived);
            },
          );
        }
      } else if (payload.listId) {
        for (const includeArchived of [false, true]) {
          queryClient.setQueryData<List[]>(
            ['board-lists', payload.boardId, includeArchived],
            (current) => current?.filter((item) => item.id !== payload.listId),
          );
        }
      }

      if (!isSelfEcho(payload.actorId)) {
        void queryClient.invalidateQueries({ queryKey: ['board-lists', payload.boardId] });
        void queryClient.invalidateQueries({ queryKey: ['board-cards', payload.boardId] });
      }
    };

    const onCardChanged = (payload: {
      boardId: string;
      actorId?: string;
      cardId?: string;
      card?: Card;
      toListId?: string;
      position?: number;
    }) => {
      const cardId = payload.cardId ?? payload.card?.id;

      if (payload.card) {
        const updatedCard = payload.card;
        for (const includeArchived of [false, true]) {
          queryClient.setQueryData<PaginatedResult<Card>>(
            ['board-cards', payload.boardId, includeArchived],
            (current) => {
              if (!current) {
                return current;
              }
              const exists = current.items.some((item) => item.id === updatedCard.id);
              const nextItems = exists
                ? current.items
                    .map((item) => (item.id === updatedCard.id ? updatedCard : item))
                    .filter((item) => includeArchived || !item.isArchived)
                : updatedCard.isArchived && !includeArchived
                  ? current.items
                  : [...current.items, updatedCard];
              return { ...current, items: nextItems };
            },
          );
        }
      } else if (payload.toListId !== undefined && payload.position !== undefined && cardId) {
        for (const includeArchived of [false, true]) {
          queryClient.setQueryData<PaginatedResult<Card>>(
            ['board-cards', payload.boardId, includeArchived],
            (current) => {
              if (!current) {
                return current;
              }
              return {
                ...current,
                items: current.items.map((item) =>
                  item.id === cardId
                    ? { ...item, listId: payload.toListId!, position: payload.position! }
                    : item,
                ),
              };
            },
          );
        }
      }

      if (!isSelfEcho(payload.actorId)) {
        void queryClient.invalidateQueries({ queryKey: ['board-cards', payload.boardId] });
        if (cardId) {
          void queryClient.invalidateQueries({ queryKey: ['card-detail', cardId] });
        }
      }
    };

    const onCommentChanged = (payload: {
      boardId: string;
      cardId?: string;
      comment?: { cardId: string };
    }) => {
      const cardId = payload.cardId ?? payload.comment?.cardId;
      if (cardId) {
        void queryClient.invalidateQueries({ queryKey: ['card-comments', cardId] });
        void queryClient.invalidateQueries({ queryKey: ['card-detail', cardId] });
      }
      void queryClient.invalidateQueries({ queryKey: ['board-cards', payload.boardId] });
    };

    const onLabelChanged = ({ boardId }: { boardId: string }) => {
      void queryClient.invalidateQueries({ queryKey: ['board-labels', boardId] });
      void queryClient.invalidateQueries({ queryKey: ['board-cards', boardId] });
    };

    const onActivityCreated: ServerToClientEvents['activity:created'] = ({ activity }) => {
      if (activity.boardId) {
        void queryClient.invalidateQueries({
          queryKey: ['activity', 'board', activity.boardId],
        });
      }
      void queryClient.invalidateQueries({
        queryKey: ['activity', 'organization', activity.organizationId],
      });
      if (activity.cardId) {
        void queryClient.invalidateQueries({
          queryKey: ['activity', 'card', activity.cardId],
        });
      }
    };

    const onNotificationCreated: ServerToClientEvents['notification:created'] = ({
      notification,
    }) => {
      queryClient.setQueryData<NotificationUnreadCount>(
        ['notifications', 'unread-count'],
        (current) =>
          current ? { unreadCount: current.unreadCount + (notification.isRead ? 0 : 1) } : current,
      );
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      showToast({
        variant: 'info',
        title: notification.title,
        message: notification.message,
      });
    };

    socketClient.on('connect', onConnect);
    socketClient.on('disconnect', onDisconnect);
    socketClient.on('connect_error', onConnectError);
    socketClient.io.on('reconnect_attempt', onReconnectAttempt);
    socketClient.io.on('reconnect', onReconnect);

    socketClient.on('presence:state', onPresenceState);
    socketClient.on('presence:joined', onPresenceJoined);
    socketClient.on('presence:left', onPresenceLeft);
    socketClient.on('board:updated', onBoardUpdated);
    socketClient.on('board:deleted', onBoardDeleted);
    socketClient.on('board:member_added', onBoardMembershipChanged);
    socketClient.on('board:member_updated', onBoardMembershipChanged);
    socketClient.on('board:member_removed', onBoardMemberRemoved);
    socketClient.on('organization:member_removed', onOrgMemberRemoved);
    socketClient.on('organization:deleted', onOrgDeleted);

    socketClient.on('list:created', onListChanged);
    socketClient.on('list:updated', onListChanged);
    socketClient.on('list:reordered', onListChanged);
    socketClient.on('list:deleted', onListChanged);

    socketClient.on('card:created', onCardChanged);
    socketClient.on('card:updated', onCardChanged);
    socketClient.on('card:moved', onCardChanged);
    socketClient.on('card:deleted', onCardChanged);
    socketClient.on('card:label_added', onCardChanged);
    socketClient.on('card:label_removed', onCardChanged);

    socketClient.on('comment:created', onCommentChanged);
    socketClient.on('comment:updated', onCommentChanged);
    socketClient.on('comment:deleted', onCommentChanged);

    socketClient.on('label:created', onLabelChanged);
    socketClient.on('label:updated', onLabelChanged);
    socketClient.on('label:deleted', onLabelChanged);

    socketClient.on('activity:created', onActivityCreated);
    socketClient.on('notification:created', onNotificationCreated);

    return () => {
      socketClient.off('connect', onConnect);
      socketClient.off('disconnect', onDisconnect);
      socketClient.off('connect_error', onConnectError);
      socketClient.io.off('reconnect_attempt', onReconnectAttempt);
      socketClient.io.off('reconnect', onReconnect);

      socketClient.off('presence:state', onPresenceState);
      socketClient.off('presence:joined', onPresenceJoined);
      socketClient.off('presence:left', onPresenceLeft);
      socketClient.off('board:updated', onBoardUpdated);
      socketClient.off('board:deleted', onBoardDeleted);
      socketClient.off('board:member_added', onBoardMembershipChanged);
      socketClient.off('board:member_updated', onBoardMembershipChanged);
      socketClient.off('board:member_removed', onBoardMemberRemoved);
      socketClient.off('organization:member_removed', onOrgMemberRemoved);
      socketClient.off('organization:deleted', onOrgDeleted);

      socketClient.off('list:created', onListChanged);
      socketClient.off('list:updated', onListChanged);
      socketClient.off('list:reordered', onListChanged);
      socketClient.off('list:deleted', onListChanged);

      socketClient.off('card:created', onCardChanged);
      socketClient.off('card:updated', onCardChanged);
      socketClient.off('card:moved', onCardChanged);
      socketClient.off('card:deleted', onCardChanged);
      socketClient.off('card:label_added', onCardChanged);
      socketClient.off('card:label_removed', onCardChanged);

      socketClient.off('comment:created', onCommentChanged);
      socketClient.off('comment:updated', onCommentChanged);
      socketClient.off('comment:deleted', onCommentChanged);

      socketClient.off('label:created', onLabelChanged);
      socketClient.off('label:updated', onLabelChanged);
      socketClient.off('label:deleted', onLabelChanged);

      socketClient.off('activity:created', onActivityCreated);
      socketClient.off('notification:created', onNotificationCreated);
    };
  }, [queryClient, showToast, socketClient, user?.id]);

  useEffect(() => {
    if (!autoConnect) {
      return;
    }

    if (status === 'authenticated' && user && accessToken) {
      authRefreshFailedRef.current = false;
      socketClient.auth = { token: accessToken };
      if (!socketClient.connected) {
        setConnectionStatus('connecting');
        socketClient.connect();
      }
      return;
    }

    if (status === 'unauthenticated') {
      authRefreshFailedRef.current = false;
      joinedBoardsRef.current.clear();
      joinedOrganizationsRef.current.clear();
      setPresenceByBoard({});
      setConnectionStatus('disconnected');
      if (socketClient.connected) {
        socketClient.disconnect();
      }
    }
  }, [accessToken, autoConnect, socketClient, status, user]);

  useEffect(() => {
    return () => {
      if (autoConnect && socketClient.connected) {
        socketClient.disconnect();
      }
    };
  }, [autoConnect, socketClient]);

  const getBoardPresence = useCallback(
    (boardId: string | undefined) => (boardId ? (presenceByBoard[boardId] ?? []) : []),
    [presenceByBoard],
  );

  const value = useMemo(
    () => ({
      connectionStatus,
      presenceByBoard,
      joinBoard,
      leaveBoard,
      joinOrganization,
      leaveOrganization,
      updatePresenceStatus,
      getBoardPresence,
    }),
    [
      connectionStatus,
      presenceByBoard,
      joinBoard,
      leaveBoard,
      joinOrganization,
      leaveOrganization,
      updatePresenceStatus,
      getBoardPresence,
    ],
  );

  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export type RealtimeSocketEmits = keyof ClientToServerEvents;
