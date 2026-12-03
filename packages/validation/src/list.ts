import { z } from 'zod';
import { AT_LEAST_ONE_FIELD_MESSAGE, atLeastOneField, idSchema, trimmedString } from './common.js';

export const boardListParamsSchema = z.object({
  boardId: idSchema,
});

export const listIdParamsSchema = z.object({
  listId: idSchema,
});

export const createListBodySchema = z.object({
  name: trimmedString('List name', 1, 100),
  position: z.number().nonnegative().finite().optional(),
});

export const updateListBodySchema = z
  .object({
    name: trimmedString('List name', 1, 100).optional(),
    position: z.number().nonnegative().finite().optional(),
    isArchived: z.boolean().optional(),
  })
  .refine(atLeastOneField, { message: AT_LEAST_ONE_FIELD_MESSAGE });

export const reorderListsBodySchema = z.object({
  listIds: z.array(idSchema).min(1, 'At least one list ID is required'),
});

export type BoardListParams = z.infer<typeof boardListParamsSchema>;
export type ListIdParams = z.infer<typeof listIdParamsSchema>;
export type CreateListInput = z.infer<typeof createListBodySchema>;
export type UpdateListInput = z.infer<typeof updateListBodySchema>;
export type ReorderListsInput = z.infer<typeof reorderListsBodySchema>;
