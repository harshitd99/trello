import { z } from 'zod';
import {
  AT_LEAST_ONE_FIELD_MESSAGE,
  atLeastOneField,
  booleanQuerySchema,
  idSchema,
  trimmedString,
} from './common.js';

export const boardListParamsSchema = z.object({
  boardId: idSchema,
});

export const listIdParamsSchema = z.object({
  listId: idSchema,
});

export const listListsQuerySchema = z.object({
  includeArchived: booleanQuerySchema.optional(),
});

export const createListBodySchema = z.object({
  name: trimmedString('List name', 1, 100),
  position: z.number().int().nonnegative().finite().optional(),
});

export const updateListBodySchema = z
  .object({
    name: trimmedString('List name', 1, 100).optional(),
    position: z.number().int().nonnegative().finite().optional(),
    isArchived: z.boolean().optional(),
  })
  .refine(atLeastOneField, { message: AT_LEAST_ONE_FIELD_MESSAGE });

export const reorderListsBodySchema = z.object({
  listIds: z
    .array(idSchema)
    .min(1, 'At least one list ID is required')
    .max(500, 'At most 500 lists can be reordered at once')
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'Duplicate list IDs are not allowed',
    }),
});

export type BoardListParams = z.infer<typeof boardListParamsSchema>;
export type ListIdParams = z.infer<typeof listIdParamsSchema>;
export type ListListsQuery = z.infer<typeof listListsQuerySchema>;
export type CreateListInput = z.infer<typeof createListBodySchema>;
export type UpdateListInput = z.infer<typeof updateListBodySchema>;
export type ReorderListsInput = z.infer<typeof reorderListsBodySchema>;
