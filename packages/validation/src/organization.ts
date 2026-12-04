import { ORGANIZATION_ROLES } from '@trello/types';
import { z } from 'zod';
import {
  AT_LEAST_ONE_FIELD_MESSAGE,
  atLeastOneField,
  emailSchema,
  idSchema,
  paginationQuerySchema,
  slugSchema,
  trimmedString,
} from './common.js';

export const organizationRoleSchema = z.enum(ORGANIZATION_ROLES);

export const organizationIdParamsSchema = z.object({
  organizationId: idSchema,
});

export const organizationMemberParamsSchema = z.object({
  organizationId: idSchema,
  memberId: idSchema,
});

export const createOrganizationBodySchema = z.object({
  name: trimmedString('Organization name', 2, 100),
  slug: slugSchema.optional(),
  description: trimmedString('Description', 1, 500).optional(),
});

export const updateOrganizationBodySchema = z
  .object({
    name: trimmedString('Organization name', 2, 100).optional(),
    slug: slugSchema.optional(),
    description: trimmedString('Description', 1, 500).optional(),
  })
  .refine(atLeastOneField, { message: AT_LEAST_ONE_FIELD_MESSAGE });

export const listOrganizationsQuerySchema = paginationQuerySchema.extend({
  search: trimmedString('Search', 1, 100).optional(),
});

export const addOrganizationMemberBodySchema = z.union([
  z.object({
    email: emailSchema,
    role: organizationRoleSchema,
  }),
  z.object({
    userId: idSchema,
    role: organizationRoleSchema,
  }),
]);

export const updateOrganizationMemberRoleBodySchema = z.object({
  role: organizationRoleSchema,
});

export const listOrganizationMembersQuerySchema = paginationQuerySchema;

export type OrganizationIdParams = z.infer<typeof organizationIdParamsSchema>;
export type OrganizationMemberParams = z.infer<typeof organizationMemberParamsSchema>;
export type CreateOrganizationInput = z.infer<typeof createOrganizationBodySchema>;
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationBodySchema>;
export type ListOrganizationsQuery = z.infer<typeof listOrganizationsQuerySchema>;
export type AddOrganizationMemberInput = z.infer<typeof addOrganizationMemberBodySchema>;
export type UpdateOrganizationMemberRoleInput = z.infer<
  typeof updateOrganizationMemberRoleBodySchema
>;
export type ListOrganizationMembersQuery = z.infer<typeof listOrganizationMembersQuerySchema>;
