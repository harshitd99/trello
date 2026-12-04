import type { OrganizationSummary, PaginatedResult } from '@trello/types';
import type { CreateOrganizationInput, ListOrganizationsQuery, UpdateOrganizationInput } from '@trello/validation';
import type { DeleteOrganizationPayload } from '../types';
export declare function getOrganizationsQueryKey(userId: string | undefined): readonly ["organizations", string];
export declare function listOrganizationsRequest(query?: Partial<ListOrganizationsQuery>): Promise<PaginatedResult<OrganizationSummary>>;
export declare function createOrganizationRequest(input: CreateOrganizationInput): Promise<OrganizationSummary>;
export declare function getOrganizationRequest(organizationId: string): Promise<OrganizationSummary>;
export declare function updateOrganizationRequest(organizationId: string, input: UpdateOrganizationInput): Promise<OrganizationSummary>;
export declare function deleteOrganizationRequest(organizationId: string): Promise<DeleteOrganizationPayload>;
//# sourceMappingURL=organizationsApi.d.ts.map