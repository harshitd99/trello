import type { Organization, OrganizationRole, OrganizationSummary, PaginatedResult, PaginationMeta } from '@trello/types';
import type { CreateOrganizationInput, ListOrganizationsQuery, UpdateOrganizationInput } from '@trello/validation';
export type { CreateOrganizationInput, ListOrganizationsQuery, Organization, OrganizationRole, OrganizationSummary, PaginatedResult, PaginationMeta, UpdateOrganizationInput, };
export interface CreateOrganizationFormValues {
    name: string;
    slug: string;
    description: string;
}
export type CreateOrganizationField = 'name' | 'slug' | 'description';
export interface UpdateOrganizationFormValues {
    name: string;
    slug: string;
    description: string;
}
export type UpdateOrganizationField = 'name' | 'slug' | 'description';
export type FieldErrors<TField extends string> = Partial<Record<TField, string>>;
export interface DeleteOrganizationPayload {
    deleted: true;
    id: string;
}
export interface OrganizationContextValue {
    organizations: OrganizationSummary[];
    selectedOrganization: OrganizationSummary | null;
    selectedOrganizationId: string | null;
    isLoading: boolean;
    isFetching: boolean;
    isError: boolean;
    error: Error | null;
    staleSelectionNotice: string | null;
    dismissStaleSelectionNotice: () => void;
    selectOrganization: (organizationId: string | null) => void;
    refetchOrganizations: () => Promise<void>;
    createOrganization: (input: CreateOrganizationInput) => Promise<OrganizationSummary>;
    updateOrganization: (organizationId: string, input: UpdateOrganizationInput) => Promise<OrganizationSummary>;
    deleteOrganization: (organizationId: string) => Promise<DeleteOrganizationPayload>;
    isCreating: boolean;
    isUpdating: boolean;
    isDeleting: boolean;
}
//# sourceMappingURL=types.d.ts.map