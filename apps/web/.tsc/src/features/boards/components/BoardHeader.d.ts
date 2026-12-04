import type { BoardPresenceUser } from '@trello/types';
import { type RealtimeConnectionStatus } from '../../realtime';
import type { BoardSummary } from '../types';
export type BoardWorkspaceTab = 'overview' | 'members' | 'activity' | 'settings';
export interface BoardHeaderProps {
    board: BoardSummary;
    organizationName?: string;
    canManageSettings: boolean;
    activeTab: BoardWorkspaceTab;
    onSelectTab: (tab: BoardWorkspaceTab) => void;
    connectionStatus?: RealtimeConnectionStatus;
    onlineUsers?: readonly BoardPresenceUser[];
}
export declare function BoardHeader({ board, organizationName, canManageSettings, activeTab, onSelectTab, connectionStatus, onlineUsers, }: BoardHeaderProps): import("react").JSX.Element;
//# sourceMappingURL=BoardHeader.d.ts.map