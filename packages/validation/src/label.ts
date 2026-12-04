import { z } from 'zod';
import {
  AT_LEAST_ONE_FIELD_MESSAGE,
  atLeastOneField,
  hexColorSchema,
  idSchema,
  paginationQuerySchema,
  trimmedString,
} from './common.js';

export const boardLabelParamsSchema = z.object({
  boardId: idSchema,
});

export const labelIdParamsSchema = z.object({
  labelId: idSchema,
});

export const cardLabelParamsSchema = z.object({
  cardId: idSchema,
  labelId: idSchema,
});

export const createLabelBodySchema = z.object({
  name: trimmedString('Label name', 1, 50),
  color: hexColorSchema,
});

export const updateLabelBodySchema = z
  .object({
    name: trimmedString('Label name', 1, 50).optional(),
    color: hexColorSchema.optional(),
  })
  .refine(atLeastOneField, { message: AT_LEAST_ONE_FIELD_MESSAGE });

export const listLabelsQuerySchema = paginationQuerySchema;

export type BoardLabelParams = z.infer<typeof boardLabelParamsSchema>;
export type LabelIdParams = z.infer<typeof labelIdParamsSchema>;
export type CardLabelParams = z.infer<typeof cardLabelParamsSchema>;
export type CreateLabelInput = z.infer<typeof createLabelBodySchema>;
export type UpdateLabelInput = z.infer<typeof updateLabelBodySchema>;
export type ListLabelsQuery = z.infer<typeof listLabelsQuerySchema>;
