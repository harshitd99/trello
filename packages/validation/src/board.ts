import { BOARD_ROLES } from '@trello/types';
import { z } from 'zod';
import {
  AT_LEAST_ONE_FIELD_MESSAGE,
  atLeastOneField,
  booleanQuerySchema,
  idSchema,
  paginationQuerySchema,
  trimmedString,
} from './common.js';

export const boardRoleSchema = z.enum(BOARD_ROLES);

export const boardIdParamsSchema = z.object({
  boardId: idSchema,
});

export const boardMemberParamsSchema = z.object({
  boardId: idSchema,
  memberId: idSchema,
});

export const createBoardBodySchema = z.object({
  organizationId: idSchema,
  name: trimmedString('Board name', 1, 100),
  description: trimmedString('Description', 1, 1000).optional(),
});

export const updateBoardBodySchema = z
  .object({
    name: trimmedString('Board name', 1, 100).optional(),
    description: trimmedString('Description', 1, 1000).optional(),
    isArchived: z.boolean().optional(),
  })
  .refine(atLeastOneField, { message: AT_LEAST_ONE_FIELD_MESSAGE });

export const listBoardsQuerySchema = paginationQuerySchema.extend({
  organizationId: idSchema.optional(),
  includeArchived: booleanQuerySchema.optional(),
  search: trimmedString('Search', 1, 100).optional(),
});

export const addBoardMemberBodySchema = z.object({
  userId: idSchema,
  role: boardRoleSchema,
});

export const updateBoardMemberRoleBodySchema = z.object({
  role: boardRoleSchema,
});

export const listBoardMembersQuerySchema = paginationQuerySchema;

export type BoardIdParams = z.infer<typeof boardIdParamsSchema>;
export type BoardMemberParams = z.infer<typeof boardMemberParamsSchema>;
export type CreateBoardInput = z.infer<typeof createBoardBodySchema>;
export type UpdateBoardInput = z.infer<typeof updateBoardBodySchema>;
export type ListBoardsQuery = z.infer<typeof listBoardsQuerySchema>;
export type AddBoardMemberInput = z.infer<typeof addBoardMemberBodySchema>;
export type UpdateBoardMemberRoleInput = z.infer<typeof updateBoardMemberRoleBodySchema>;
export type ListBoardMembersQuery = z.infer<typeof listBoardMembersQuerySchema>;
