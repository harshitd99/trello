import { type CreateListInput, type UpdateListInput } from '@trello/validation';
import type { BoardRole, ListFieldErrors, ListFormValues, OrganizationRole } from '../types';
export type ListValidationResult<TData> = {
    valid: true;
    data: TData;
    errors: ListFieldErrors;
} | {
    valid: false;
    errors: ListFieldErrors;
};
/**
 * Presentation-only check for list mutations (create, rename, archive, reorder, delete).
 * Authoritative authorization is enforced by Phase 5 backend policies.
 */
export declare function canMutateLists(params: {
    organizationRole?: OrganizationRole;
    boardRole?: BoardRole;
}): boolean;
export declare function validateCreateListForm(values: ListFormValues): ListValidationResult<CreateListInput>;
export declare function validateUpdateListNameForm(values: ListFormValues): ListValidationResult<UpdateListInput>;
//# sourceMappingURL=validation.d.ts.map