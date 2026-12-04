import type { BoardPresenceUser } from '@trello/types';
import type { RealtimeConnectionStatus } from '../context/RealtimeContext';
export interface BoardPresenceBarProps {
    connectionStatus: RealtimeConnectionStatus;
    users: readonly BoardPresenceUser[];
}
export declare function BoardPresenceBar({ connectionStatus, users }: BoardPresenceBarProps): import("react").JSX.Element;
//# sourceMappingURL=BoardPresenceBar.d.ts.map