import { type CreateCardInput, type UpdateCardInput } from '@trello/validation';
import type { BoardRole, CreateCardFieldErrors, CreateCardFormValues, EditCardFieldErrors, EditCardFormValues, OrganizationRole } from '../types';
export type CardValidationResult<TData, TErrors> = {
    valid: true;
    data: TData;
    errors: TErrors;
} | {
    valid: false;
    errors: TErrors;
};
/**
 * Presentation-only check for card mutations (create, edit, move, assign, archive, delete).
 * Authoritative authorization is enforced by Phase 5 backend policies.
 */
export declare function canMutateCards(params: {
    organizationRole?: OrganizationRole;
    boardRole?: BoardRole;
}): boolean;
export declare function validateCreateCardForm(values: CreateCardFormValues): CardValidationResult<CreateCardInput, CreateCardFieldErrors>;
export declare function validateEditCardForm(values: EditCardFormValues): CardValidationResult<UpdateCardInput, EditCardFieldErrors>;
//# sourceMappingURL=validation.d.ts.map