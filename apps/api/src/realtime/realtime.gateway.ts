import type {
  ActivityDto,
  Board,
  BoardMemberDto,
  Card,
  CommentDto,
  ID,
  ISODateString,
  Label,
  List,
  Notification,
} from '@trello/types';

export type RealtimeDomainDetail =
  | { event: 'board:updated'; board: Board }
  | { event: 'board:deleted' }
  | { event: 'board:member_added'; member: BoardMemberDto }
  | { event: 'board:member_updated'; member: BoardMemberDto }
  | { event: 'board:member_removed'; memberId: ID; userId: ID }
  | { event: 'organization:member_removed'; userId: ID }
  | { event: 'organization:deleted' }
  | { event: 'list:created'; list: List }
  | { event: 'list:updated'; list: List }
  | { event: 'list:reordered'; listIds: ID[] }
  | { event: 'list:deleted'; listId: ID }
  | { event: 'card:created'; card: Card }
  | { event: 'card:updated'; card: Card }
  | {
      event: 'card:moved';
      cardId: ID;
      fromListId: ID;
      toListId: ID;
      position: number;
    }
  | { event: 'card:deleted'; cardId: ID; listId: ID }
  | { event: 'card:label_added'; cardId: ID; labelId: ID }
  | { event: 'card:label_removed'; cardId: ID; labelId: ID }
  | { event: 'comment:created'; comment: CommentDto }
  | { event: 'comment:updated'; comment: CommentDto }
  | { event: 'comment:deleted'; commentId: ID; cardId: ID }
  | { event: 'label:created'; label: Label }
  | { event: 'label:updated'; label: Label }
  | { event: 'label:deleted'; labelId: ID };

export interface RealtimeDispatchPacket {
  actorId: ID;
  organizationId: ID;
  boardId: ID | null;
  timestamp: ISODateString;
  detail?: RealtimeDomainDetail;
  activity: ActivityDto | null;
  notifications: readonly Notification[];
}

export type RealtimePacketListener = (packet: RealtimeDispatchPacket) => void;

export class RealtimeGateway {
  private readonly listeners = new Set<RealtimePacketListener>();

  subscribe(listener: RealtimePacketListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  publish(packet: RealtimeDispatchPacket): void {
    for (const listener of this.listeners) {
      listener(packet);
    }
  }
}

export function createRealtimeGateway(): RealtimeGateway {
  return new RealtimeGateway();
}
