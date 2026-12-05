export { BoardPresenceRegistry, type JoinPresenceResult } from './presence.store.js';
export {
  createRealtimeGateway,
  RealtimeGateway,
  type RealtimeDispatchPacket,
  type RealtimeDomainDetail,
  type RealtimePacketListener,
} from './realtime.gateway.js';
export {
  boardRoom,
  createRealtimeServer,
  organizationRoom,
  userRoom,
  type CreateRealtimeServerOptions,
  type RealtimeServerHandle,
  type SocketData,
  type SocketEventRateLimitOptions,
  type TypedSocket,
  type TypedSocketServer,
} from './socket.server.js';
