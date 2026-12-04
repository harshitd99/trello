import type { CommentDto } from '@trello/types';
import type { CreateCommentInput, UpdateCommentInput } from '@trello/validation';
import type { DeleteCommentPayload } from '../types';
export interface UseCardCommentsResult {
    comments: CommentDto[];
    isLoading: boolean;
    isError: boolean;
    error: Error | null;
    refetchComments: () => Promise<void>;
    createComment: (input: CreateCommentInput) => Promise<CommentDto>;
    updateComment: (commentId: string, input: UpdateCommentInput) => Promise<CommentDto>;
    deleteComment: (commentId: string) => Promise<DeleteCommentPayload>;
    isCreating: boolean;
    updatingCommentId: string | null;
    deletingCommentId: string | null;
}
export declare function useCardComments(cardId: string | undefined): UseCardCommentsResult;
//# sourceMappingURL=useCardComments.d.ts.map