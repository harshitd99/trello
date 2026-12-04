import { describe, expect, it } from 'vitest';
import {
  loginBodySchema,
  logoutBodySchema,
  refreshBodySchema,
  refreshTokenSchema,
  registerBodySchema,
} from '../src/index.js';

describe('@trello/validation auth schemas', () => {
  it('validates and normalizes registration payloads', () => {
    const parsed = registerBodySchema.parse({
      username: '  Jane_Doe-1  ',
      name: '  Jane Doe  ',
      email: '  Jane@Example.COM ',
      password: 'Password123',
    });

    expect(parsed).toEqual({
      username: 'jane_doe-1',
      name: 'Jane Doe',
      email: 'jane@example.com',
      password: 'Password123',
    });
  });

  it('rejects invalid username, empty name, or weak password on registration', () => {
    expect(() =>
      registerBodySchema.parse({
        username: 'ab',
        name: 'Jane',
        email: 'jane@example.com',
        password: 'Password123',
      }),
    ).toThrow();

    expect(() =>
      registerBodySchema.parse({
        username: '-bad-username',
        name: 'Jane',
        email: 'jane@example.com',
        password: 'Password123',
      }),
    ).toThrow();

    expect(() =>
      registerBodySchema.parse({
        username: 'jane_doe',
        name: '   ',
        email: 'jane@example.com',
        password: 'Password123',
      }),
    ).toThrow();

    expect(() =>
      registerBodySchema.parse({
        username: 'jane_doe',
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

  it('validates refresh and logout payloads and refresh token strings', () => {
    expect(refreshTokenSchema.parse('  header.payload.signature  ')).toBe(
      'header.payload.signature',
    );
    expect(() => refreshTokenSchema.parse('   ')).toThrow();

    expect(refreshBodySchema.parse(undefined)).toEqual({});
    expect(refreshBodySchema.parse({})).toEqual({});
    expect(refreshBodySchema.parse({ refreshToken: 'token-123' })).toEqual({
      refreshToken: 'token-123',
    });
    expect(() => refreshBodySchema.parse({ unknownField: true })).toThrow();

    expect(logoutBodySchema.parse(undefined)).toEqual({});
    expect(logoutBodySchema.parse({})).toEqual({});
    expect(() => logoutBodySchema.parse({ extra: 'bad' })).toThrow();
  });
});
