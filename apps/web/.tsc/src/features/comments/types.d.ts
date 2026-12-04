export type { Comment, CommentDto } from '@trello/types';
export type { CreateCommentInput, ListCommentsQuery, UpdateCommentInput } from '@trello/validation';
export interface DeleteCommentPayload {
    deleted: true;
    id: string;
    cardId: string;
    boardId: string;
    organizationId: string;
}
//# sourceMappingURL=types.d.ts.map