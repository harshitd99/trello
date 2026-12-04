import { type CreateOrganizationInput, type UpdateOrganizationInput } from '@trello/validation';
import type { CreateOrganizationField, CreateOrganizationFormValues, FieldErrors, UpdateOrganizationField, UpdateOrganizationFormValues } from '../types';
export type OrganizationValidationResult<TData, TField extends string> = {
    valid: true;
    data: TData;
    errors: FieldErrors<TField>;
} | {
    valid: false;
    errors: FieldErrors<TField>;
};
export declare function validateCreateOrganizationForm(values: CreateOrganizationFormValues): OrganizationValidationResult<CreateOrganizationInput, CreateOrganizationField>;
export declare function validateUpdateOrganizationForm(values: UpdateOrganizationFormValues): OrganizationValidationResult<UpdateOrganizationInput, UpdateOrganizationField>;
//# sourceMappingURL=validation.d.ts.map