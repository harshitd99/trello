import { createLabelBodySchema } from '@trello/validation';

export const PRESET_LABEL_COLORS = [
  '#EF4444',
  '#F97316',
  '#EAB308',
  '#22C55E',
  '#3B82F6',
  '#8B5CF6',
  '#EC4899',
  '#64748B',
] as const;

export function validateLabelForm(input: {
  name: string;
  color: string;
}):
  | { valid: true; data: { name: string; color: string } }
  | { valid: false; errors: { name?: string; color?: string } } {
  const parsed = createLabelBodySchema.safeParse(input);
  if (!parsed.success) {
    const errors: { name?: string; color?: string } = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (field === 'name' && !errors.name) {
        errors.name = issue.message;
      }
      if (field === 'color' && !errors.color) {
        errors.color = issue.message;
      }
    }
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      name: parsed.data.name,
      color: parsed.data.color.toUpperCase(),
    },
  };
}
