import type { OrganizationMemberDto, PaginatedResult } from '@trello/types';
import type { AddOrganizationMemberInput, ListOrganizationMembersQuery, UpdateOrganizationMemberRoleInput } from '@trello/validation';
import type { RemoveOrganizationMemberPayload } from '../types';
export declare function getOrganizationMembersQueryKey(organizationId: string | undefined, query?: Partial<ListOrganizationMembersQuery>): readonly ["organization-members", string, number, number, "asc" | "desc"];
export declare function getOrganizationMembersScopeKey(organizationId: string | undefined): readonly ["organization-members", string];
export declare function listOrganizationMembersRequest(organizationId: string, query?: Partial<ListOrganizationMembersQuery>): Promise<PaginatedResult<OrganizationMemberDto>>;
export declare function getOrganizationMemberRequest(organizationId: string, memberId: string): Promise<OrganizationMemberDto>;
export declare function addOrganizationMemberRequest(organizationId: string, input: AddOrganizationMemberInput): Promise<OrganizationMemberDto>;
export declare function updateOrganizationMemberRoleRequest(organizationId: string, memberId: string, input: UpdateOrganizationMemberRoleInput): Promise<OrganizationMemberDto>;
export declare function removeOrganizationMemberRequest(organizationId: string, memberId: string): Promise<RemoveOrganizationMemberPayload>;
//# sourceMappingURL=membersApi.d.ts.map