import { z } from 'zod';
import { idSchema, paginationQuerySchema, trimmedString } from './common.js';

export const cardCommentParamsSchema = z.object({
  cardId: idSchema,
});

export const commentIdParamsSchema = z.object({
  commentId: idSchema,
});

export const createCommentBodySchema = z.object({
  content: trimmedString('Comment', 1, 2000),
});

export const updateCommentBodySchema = z.object({
  content: trimmedString('Comment', 1, 2000),
});

export const listCommentsQuerySchema = paginationQuerySchema;

export type CardCommentParams = z.infer<typeof cardCommentParamsSchema>;
export type CommentIdParams = z.infer<typeof commentIdParamsSchema>;
export type CreateCommentInput = z.infer<typeof createCommentBodySchema>;
export type UpdateCommentInput = z.infer<typeof updateCommentBodySchema>;
export type ListCommentsQuery = z.infer<typeof listCommentsQuerySchema>;
