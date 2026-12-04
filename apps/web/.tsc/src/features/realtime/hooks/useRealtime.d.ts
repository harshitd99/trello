import { type RealtimeContextValue } from '../context/RealtimeContext';
export declare function useRealtime(): RealtimeContextValue;
export declare function useBoardRealtime(boardId: string | undefined, organizationId: string | undefined): {
    connectionStatus: import("..").RealtimeConnectionStatus;
    onlineUsers: import("@trello/types").BoardPresenceUser[];
};
export declare function useOrganizationRealtime(organizationId: string | undefined): {
    connectionStatus: import("..").RealtimeConnectionStatus;
};
//# sourceMappingURL=useRealtime.d.ts.map