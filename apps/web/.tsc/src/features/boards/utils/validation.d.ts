import { type AddBoardMemberInput, type CreateBoardInput, type UpdateBoardInput, type UpdateBoardMemberRoleInput } from '@trello/validation';
import type { AddBoardMemberField, AddBoardMemberFormValues, BoardFieldErrors, BoardMemberDto, BoardRole, CreateBoardField, CreateBoardFormValues, OrganizationRole, UpdateBoardField, UpdateBoardFormValues } from '../types';
export type BoardValidationResult<TData, TField extends string> = {
    valid: true;
    data: TData;
    errors: BoardFieldErrors<TField>;
} | {
    valid: false;
    errors: BoardFieldErrors<TField>;
};
/**
 * Presentation-only permission helpers; backend policies remain the authoritative security boundary.
 */
export declare function canCreateBoardInOrg(organizationRole: OrganizationRole | undefined): boolean;
export declare function canUpdateBoard(params: {
    organizationRole?: OrganizationRole;
    boardRole?: BoardRole;
}): boolean;
export declare function canDeleteBoard(params: {
    organizationRole?: OrganizationRole;
    boardRole?: BoardRole;
}): boolean;
export declare function canManageBoardMembers(params: {
    organizationRole?: OrganizationRole;
    boardRole?: BoardRole;
}): boolean;
export declare function getAssignableBoardRolesForTargetOrgRole(targetOrgRole: OrganizationRole | undefined): BoardRole[];
export declare function canManageBoardMemberRow(params: {
    actorOrgRole?: OrganizationRole;
    actorBoardRole?: BoardRole;
    actorUserId: string;
    targetMember: BoardMemberDto;
}): boolean;
export declare function validateCreateBoardForm(organizationId: string, values: CreateBoardFormValues): BoardValidationResult<CreateBoardInput, CreateBoardField>;
export declare function validateUpdateBoardForm(values: UpdateBoardFormValues): BoardValidationResult<UpdateBoardInput, UpdateBoardField>;
export declare function validateAddBoardMemberForm(values: AddBoardMemberFormValues): BoardValidationResult<AddBoardMemberInput, AddBoardMemberField>;
export declare function validateUpdateBoardMemberRole(role: BoardRole): BoardValidationResult<UpdateBoardMemberRoleInput, 'role'>;
//# sourceMappingURL=validation.d.ts.map