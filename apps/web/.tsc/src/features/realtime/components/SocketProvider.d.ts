import { type ReactNode } from 'react';
import type { ClientToServerEvents } from '@trello/types';
import { type TypedClientSocket } from '../../../services/socket';
export interface SocketProviderProps {
    children: ReactNode;
    socketClient?: TypedClientSocket;
    autoConnect?: boolean;
}
export declare function SocketProvider({ children, socketClient, autoConnect, }: SocketProviderProps): import("react").JSX.Element;
export type RealtimeSocketEmits = keyof ClientToServerEvents;
//# sourceMappingURL=SocketProvider.d.ts.map