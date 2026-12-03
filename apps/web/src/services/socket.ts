import { io, type Socket } from 'socket.io-client';

const socketUrl =
  import.meta.env.VITE_SOCKET_URL ??
  (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:4000');

export const socket: Socket = io(socketUrl, {
  autoConnect: false,
});
