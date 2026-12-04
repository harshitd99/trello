import type { BoardPresenceUser, PresenceStatus } from '@trello/types';
export type RealtimeConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';
export interface RealtimeContextValue {
    connectionStatus: RealtimeConnectionStatus;
    presenceByBoard: Readonly<Record<string, BoardPresenceUser[]>>;
    joinBoard: (boardId: string) => void;
    leaveBoard: (boardId: string) => void;
    joinOrganization: (organizationId: string) => void;
    leaveOrganization: (organizationId: string) => void;
    updatePresenceStatus: (boardId: string, status: PresenceStatus) => void;
    getBoardPresence: (boardId: string | undefined) => BoardPresenceUser[];
}
export declare const RealtimeContext: import("react").Context<RealtimeContextValue | null>;
//# sourceMappingURL=RealtimeContext.d.ts.map