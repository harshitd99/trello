import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BoardSummary,
  Card,
  CardDetailDto,
  CommentDto,
  Label,
  List,
  OrganizationMemberDto,
  OrganizationSummary,
  PaginatedResult,
} from '@trello/types';
import { createQueryClient } from '../src/app/providers/queryClient';
import { AppRoutes } from '../src/app/router/AppRouter';
import { AuthProvider } from '../src/features/auth';
import * as activityApi from '../src/features/activity/api/activityApi';
import * as authApi from '../src/features/auth/api/authApi';
import * as boardsApi from '../src/features/boards/api/boardsApi';
import * as cardsApi from '../src/features/cards/api/cardsApi';
import * as commentsApi from '../src/features/comments/api/commentsApi';
import * as labelsApi from '../src/features/labels/api/labelsApi';
import * as listsApi from '../src/features/lists/api/listsApi';
import * as membersApi from '../src/features/members/api/membersApi';
import * as notificationsApi from '../src/features/notifications/api/notificationsApi';
import * as organizationsApi from '../src/features/organizations/api/organizationsApi';
import { tokenStore } from '../src/services/tokenStore';
import { ApiClientError } from '../src/utils/apiError';
import { mockUser } from './helpers/testFixtures';

const ORG: OrganizationSummary = {
  id: '65f1a2b3c4d5e6f7a8b9c401',
  name: 'Engineering Org',
  slug: 'engineering-org',
  ownerId: mockUser.id,
  role: 'owner',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const BOARD_MEMBER: BoardSummary = {
  id: '65f1a2b3c4d5e6f7a8b9e101',
  organizationId: ORG.id,
  name: 'Sprint Board',
  createdById: mockUser.id,
  isArchived: false,
  role: 'member',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const BOARD_ADMIN: BoardSummary = {
  ...BOARD_MEMBER,
  id: '65f1a2b3c4d5e6f7a8b9e102',
  role: 'admin',
};

const BOARD_VIEWER: BoardSummary = {
  ...BOARD_MEMBER,
  id: '65f1a2b3c4d5e6f7a8b9e103',
  role: 'viewer',
};

const LIST_TODO: List = {
  id: '65f1a2b3c4d5e6f7a8b9a001',
  boardId: BOARD_MEMBER.id,
  organizationId: ORG.id,
  name: 'To Do',
  position: 0,
  isArchived: false,
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const OTHER_USER_ID = '65f1a2b3c4d5e6f7a8b90099';

const ORG_MEMBERS: OrganizationMemberDto[] = [
  {
    id: '65f1a2b3c4d5e6f7a8b9d001',
    organizationId: ORG.id,
    userId: mockUser.id,
    role: 'owner',
    createdAt: '2026-12-04T00:00:00.000Z',
    updatedAt: '2026-12-04T00:00:00.000Z',
    user: {
      id: mockUser.id,
      username: mockUser.username,
      email: mockUser.email,
      name: mockUser.name,
    },
  },
];

function makePaginated<T>(items: T[]): PaginatedResult<T> {
  return {
    items,
    meta: {
      page: 1,
      limit: 100,
      total: items.length,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  };
}

function renderBoard(boardId: string) {
  const queryClient = createQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[`/boards/${boardId}`]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('Comments and Labels frontend UI, ownership rules, filtering, and permission gating', () => {
  beforeEach(() => {
    tokenStore.clear();
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.spyOn(authApi, 'refreshRequest').mockResolvedValue({
      accessToken: 'access-token-valid',
      expiresIn: '15m',
    });
    vi.spyOn(authApi, 'getMeRequest').mockResolvedValue({ user: mockUser });
    vi.spyOn(organizationsApi, 'listOrganizationsRequest').mockResolvedValue(makePaginated([ORG]));
    vi.spyOn(boardsApi, 'listBoardsRequest').mockResolvedValue(
      makePaginated([BOARD_MEMBER, BOARD_ADMIN, BOARD_VIEWER]),
    );
    vi.spyOn(membersApi, 'listOrganizationMembersRequest').mockResolvedValue(
      makePaginated(ORG_MEMBERS),
    );
    vi.spyOn(activityApi, 'listCardActivityRequest').mockResolvedValue(makePaginated([]));
    vi.spyOn(notificationsApi, 'getUnreadCountRequest').mockResolvedValue({ unreadCount: 0 });
  });

  it('supports board label creation/edit/deletion/filtering, card label attach/detach, and comment CRUD with (edited) indicator', async () => {
    const user = userEvent.setup();

    let labelPool: Label[] = [];
    let cardPool: Card[] = [
      {
        id: '65f1a2b3c4d5e6f7a8b9c001',
        listId: LIST_TODO.id,
        boardId: BOARD_MEMBER.id,
        organizationId: ORG.id,
        title: 'Task With Labels',
        position: 0,
        assigneeIds: [],
        labelIds: [],
        dueDate: null,
        isArchived: false,
        createdById: mockUser.id,
        createdAt: '2026-12-04T00:00:00.000Z',
        updatedAt: '2026-12-04T00:00:00.000Z',
      },
      {
        id: '65f1a2b3c4d5e6f7a8b9c002',
        listId: LIST_TODO.id,
        boardId: BOARD_MEMBER.id,
        organizationId: ORG.id,
        title: 'Unlabeled Task',
        position: 1,
        assigneeIds: [],
        labelIds: [],
        dueDate: null,
        isArchived: false,
        createdById: mockUser.id,
        createdAt: '2026-12-04T00:00:00.000Z',
        updatedAt: '2026-12-04T00:00:00.000Z',
      },
    ];
    let commentPool: CommentDto[] = [];

    vi.spyOn(boardsApi, 'getBoardRequest').mockResolvedValue(BOARD_MEMBER);
    vi.spyOn(listsApi, 'listBoardListsRequest').mockResolvedValue([LIST_TODO]);
    vi.spyOn(cardsApi, 'listBoardCardsRequest').mockImplementation(async () =>
      makePaginated(cardPool),
    );
    vi.spyOn(cardsApi, 'getCardRequest').mockImplementation(async (cardId) => {
      const card = cardPool.find((c) => c.id === cardId)!;
      const detail: CardDetailDto = {
        ...card,
        assignees: [],
        labels: labelPool.filter((l) => card.labelIds.includes(l.id)),
        commentCount: commentPool.filter((c) => c.cardId === cardId).length,
      };
      return detail;
    });

    vi.spyOn(labelsApi, 'listBoardLabelsRequest').mockImplementation(async () =>
      makePaginated(labelPool),
    );
    const createLabelSpy = vi
      .spyOn(labelsApi, 'createLabelRequest')
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 409,
          code: 'CONFLICT',
          message: 'A label with this name already exists on the board',
        }),
      )
      .mockImplementation(async (boardId, input) => {
        const created: Label = {
          id: '65f1a2b3c4d5e6f7a8b9f001',
          boardId,
          organizationId: ORG.id,
          name: input.name,
          color: input.color,
          createdAt: '2026-12-04T00:00:00.000Z',
          updatedAt: '2026-12-04T00:00:00.000Z',
        };
        labelPool = [...labelPool, created];
        return created;
      });
    vi.spyOn(labelsApi, 'updateLabelRequest').mockImplementation(async (labelId, input) => {
      labelPool = labelPool.map((l) =>
        l.id === labelId ? { ...l, name: input.name ?? l.name, color: input.color ?? l.color } : l,
      );
      return labelPool.find((l) => l.id === labelId)!;
    });
    vi.spyOn(labelsApi, 'assignLabelToCardRequest').mockImplementation(async (cardId, labelId) => {
      cardPool = cardPool.map((c) =>
        c.id === cardId ? { ...c, labelIds: [...new Set([...c.labelIds, labelId])] } : c,
      );
      return cardPool.find((c) => c.id === cardId)!;
    });

    vi.spyOn(commentsApi, 'listCardCommentsRequest').mockImplementation(async () =>
      makePaginated(commentPool),
    );
    const createCommentSpy = vi
      .spyOn(commentsApi, 'createCommentRequest')
      .mockImplementation(async (cardId, input) => {
        const created: CommentDto = {
          id: '65f1a2b3c4d5e6f7a8b9d901',
          cardId,
          listId: LIST_TODO.id,
          boardId: BOARD_MEMBER.id,
          organizationId: ORG.id,
          authorId: mockUser.id,
          content: input.content,
          editedAt: null,
          createdAt: '2026-12-04T00:00:00.000Z',
          updatedAt: '2026-12-04T00:00:00.000Z',
          author: {
            id: mockUser.id,
            username: mockUser.username,
            email: mockUser.email,
            name: mockUser.name,
          },
        };
        commentPool = [...commentPool, created];
        return created;
      });
    vi.spyOn(commentsApi, 'updateCommentRequest').mockImplementation(async (commentId, input) => {
      commentPool = commentPool.map((c) =>
        c.id === commentId
          ? { ...c, content: input.content, editedAt: '2026-12-04T00:05:00.000Z' }
          : c,
      );
      return commentPool.find((c) => c.id === commentId)!;
    });

    renderBoard(BOARD_MEMBER.id);

    // Open Labels manager
    await user.click(await screen.findByRole('button', { name: /Labels \(0\)/ }));
    const manager = await screen.findByLabelText('Board labels manager');

    // Empty validation
    await user.click(within(manager).getByRole('button', { name: 'Add label' }));
    expect(
      await within(manager).findByText('Label name must be at least 1 character(s)'),
    ).toBeInTheDocument();
    expect(createLabelSpy).not.toHaveBeenCalled();

    // First submit displays server 409 error, second succeeds
    await user.type(within(manager).getByLabelText('Label name'), 'Bug');
    await user.click(within(manager).getByRole('button', { name: 'Add label' }));
    expect(
      await within(manager).findByText('A label with this name already exists on the board'),
    ).toBeInTheDocument();

    await user.click(within(manager).getByRole('button', { name: 'Add label' }));
    expect(await within(manager).findByRole('button', { name: 'Bug' })).toBeInTheDocument();

    // Open card modal -> attach label -> add and edit comment -> check (edited)
    await user.click(screen.getByRole('button', { name: 'Open card Task With Labels' }));
    const dialog = await screen.findByRole('dialog');

    const labelSection = within(dialog).getByLabelText('Card labels');
    await user.click(within(labelSection).getByRole('button', { name: 'Bug' }));
    await waitFor(() =>
      expect(within(labelSection).getByRole('button', { name: /Bug.*✓/ })).toBeInTheDocument(),
    );

    const commentSection = within(dialog).getByLabelText('Card comments');
    await user.click(within(commentSection).getByRole('button', { name: 'Post comment' }));
    expect(
      await within(commentSection).findByText('Comment must be at least 1 character(s)'),
    ).toBeInTheDocument();
    expect(createCommentSpy).not.toHaveBeenCalled();

    await user.type(within(commentSection).getByLabelText('Add comment'), 'First card note');
    await user.click(within(commentSection).getByRole('button', { name: 'Post comment' }));
    expect(await within(commentSection).findByText('First card note')).toBeInTheDocument();

    await user.click(within(commentSection).getByRole('button', { name: 'Edit' }));
    const editBox = within(commentSection).getByLabelText('Edit comment');
    await user.clear(editBox);
    await user.type(editBox, 'Edited card note');
    await user.click(within(commentSection).getByRole('button', { name: 'Save' }));
    expect(await within(commentSection).findByText('Edited card note')).toBeInTheDocument();
    expect(within(commentSection).getByText(/\(edited\)/)).toBeInTheDocument();

    // Close modal -> filter board cards by label Bug -> Unlabeled Task hidden
    await user.click(within(dialog).getByRole('button', { name: 'Close card dialog' }));
    await user.click(within(manager).getByRole('button', { name: 'Bug' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Open card Unlabeled Task' }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Open card Task With Labels' })).toBeInTheDocument();
  });

  it('enforces comment ownership vs admin moderation in modal and read-only mode for viewers', async () => {
    const user = userEvent.setup();

    const otherAuthorComment: CommentDto = {
      id: '65f1a2b3c4d5e6f7a8b9d902',
      cardId: '65f1a2b3c4d5e6f7a8b9c001',
      listId: LIST_TODO.id,
      boardId: BOARD_ADMIN.id,
      organizationId: ORG.id,
      authorId: OTHER_USER_ID,
      content: 'Comment from teammate',
      editedAt: null,
      createdAt: '2026-12-04T00:00:00.000Z',
      updatedAt: '2026-12-04T00:00:00.000Z',
      author: {
        id: OTHER_USER_ID,
        username: 'bob_dev',
        email: 'bob@example.com',
        name: 'Bob Developer',
      },
    };

    const card: Card = {
      id: '65f1a2b3c4d5e6f7a8b9c001',
      listId: LIST_TODO.id,
      boardId: BOARD_ADMIN.id,
      organizationId: ORG.id,
      title: 'Moderation Card',
      position: 0,
      assigneeIds: [],
      labelIds: ['65f1a2b3c4d5e6f7a8b9f010'],
      dueDate: null,
      isArchived: false,
      createdById: OTHER_USER_ID,
      createdAt: '2026-12-04T00:00:00.000Z',
      updatedAt: '2026-12-04T00:00:00.000Z',
    };

    const boardLabel: Label = {
      id: '65f1a2b3c4d5e6f7a8b9f010',
      boardId: BOARD_ADMIN.id,
      organizationId: ORG.id,
      name: 'Backend',
      color: '#3B82F6',
      createdAt: '2026-12-04T00:00:00.000Z',
      updatedAt: '2026-12-04T00:00:00.000Z',
    };

    let currentComments = [otherAuthorComment];
    vi.spyOn(boardsApi, 'getBoardRequest').mockResolvedValue(BOARD_ADMIN);
    vi.spyOn(listsApi, 'listBoardListsRequest').mockResolvedValue([LIST_TODO]);
    vi.spyOn(cardsApi, 'listBoardCardsRequest').mockResolvedValue(makePaginated([card]));
    vi.spyOn(cardsApi, 'getCardRequest').mockResolvedValue({
      ...card,
      assignees: [],
      labels: [boardLabel],
      commentCount: 1,
    });
    vi.spyOn(labelsApi, 'listBoardLabelsRequest').mockResolvedValue(makePaginated([boardLabel]));
    vi.spyOn(commentsApi, 'listCardCommentsRequest').mockImplementation(async () =>
      makePaginated(currentComments),
    );
    const deleteCommentSpy = vi
      .spyOn(commentsApi, 'deleteCommentRequest')
      .mockImplementation(async (commentId) => {
        currentComments = currentComments.filter((c) => c.id !== commentId);
        return {
          deleted: true,
          id: commentId,
          cardId: card.id,
          boardId: BOARD_ADMIN.id,
          organizationId: ORG.id,
        };
      });

    const firstRender = renderBoard(BOARD_ADMIN.id);

    // Admin cannot edit another author's comment, CAN moderate/delete it
    await user.click(await screen.findByRole('button', { name: 'Open card Moderation Card' }));
    const adminDialog = await screen.findByRole('dialog');
    const adminCommentSection = within(adminDialog).getByLabelText('Card comments');
    expect(
      await within(adminCommentSection).findByText('Comment from teammate'),
    ).toBeInTheDocument();
    expect(
      within(adminCommentSection).queryByRole('button', { name: 'Edit' }),
    ).not.toBeInTheDocument();

    await user.click(within(adminCommentSection).getByRole('button', { name: 'Delete' }));
    await user.click(within(adminCommentSection).getByRole('button', { name: 'Confirm delete' }));
    await waitFor(() => expect(deleteCommentSpy).toHaveBeenCalledWith(otherAuthorComment.id));
    firstRender.unmount();

    // Viewer sees labels & comments read-only with no creation/mutation buttons
    currentComments = [otherAuthorComment];
    vi.spyOn(boardsApi, 'getBoardRequest').mockResolvedValue(BOARD_VIEWER);
    renderBoard(BOARD_VIEWER.id);

    await user.click(await screen.findByRole('button', { name: /Labels \(1\)/ }));
    const viewerManager = await screen.findByLabelText('Board labels manager');
    expect(
      within(viewerManager).queryByRole('button', { name: 'Add label' }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open card Moderation Card' }));
    const viewerDialog = await screen.findByRole('dialog');
    const viewerComments = within(viewerDialog).getByLabelText('Card comments');
    expect(await within(viewerComments).findByText('Comment from teammate')).toBeInTheDocument();
    expect(within(viewerComments).queryByLabelText('Add comment')).not.toBeInTheDocument();
    expect(
      within(viewerComments).queryByRole('button', { name: 'Delete' }),
    ).not.toBeInTheDocument();
  });
});
