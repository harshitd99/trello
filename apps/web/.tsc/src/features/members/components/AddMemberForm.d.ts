import type { AddOrganizationMemberInput, OrganizationMemberDto, OrganizationRole } from '../types';
export interface AddMemberFormProps {
    actorRole: OrganizationRole;
    isSubmitting: boolean;
    onAddMember: (input: AddOrganizationMemberInput) => Promise<OrganizationMemberDto>;
    onAdded?: (member: OrganizationMemberDto) => void;
    onCancel?: () => void;
}
export declare function AddMemberForm({ actorRole, isSubmitting, onAddMember, onAdded, onCancel, }: AddMemberFormProps): import("react").JSX.Element | null;
//# sourceMappingURL=AddMemberForm.d.ts.map