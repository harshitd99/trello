export interface CardAssigneeSelectorProps {
    organizationId: string | undefined;
    selectedAssigneeIds: readonly string[];
    canMutate: boolean;
    disabled?: boolean;
    onChange: (nextIds: string[]) => void;
}
export declare function CardAssigneeSelector({ organizationId, selectedAssigneeIds, canMutate, disabled, onChange, }: CardAssigneeSelectorProps): import("react").JSX.Element | null;
//# sourceMappingURL=CardAssigneeSelector.d.ts.map