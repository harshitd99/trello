import { z } from 'zod';
import {
  AT_LEAST_ONE_FIELD_MESSAGE,
  atLeastOneField,
  booleanQuerySchema,
  idSchema,
  isoDateTimeSchema,
  paginationQuerySchema,
  trimmedString,
} from './common.js';

export const listCardParamsSchema = z.object({
  listId: idSchema,
});

export const cardIdParamsSchema = z.object({
  cardId: idSchema,
});

export const listListCardsQuerySchema = z.object({
  includeArchived: booleanQuerySchema.optional(),
});

export const createCardBodySchema = z.object({
  title: trimmedString('Card title', 1, 200),
  description: trimmedString('Description', 1, 5000).optional(),
  position: z.number().int().nonnegative().finite().optional(),
  dueDate: isoDateTimeSchema.nullable().optional(),
  assigneeIds: z.array(idSchema).max(100, 'At most 100 assignees allowed').optional(),
  labelIds: z.array(idSchema).max(50, 'At most 50 labels allowed').optional(),
});

export const updateCardBodySchema = z
  .object({
    title: trimmedString('Card title', 1, 200).optional(),
    description: trimmedString('Description', 1, 5000).nullable().optional(),
    dueDate: isoDateTimeSchema.nullable().optional(),
    assigneeIds: z.array(idSchema).max(100, 'At most 100 assignees allowed').optional(),
    labelIds: z.array(idSchema).max(50, 'At most 50 labels allowed').optional(),
    isArchived: z.boolean().optional(),
  })
  .refine(atLeastOneField, { message: AT_LEAST_ONE_FIELD_MESSAGE });

export const moveCardBodySchema = z.object({
  targetListId: idSchema,
  position: z.number().int().nonnegative().finite(),
});

export const listCardsQuerySchema = paginationQuerySchema.extend({
  listId: idSchema.optional(),
  assigneeId: idSchema.optional(),
  labelId: idSchema.optional(),
  includeArchived: booleanQuerySchema.optional(),
  search: trimmedString('Search', 1, 100).optional(),
});

export type ListCardParams = z.infer<typeof listCardParamsSchema>;
export type CardIdParams = z.infer<typeof cardIdParamsSchema>;
export type ListListCardsQuery = z.infer<typeof listListCardsQuerySchema>;
export type CreateCardInput = z.infer<typeof createCardBodySchema>;
export type UpdateCardInput = z.infer<typeof updateCardBodySchema>;
export type MoveCardInput = z.infer<typeof moveCardBodySchema>;
export type ListCardsQuery = z.infer<typeof listCardsQuerySchema>;
