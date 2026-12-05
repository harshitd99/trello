import { describe, expect, it } from 'vitest';
import {
  boardLabelParamsSchema,
  boardListParamsSchema,
  cardCommentParamsSchema,
  cardIdParamsSchema,
  cardLabelParamsSchema,
  commentIdParamsSchema,
  createCardBodySchema,
  createCommentBodySchema,
  createLabelBodySchema,
  createListBodySchema,
  labelIdParamsSchema,
  listActivityQuerySchema,
  listCardParamsSchema,
  listCardsQuerySchema,
  listIdParamsSchema,
  listListsQuerySchema,
  listNotificationsQuerySchema,
  moveCardBodySchema,
  notificationIdParamsSchema,
  reorderListsBodySchema,
  updateCardBodySchema,
  updateCommentBodySchema,
  updateLabelBodySchema,
  updateListBodySchema,
} from '../src/index.js';

const BOARD_ID = '507f1f77bcf86cd799439011';
const LIST_ID = '507f1f77bcf86cd799439012';
const TARGET_LIST_ID = '507f1f77bcf86cd799439013';
const CARD_ID = '507f1f77bcf86cd799439014';
const COMMENT_ID = '507f1f77bcf86cd799439015';
const LABEL_ID = '507f1f77bcf86cd799439016';
const USER_ID = '507f1f77bcf86cd799439017';

describe('@trello/validation list, card, comment, and label schemas', () => {
  it('validates list params, creation, update, and reorder payloads', () => {
    expect(boardListParamsSchema.parse({ boardId: BOARD_ID })).toEqual({ boardId: BOARD_ID });
    expect(listIdParamsSchema.parse({ listId: LIST_ID })).toEqual({ listId: LIST_ID });

    expect(createListBodySchema.parse({ name: '  In Progress  ', position: 1 })).toEqual({
      name: 'In Progress',
      position: 1,
    });
    expect(() => createListBodySchema.parse({ name: 'To Do', position: -1 })).toThrow();

    expect(() => updateListBodySchema.parse({})).toThrow(/At least one field must be provided/);
    expect(updateListBodySchema.parse({ isArchived: false })).toEqual({ isArchived: false });

    expect(reorderListsBodySchema.parse({ listIds: [LIST_ID, TARGET_LIST_ID] })).toEqual({
      listIds: [LIST_ID, TARGET_LIST_ID],
    });
    expect(() => reorderListsBodySchema.parse({ listIds: [] })).toThrow();
    expect(() => reorderListsBodySchema.parse({ listIds: [LIST_ID, LIST_ID] })).toThrow(
      /Duplicate list IDs/,
    );
    expect(listListsQuerySchema.parse({ includeArchived: 'false' })).toEqual({
      includeArchived: false,
    });
    expect(listListsQuerySchema.parse({ includeArchived: 'true' })).toEqual({
      includeArchived: true,
    });
  });

  it('validates card params, creation, update, move, and query payloads', () => {
    expect(listCardParamsSchema.parse({ listId: LIST_ID })).toEqual({ listId: LIST_ID });
    expect(cardIdParamsSchema.parse({ cardId: CARD_ID })).toEqual({ cardId: CARD_ID });

    expect(
      createCardBodySchema.parse({
        title: '  Implement auth middleware  ',
        assigneeIds: [USER_ID],
        labelIds: [LABEL_ID],
        dueDate: '2026-12-10T10:00:00.000Z',
      }),
    ).toEqual({
      title: 'Implement auth middleware',
      assigneeIds: [USER_ID],
      labelIds: [LABEL_ID],
      dueDate: '2026-12-10T10:00:00.000Z',
    });

    expect(() => updateCardBodySchema.parse({})).toThrow(/At least one field must be provided/);
    expect(updateCardBodySchema.parse({ dueDate: null })).toEqual({ dueDate: null });
    expect(updateCardBodySchema.parse({ description: null })).toEqual({ description: null });

    expect(() => createCardBodySchema.parse({ title: 'Card', position: -1 })).toThrow();
    expect(() => createCardBodySchema.parse({ title: 'Card', position: 1.5 })).toThrow();

    expect(moveCardBodySchema.parse({ targetListId: TARGET_LIST_ID, position: 0 })).toEqual({
      targetListId: TARGET_LIST_ID,
      position: 0,
    });
    expect(() => moveCardBodySchema.parse({ targetListId: 'invalid-id', position: 0 })).toThrow();
    expect(() =>
      moveCardBodySchema.parse({ targetListId: TARGET_LIST_ID, position: -1 }),
    ).toThrow();
    expect(() =>
      moveCardBodySchema.parse({ targetListId: TARGET_LIST_ID, position: 1.25 }),
    ).toThrow();

    expect(
      listCardsQuerySchema.parse({
        listId: LIST_ID,
        assigneeId: USER_ID,
        includeArchived: 'false',
        search: ' auth ',
      }),
    ).toEqual({
      listId: LIST_ID,
      assigneeId: USER_ID,
      includeArchived: false,
      search: 'auth',
      page: 1,
      limit: 20,
    });
    expect(listCardsQuerySchema.parse({ includeArchived: 'true' }).includeArchived).toBe(true);
  });

  it('validates comment params and body schemas', () => {
    expect(cardCommentParamsSchema.parse({ cardId: CARD_ID })).toEqual({ cardId: CARD_ID });
    expect(commentIdParamsSchema.parse({ commentId: COMMENT_ID })).toEqual({
      commentId: COMMENT_ID,
    });

    expect(createCommentBodySchema.parse({ content: '  Looks good!  ' })).toEqual({
      content: 'Looks good!',
    });
    expect(updateCommentBodySchema.parse({ content: '  Updated comment  ' })).toEqual({
      content: 'Updated comment',
    });
    expect(() => createCommentBodySchema.parse({ content: '   ' })).toThrow();
  });

  it('validates label params, creation, and update schemas', () => {
    expect(boardLabelParamsSchema.parse({ boardId: BOARD_ID })).toEqual({ boardId: BOARD_ID });
    expect(labelIdParamsSchema.parse({ labelId: LABEL_ID })).toEqual({ labelId: LABEL_ID });
    expect(cardLabelParamsSchema.parse({ cardId: CARD_ID, labelId: LABEL_ID })).toEqual({
      cardId: CARD_ID,
      labelId: LABEL_ID,
    });

    expect(createLabelBodySchema.parse({ name: '  Urgent  ', color: ' #EF4444 ' })).toEqual({
      name: 'Urgent',
      color: '#EF4444',
    });
    expect(() => createLabelBodySchema.parse({ name: 'Bug', color: 'red' })).toThrow();
    expect(() => updateLabelBodySchema.parse({})).toThrow(/At least one field must be provided/);
    expect(updateLabelBodySchema.parse({ color: '#10B981' })).toEqual({ color: '#10B981' });
  });

  it('validates activity and notification params and query schemas', () => {
    expect(listActivityQuerySchema.parse({ page: '2', limit: '15' })).toEqual({
      page: 2,
      limit: 15,
    });
    expect(notificationIdParamsSchema.parse({ notificationId: CARD_ID })).toEqual({
      notificationId: CARD_ID,
    });
    expect(() => notificationIdParamsSchema.parse({ notificationId: 'bad-id' })).toThrow();
    expect(listNotificationsQuerySchema.parse({ unreadOnly: 'false', limit: '10' })).toEqual({
      unreadOnly: false,
      page: 1,
      limit: 10,
    });
    expect(listNotificationsQuerySchema.parse({ unreadOnly: 'true' })).toEqual({
      unreadOnly: true,
      page: 1,
      limit: 20,
    });
  });

  it('caps assigneeIds, labelIds, and reorder listIds arrays to prevent query amplification', () => {
    const uniqueIds = (count: number) =>
      Array.from({ length: count }, (_, i) => i.toString(16).padStart(24, '0'));

    expect(() =>
      createCardBodySchema.parse({ title: 'Too many assignees', assigneeIds: uniqueIds(101) }),
    ).toThrow(/At most 100/);
    expect(() =>
      createCardBodySchema.parse({ title: 'Too many labels', labelIds: uniqueIds(51) }),
    ).toThrow(/At most 50/);
    expect(() => reorderListsBodySchema.parse({ listIds: uniqueIds(501) })).toThrow(/At most 500/);
  });
});
