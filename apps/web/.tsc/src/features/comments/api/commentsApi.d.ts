import type { CommentDto, PaginatedResult } from '@trello/types';
import type { CreateCommentInput, ListCommentsQuery, UpdateCommentInput } from '@trello/validation';
import type { DeleteCommentPayload } from '../types';
export declare function getCardCommentsQueryKey(cardId: string | undefined): readonly ["card-comments", string];
export declare function listCardCommentsRequest(cardId: string, query?: Partial<ListCommentsQuery>): Promise<PaginatedResult<CommentDto>>;
export declare function createCommentRequest(cardId: string, input: CreateCommentInput): Promise<CommentDto>;
export declare function updateCommentRequest(commentId: string, input: UpdateCommentInput): Promise<CommentDto>;
export declare function deleteCommentRequest(commentId: string): Promise<DeleteCommentPayload>;
//# sourceMappingURL=commentsApi.d.ts.map