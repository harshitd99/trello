import { type AddOrganizationMemberInput, type UpdateOrganizationMemberRoleInput } from '@trello/validation';
import type { AddMemberField, AddMemberFormValues, AssignableOrganizationRole, MemberFieldErrors, OrganizationMemberDto, OrganizationRole } from '../types';
export type MemberValidationResult<TData, TField extends string> = {
    valid: true;
    data: TData;
    errors: MemberFieldErrors<TField>;
} | {
    valid: false;
    errors: MemberFieldErrors<TField>;
};
/**
 * Presentation-only helper returning roles the current actor may assign in UI forms.
 * Authoritative role validation and privilege escalation checks are enforced on the backend.
 */
export declare function getAssignableMemberRoles(actorRole: OrganizationRole): AssignableOrganizationRole[];
/**
 * Presentation-only check for whether the UI should render management controls for a target member.
 * Mirrors backend Phase 5 MemberPolicy constraints.
 */
export declare function canManageOrganizationMember(params: {
    actorRole: OrganizationRole;
    actorUserId: string;
    organizationOwnerId: string;
    targetMember: OrganizationMemberDto;
}): boolean;
export declare function validateAddMemberForm(values: AddMemberFormValues): MemberValidationResult<AddOrganizationMemberInput, AddMemberField>;
export declare function validateUpdateMemberRole(role: OrganizationRole): MemberValidationResult<UpdateOrganizationMemberRoleInput, 'role'>;
//# sourceMappingURL=validation.d.ts.map