import { useContext, useEffect } from 'react';
import { RealtimeContext, type RealtimeContextValue } from '../context/RealtimeContext';

export function useRealtime(): RealtimeContextValue {
  const ctx = useContext(RealtimeContext);
  if (!ctx) {
    throw new Error('useRealtime must be used within SocketProvider');
  }
  return ctx;
}

export function useBoardRealtime(boardId: string | undefined, organizationId: string | undefined) {
  const {
    connectionStatus,
    joinBoard,
    leaveBoard,
    joinOrganization,
    leaveOrganization,
    getBoardPresence,
  } = useRealtime();

  useEffect(() => {
    if (!boardId) {
      return;
    }
    joinBoard(boardId);
    return () => {
      leaveBoard(boardId);
    };
  }, [boardId, joinBoard, leaveBoard]);

  useEffect(() => {
    if (!organizationId) {
      return;
    }
    joinOrganization(organizationId);
    return () => {
      leaveOrganization(organizationId);
    };
  }, [organizationId, joinOrganization, leaveOrganization]);

  return {
    connectionStatus,
    onlineUsers: getBoardPresence(boardId),
  };
}

export function useOrganizationRealtime(organizationId: string | undefined) {
  const { connectionStatus, joinOrganization, leaveOrganization } = useRealtime();

  useEffect(() => {
    if (!organizationId) {
      return;
    }
    joinOrganization(organizationId);
    return () => {
      leaveOrganization(organizationId);
    };
  }, [organizationId, joinOrganization, leaveOrganization]);

  return { connectionStatus };
}
