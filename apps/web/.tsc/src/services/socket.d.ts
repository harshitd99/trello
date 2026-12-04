import { type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@trello/types';
export type TypedClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
export declare const socket: TypedClientSocket;
//# sourceMappingURL=socket.d.ts.map