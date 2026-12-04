export declare const PRESET_LABEL_COLORS: readonly ["#EF4444", "#F97316", "#EAB308", "#22C55E", "#3B82F6", "#8B5CF6", "#EC4899", "#64748B"];
export declare function validateLabelForm(input: {
    name: string;
    color: string;
}): {
    valid: true;
    data: {
        name: string;
        color: string;
    };
} | {
    valid: false;
    errors: {
        name?: string;
        color?: string;
    };
};
//# sourceMappingURL=validation.d.ts.map