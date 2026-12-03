import { describe, expect, it } from 'vitest';
import { loginBodySchema, registerBodySchema } from '../src/index.js';

describe('@trello/validation auth schemas', () => {
  it('validates and normalizes registration payloads', () => {
    const parsed = registerBodySchema.parse({
      name: '  Jane Doe  ',
      email: '  Jane@Example.COM ',
      password: 'Password123',
    });

    expect(parsed).toEqual({
      name: 'Jane Doe',
      email: 'jane@example.com',
      password: 'Password123',
    });
  });

  it('rejects empty name or weak password on registration', () => {
    expect(() =>
      registerBodySchema.parse({
        name: '   ',
        email: 'jane@example.com',
        password: 'Password123',
      }),
    ).toThrow();

    expect(() =>
      registerBodySchema.parse({
        name: 'Jane',
        email: 'jane@example.com',
        password: '123',
      }),
    ).toThrow();
  });

  it('validates login payloads without imposing registration password complexity rules', () => {
    const parsed = loginBodySchema.parse({
      email: 'USER@Example.com',
      password: 'legacy',
    });

    expect(parsed).toEqual({
      email: 'user@example.com',
      password: 'legacy',
    });

    expect(() => loginBodySchema.parse({ email: 'user@example.com', password: '' })).toThrow();
  });
});
