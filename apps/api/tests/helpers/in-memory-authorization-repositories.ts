import type {
  Board,
  BoardMembership,
  Card,
  Comment,
  List,
  Organization,
  OrganizationMembership,
  User,
} from '@trello/types';
import type {
  BoardLookupRepository,
  BoardMembershipLookupRepository,
  CardLookupRepository,
  CommentLookupRepository,
  ListLookupRepository,
  OrganizationLookupRepository,
  OrganizationMembershipLookupRepository,
} from '../../src/authorization/index.js';

export class InMemoryOrganizationRepository implements OrganizationLookupRepository {
  private readonly items = new Map<string, Organization>();

  seed(org: Organization): void {
    this.items.set(org.id, { ...org });
  }

  async findById(organizationId: string): Promise<Organization | null> {
    const item = this.items.get(organizationId);
    return item ? { ...item } : null;
  }
}

export class InMemoryOrganizationMembershipRepository implements OrganizationMembershipLookupRepository {
  private readonly items = new Map<string, OrganizationMembership>();

  seed(membership: OrganizationMembership): void {
    this.items.set(membership.id, { ...membership });
  }

  async findById(membershipId: string): Promise<OrganizationMembership | null> {
    const item = this.items.get(membershipId);
    return item ? { ...item } : null;
  }

  async findByOrganizationAndUser(
    organizationId: string,
    userId: string,
  ): Promise<OrganizationMembership | null> {
    for (const item of this.items.values()) {
      if (item.organizationId === organizationId && item.userId === userId) {
        return { ...item };
      }
    }
    return null;
  }
}

export class InMemoryBoardRepository implements BoardLookupRepository {
  private readonly items = new Map<string, Board>();

  seed(board: Board): void {
    this.items.set(board.id, { ...board });
  }

  async findById(boardId: string): Promise<Board | null> {
    const item = this.items.get(boardId);
    return item ? { ...item } : null;
  }
}

export class InMemoryBoardMembershipRepository implements BoardMembershipLookupRepository {
  private readonly items = new Map<string, BoardMembership>();

  seed(membership: BoardMembership): void {
    this.items.set(membership.id, { ...membership });
  }

  async findById(membershipId: string): Promise<BoardMembership | null> {
    const item = this.items.get(membershipId);
    return item ? { ...item } : null;
  }

  async findByBoardAndUser(boardId: string, userId: string): Promise<BoardMembership | null> {
    for (const item of this.items.values()) {
      if (item.boardId === boardId && item.userId === userId) {
        return { ...item };
      }
    }
    return null;
  }
}

export class InMemoryListRepository implements ListLookupRepository {
  private readonly items = new Map<string, List>();

  seed(list: List): void {
    this.items.set(list.id, { ...list });
  }

  async findById(listId: string): Promise<List | null> {
    const item = this.items.get(listId);
    return item ? { ...item } : null;
  }
}

export class InMemoryCardRepository implements CardLookupRepository {
  private readonly items = new Map<string, Card>();

  seed(card: Card): void {
    this.items.set(card.id, { ...card });
  }

  async findById(cardId: string): Promise<Card | null> {
    const item = this.items.get(cardId);
    return item ? { ...item } : null;
  }
}

export class InMemoryCommentRepository implements CommentLookupRepository {
  private readonly items = new Map<string, Comment>();

  seed(comment: Comment): void {
    this.items.set(comment.id, { ...comment });
  }

  async findById(commentId: string): Promise<Comment | null> {
    const item = this.items.get(commentId);
    return item ? { ...item } : null;
  }
}

const NOW = '2026-12-04T00:00:00.000Z';

function makeUser(id: string, username: string, status: User['status'] = 'active'): User {
  return {
    id,
    username,
    email: `${username}@example.com`,
    name: username,
    status,
    globalRole: 'user',
    createdAt: NOW,
    updatedAt: NOW,
  };
}

export function createAuthorizationTestFixture() {
  const users = {
    alice: makeUser('507f1f77bcf86cd799439001', 'alice'),
    bob: makeUser('507f1f77bcf86cd799439002', 'bob'),
    carol: makeUser('507f1f77bcf86cd799439003', 'carol'),
    eve: makeUser('507f1f77bcf86cd799439004', 'eve'),
    frank: makeUser('507f1f77bcf86cd799439005', 'frank'),
    dave: makeUser('507f1f77bcf86cd799439006', 'dave'),
    disabled: makeUser('507f1f77bcf86cd799439007', 'disabled_user', 'disabled'),
  };

  const orgs: Record<'orgA' | 'orgB', Organization> = {
    orgA: {
      id: '507f1f77bcf86cd799439101',
      name: 'Org Alpha',
      slug: 'org-alpha',
      ownerId: users.alice.id,
      createdAt: NOW,
      updatedAt: NOW,
    },
    orgB: {
      id: '507f1f77bcf86cd799439102',
      name: 'Org Beta',
      slug: 'org-beta',
      ownerId: users.dave.id,
      createdAt: NOW,
      updatedAt: NOW,
    },
  };

  const orgMemberships: Record<string, OrganizationMembership> = {
    aliceOrgA: {
      id: '507f1f77bcf86cd799439201',
      organizationId: orgs.orgA.id,
      userId: users.alice.id,
      role: 'owner',
      createdAt: NOW,
      updatedAt: NOW,
    },
    bobOrgA: {
      id: '507f1f77bcf86cd799439202',
      organizationId: orgs.orgA.id,
      userId: users.bob.id,
      role: 'admin',
      createdAt: NOW,
      updatedAt: NOW,
    },
    carolOrgA: {
      id: '507f1f77bcf86cd799439203',
      organizationId: orgs.orgA.id,
      userId: users.carol.id,
      role: 'member',
      createdAt: NOW,
      updatedAt: NOW,
    },
    eveOrgA: {
      id: '507f1f77bcf86cd799439204',
      organizationId: orgs.orgA.id,
      userId: users.eve.id,
      role: 'member',
      createdAt: NOW,
      updatedAt: NOW,
    },
    frankOrgA: {
      id: '507f1f77bcf86cd799439205',
      organizationId: orgs.orgA.id,
      userId: users.frank.id,
      role: 'viewer',
      createdAt: NOW,
      updatedAt: NOW,
    },
    daveOrgB: {
      id: '507f1f77bcf86cd799439206',
      organizationId: orgs.orgB.id,
      userId: users.dave.id,
      role: 'owner',
      createdAt: NOW,
      updatedAt: NOW,
    },
  };

  const boards: Record<'boardA1' | 'boardA2' | 'boardB1', Board> = {
    boardA1: {
      id: '507f1f77bcf86cd799439301',
      organizationId: orgs.orgA.id,
      name: 'Alpha Product Board',
      createdById: users.alice.id,
      isArchived: false,
      createdAt: NOW,
      updatedAt: NOW,
    },
    boardA2: {
      id: '507f1f77bcf86cd799439302',
      organizationId: orgs.orgA.id,
      name: 'Alpha Private Board',
      createdById: users.eve.id,
      isArchived: false,
      createdAt: NOW,
      updatedAt: NOW,
    },
    boardB1: {
      id: '507f1f77bcf86cd799439303',
      organizationId: orgs.orgB.id,
      name: 'Beta Board',
      createdById: users.dave.id,
      isArchived: false,
      createdAt: NOW,
      updatedAt: NOW,
    },
  };

  const boardMemberships: Record<string, BoardMembership> = {
    aliceBoardA1: {
      id: '507f1f77bcf86cd799439401',
      boardId: boards.boardA1.id,
      organizationId: orgs.orgA.id,
      userId: users.alice.id,
      role: 'admin',
      createdAt: NOW,
      updatedAt: NOW,
    },
    bobBoardA1: {
      id: '507f1f77bcf86cd799439402',
      boardId: boards.boardA1.id,
      organizationId: orgs.orgA.id,
      userId: users.bob.id,
      role: 'member',
      createdAt: NOW,
      updatedAt: NOW,
    },
    carolBoardA1: {
      id: '507f1f77bcf86cd799439403',
      boardId: boards.boardA1.id,
      organizationId: orgs.orgA.id,
      userId: users.carol.id,
      role: 'viewer',
      createdAt: NOW,
      updatedAt: NOW,
    },
    frankBoardA1: {
      id: '507f1f77bcf86cd799439404',
      boardId: boards.boardA1.id,
      organizationId: orgs.orgA.id,
      userId: users.frank.id,
      role: 'viewer',
      createdAt: NOW,
      updatedAt: NOW,
    },
    eveBoardA2: {
      id: '507f1f77bcf86cd799439405',
      boardId: boards.boardA2.id,
      organizationId: orgs.orgA.id,
      userId: users.eve.id,
      role: 'admin',
      createdAt: NOW,
      updatedAt: NOW,
    },
    daveBoardB1: {
      id: '507f1f77bcf86cd799439406',
      boardId: boards.boardB1.id,
      organizationId: orgs.orgB.id,
      userId: users.dave.id,
      role: 'admin',
      createdAt: NOW,
      updatedAt: NOW,
    },
  };

  const lists: Record<'listA1' | 'listA1Target' | 'listA2' | 'listB1', List> = {
    listA1: {
      id: '507f1f77bcf86cd799439501',
      boardId: boards.boardA1.id,
      organizationId: orgs.orgA.id,
      name: 'To Do',
      position: 0,
      isArchived: false,
      createdAt: NOW,
      updatedAt: NOW,
    },
    listA1Target: {
      id: '507f1f77bcf86cd799439502',
      boardId: boards.boardA1.id,
      organizationId: orgs.orgA.id,
      name: 'In Progress',
      position: 1,
      isArchived: false,
      createdAt: NOW,
      updatedAt: NOW,
    },
    listA2: {
      id: '507f1f77bcf86cd799439503',
      boardId: boards.boardA2.id,
      organizationId: orgs.orgA.id,
      name: 'Private List',
      position: 0,
      isArchived: false,
      createdAt: NOW,
      updatedAt: NOW,
    },
    listB1: {
      id: '507f1f77bcf86cd799439504',
      boardId: boards.boardB1.id,
      organizationId: orgs.orgB.id,
      name: 'Beta To Do',
      position: 0,
      isArchived: false,
      createdAt: NOW,
      updatedAt: NOW,
    },
  };

  const cards: Record<'cardA1' | 'cardB1', Card> = {
    cardA1: {
      id: '507f1f77bcf86cd799439601',
      listId: lists.listA1.id,
      boardId: boards.boardA1.id,
      organizationId: orgs.orgA.id,
      title: 'Implement auth',
      position: 0,
      assigneeIds: [users.bob.id],
      labelIds: [],
      dueDate: null,
      isArchived: false,
      createdById: users.alice.id,
      createdAt: NOW,
      updatedAt: NOW,
    },
    cardB1: {
      id: '507f1f77bcf86cd799439602',
      listId: lists.listB1.id,
      boardId: boards.boardB1.id,
      organizationId: orgs.orgB.id,
      title: 'Beta task',
      position: 0,
      assigneeIds: [],
      labelIds: [],
      dueDate: null,
      isArchived: false,
      createdById: users.dave.id,
      createdAt: NOW,
      updatedAt: NOW,
    },
  };

  const comments: Record<'commentByBob' | 'commentByAlice' | 'commentB1', Comment> = {
    commentByBob: {
      id: '507f1f77bcf86cd799439701',
      cardId: cards.cardA1.id,
      listId: lists.listA1.id,
      boardId: boards.boardA1.id,
      organizationId: orgs.orgA.id,
      authorId: users.bob.id,
      content: 'Working on this now',
      editedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    },
    commentByAlice: {
      id: '507f1f77bcf86cd799439702',
      cardId: cards.cardA1.id,
      listId: lists.listA1.id,
      boardId: boards.boardA1.id,
      organizationId: orgs.orgA.id,
      authorId: users.alice.id,
      content: 'Please check edge cases',
      editedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    },
    commentB1: {
      id: '507f1f77bcf86cd799439703',
      cardId: cards.cardB1.id,
      listId: lists.listB1.id,
      boardId: boards.boardB1.id,
      organizationId: orgs.orgB.id,
      authorId: users.dave.id,
      content: 'Beta comment',
      editedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    },
  };

  const organizationRepository = new InMemoryOrganizationRepository();
  Object.values(orgs).forEach((o) => organizationRepository.seed(o));

  const organizationMembershipRepository = new InMemoryOrganizationMembershipRepository();
  Object.values(orgMemberships).forEach((m) => organizationMembershipRepository.seed(m));

  const boardRepository = new InMemoryBoardRepository();
  Object.values(boards).forEach((b) => boardRepository.seed(b));

  const boardMembershipRepository = new InMemoryBoardMembershipRepository();
  Object.values(boardMemberships).forEach((m) => boardMembershipRepository.seed(m));

  const listRepository = new InMemoryListRepository();
  Object.values(lists).forEach((l) => listRepository.seed(l));

  const cardRepository = new InMemoryCardRepository();
  Object.values(cards).forEach((c) => cardRepository.seed(c));

  const commentRepository = new InMemoryCommentRepository();
  Object.values(comments).forEach((c) => commentRepository.seed(c));

  return {
    users,
    orgs,
    orgMemberships,
    boards,
    boardMemberships,
    lists,
    cards,
    comments,
    repositories: {
      organizationRepository,
      organizationMembershipRepository,
      boardRepository,
      boardMembershipRepository,
      listRepository,
      cardRepository,
      commentRepository,
    },
  };
}
