import type { BoardPresenceUser, PresenceStatus, UserSummary } from '@trello/types';

interface PresenceEntry {
  user: UserSummary;
  status: PresenceStatus;
  lastSeenAt: string;
  socketIds: Set<string>;
}

export interface JoinPresenceResult {
  users: BoardPresenceUser[];
  joinedUser: BoardPresenceUser;
  isNewUserOnBoard: boolean;
}

export class BoardPresenceRegistry {
  private readonly boards = new Map<string, Map<string, PresenceEntry>>();
  private readonly socketBoards = new Map<string, Set<string>>();

  joinBoard(boardId: string, socketId: string, user: UserSummary): JoinPresenceResult {
    let boardMap = this.boards.get(boardId);
    if (!boardMap) {
      boardMap = new Map();
      this.boards.set(boardId, boardMap);
    }

    let socketSet = this.socketBoards.get(socketId);
    if (!socketSet) {
      socketSet = new Set();
      this.socketBoards.set(socketId, socketSet);
    }
    socketSet.add(boardId);

    const now = new Date().toISOString();
    const existing = boardMap.get(user.id);
    const isNewUserOnBoard = !existing;

    if (existing) {
      existing.user = user;
      existing.lastSeenAt = now;
      existing.status = 'online';
      existing.socketIds.add(socketId);
    } else {
      boardMap.set(user.id, {
        user,
        status: 'online',
        lastSeenAt: now,
        socketIds: new Set([socketId]),
      });
    }

    const updated = boardMap.get(user.id)!;
    return {
      users: this.getBoardUsers(boardId),
      joinedUser: {
        user: updated.user,
        status: updated.status,
        lastSeenAt: updated.lastSeenAt,
      },
      isNewUserOnBoard,
    };
  }

  updateStatus(boardId: string, userId: string, status: PresenceStatus): BoardPresenceUser | null {
    const entry = this.boards.get(boardId)?.get(userId);
    if (!entry) {
      return null;
    }

    entry.status = status;
    entry.lastSeenAt = new Date().toISOString();
    return {
      user: entry.user,
      status: entry.status,
      lastSeenAt: entry.lastSeenAt,
    };
  }

  leaveBoard(boardId: string, socketId: string, userId: string): { removedUserId: string | null } {
    this.socketBoards.get(socketId)?.delete(boardId);
    if (this.socketBoards.get(socketId)?.size === 0) {
      this.socketBoards.delete(socketId);
    }

    const boardMap = this.boards.get(boardId);
    if (!boardMap) {
      return { removedUserId: null };
    }

    const entry = boardMap.get(userId);
    if (!entry) {
      return { removedUserId: null };
    }

    entry.socketIds.delete(socketId);
    if (entry.socketIds.size > 0) {
      return { removedUserId: null };
    }

    boardMap.delete(userId);
    if (boardMap.size === 0) {
      this.boards.delete(boardId);
    }

    return { removedUserId: userId };
  }

  removeSocket(socketId: string, userId: string): string[] {
    const joined = this.socketBoards.get(socketId);
    if (!joined) {
      return [];
    }

    const boardIds = Array.from(joined);
    const removedBoards: string[] = [];

    for (const boardId of boardIds) {
      const { removedUserId } = this.leaveBoard(boardId, socketId, userId);
      if (removedUserId) {
        removedBoards.push(boardId);
      }
    }

    return removedBoards;
  }

  getBoardUsers(boardId: string): BoardPresenceUser[] {
    const boardMap = this.boards.get(boardId);
    if (!boardMap) {
      return [];
    }

    return Array.from(boardMap.values()).map((entry) => ({
      user: entry.user,
      status: entry.status,
      lastSeenAt: entry.lastSeenAt,
    }));
  }
}
