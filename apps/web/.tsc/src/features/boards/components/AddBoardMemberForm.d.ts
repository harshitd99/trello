import type { OrganizationMemberDto } from '../../members';
import type { AddBoardMemberInput, BoardMemberDto } from '../types';
export interface AddBoardMemberFormProps {
    organizationMembers: OrganizationMemberDto[];
    existingBoardUserIds: ReadonlySet<string>;
    isLoadingOrgMembers: boolean;
    isSubmitting: boolean;
    onAddMember: (input: AddBoardMemberInput) => Promise<BoardMemberDto>;
    onAdded: (member: BoardMemberDto) => void;
    onCancel?: () => void;
}
export declare function AddBoardMemberForm({ organizationMembers, existingBoardUserIds, isLoadingOrgMembers, isSubmitting, onAddMember, onAdded, onCancel, }: AddBoardMemberFormProps): import("react").JSX.Element;
//# sourceMappingURL=AddBoardMemberForm.d.ts.map