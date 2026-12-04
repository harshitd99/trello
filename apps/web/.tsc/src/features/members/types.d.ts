import type { OrganizationMemberDto, OrganizationRole, PaginatedResult, PaginationMeta } from '@trello/types';
import type { AddOrganizationMemberInput, ListOrganizationMembersQuery, UpdateOrganizationMemberRoleInput } from '@trello/validation';
export type { AddOrganizationMemberInput, ListOrganizationMembersQuery, OrganizationMemberDto, OrganizationRole, PaginatedResult, PaginationMeta, UpdateOrganizationMemberRoleInput, };
export type AssignableOrganizationRole = Exclude<OrganizationRole, 'owner'>;
export type AddMemberLookupMode = 'email' | 'userId';
export interface AddMemberFormValues {
    mode: AddMemberLookupMode;
    email: string;
    userId: string;
    role: AssignableOrganizationRole;
}
export type AddMemberField = 'email' | 'userId' | 'role';
export type MemberFieldErrors<TField extends string> = Partial<Record<TField, string>>;
export interface RemoveOrganizationMemberPayload {
    deleted: true;
    id: string;
    organizationId: string;
    userId: string;
}
//# sourceMappingURL=types.d.ts.map