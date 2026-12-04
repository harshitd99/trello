import { createCommentBodySchema } from '@trello/validation';

export function validateCommentContent(
  raw: string,
): { valid: true; content: string } | { valid: false; error: string } {
  const parsed = createCommentBodySchema.safeParse({ content: raw });
  if (!parsed.success) {
    return {
      valid: false,
      error: parsed.error.issues[0]?.message ?? 'Comment must be between 1 and 2000 characters',
    };
  }
  return { valid: true, content: parsed.data.content };
}
