import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@trello/types';

export type TypedClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const socketUrl =
  import.meta.env.VITE_SOCKET_URL?.trim() ||
  (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:4000');

export const socket: TypedClientSocket = io(socketUrl, {
  autoConnect: false,
  withCredentials: true,
  transports: ['websocket', 'polling'],
});
