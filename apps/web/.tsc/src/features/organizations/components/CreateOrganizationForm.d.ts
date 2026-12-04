import type { OrganizationSummary } from '../types';
export interface CreateOrganizationFormProps {
    onCreated?: (organization: OrganizationSummary) => void;
    onCancel?: () => void;
}
export declare function CreateOrganizationForm({ onCreated, onCancel }: CreateOrganizationFormProps): import("react").JSX.Element;
//# sourceMappingURL=CreateOrganizationForm.d.ts.map