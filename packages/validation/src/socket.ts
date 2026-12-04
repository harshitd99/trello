import { z } from 'zod';
import { idSchema } from './common.js';

export const presenceStatusSchema = z.enum(['online', 'away']);

export const joinBoardSocketPayloadSchema = z.object({
  boardId: idSchema,
});

export const joinOrganizationSocketPayloadSchema = z.object({
  organizationId: idSchema,
});

export const presenceUpdateSocketPayloadSchema = z.object({
  boardId: idSchema,
  status: presenceStatusSchema,
});

export type JoinBoardSocketPayload = z.infer<typeof joinBoardSocketPayloadSchema>;
export type JoinOrganizationSocketPayload = z.infer<typeof joinOrganizationSocketPayloadSchema>;
export type PresenceUpdateSocketPayload = z.infer<typeof presenceUpdateSocketPayloadSchema>;
