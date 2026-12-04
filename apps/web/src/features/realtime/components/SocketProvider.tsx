import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type {
  BoardPresenceUser,
  ClientToServerEvents,
  PresenceStatus,
  ServerToClientEvents,
} from '@trello/types';
import { useToast } from '../../../components';
import { socket as defaultSocket, type TypedClientSocket } from '../../../services/socket';
import { tokenStore } from '../../../services/tokenStore';
import { useAuth } from '../../auth';
import { RealtimeContext, type RealtimeConnectionStatus } from '../context/RealtimeContext';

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

    const onConnectError = () => {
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

    const onListChanged = ({ boardId }: { boardId: string }) => {
      void queryClient.invalidateQueries({ queryKey: ['board-lists', boardId] });
      void queryClient.invalidateQueries({ queryKey: ['board-cards', boardId] });
    };

    const onCardChanged = (payload: {
      boardId: string;
      cardId?: string;
      card?: { id: string };
    }) => {
      void queryClient.invalidateQueries({ queryKey: ['board-cards', payload.boardId] });
      const cardId = payload.cardId ?? payload.card?.id;
      if (cardId) {
        void queryClient.invalidateQueries({ queryKey: ['card-detail', cardId] });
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
      socketClient.auth = { token: accessToken };
      if (!socketClient.connected) {
        setConnectionStatus('connecting');
        socketClient.connect();
      }
      return;
    }

    if (status === 'unauthenticated') {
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
