import { describe, expect, it } from 'vitest';
import {
  emailSchema,
  hexColorSchema,
  idSchema,
  isoDateTimeSchema,
  paginationQuerySchema,
  passwordSchema,
  slugSchema,
  usernameSchema,
} from '../src/index.js';

const VALID_ID = '507f1f77bcf86cd799439011';

describe('@trello/validation common schemas', () => {
  it('validates 24-character hexadecimal ObjectIds and rejects invalid IDs', () => {
    expect(idSchema.parse(`  ${VALID_ID}  `)).toBe(VALID_ID);
    expect(idSchema.parse('507F1F77BCF86CD799439011')).toBe('507F1F77BCF86CD799439011');

    expect(() => idSchema.parse('board-1')).toThrow();
    expect(() => idSchema.parse('507f1f77bcf86cd79943901')).toThrow();
    expect(() => idSchema.parse('507f1f77bcf86cd79943901z')).toThrow();
    expect(() => idSchema.parse('')).toThrow();
  });

  it('trims and lowercases email addresses before validating format', () => {
    expect(emailSchema.parse('  Alice.Smith@Example.COM  ')).toBe('alice.smith@example.com');
    expect(() => emailSchema.parse('not-an-email')).toThrow();
    expect(() => emailSchema.parse('   ')).toThrow();
  });

  it('validates password bounds', () => {
    expect(passwordSchema.parse('StrongPass123')).toBe('StrongPass123');
    expect(() => passwordSchema.parse('short')).toThrow();
    expect(() => passwordSchema.parse('        ')).toThrow();
    expect(() => passwordSchema.parse('a'.repeat(129))).toThrow();
  });

  it('validates and normalizes slugs', () => {
    expect(slugSchema.parse('  Acme-Team-01  ')).toBe('acme-team-01');
    expect(() => slugSchema.parse('a')).toThrow();
    expect(() => slugSchema.parse('-leading-dash')).toThrow();
    expect(() => slugSchema.parse('invalid_slug')).toThrow();
  });

  it('validates and normalizes usernames', () => {
    expect(usernameSchema.parse('  Alice.Dev_01  ')).toBe('alice.dev_01');
    expect(() => usernameSchema.parse('ab')).toThrow();
    expect(() => usernameSchema.parse('-alice')).toThrow();
    expect(() => usernameSchema.parse('alice.')).toThrow();
    expect(() => usernameSchema.parse('alice space')).toThrow();
  });

  it('validates 6-digit hex colors', () => {
    expect(hexColorSchema.parse(' #3B82F6 ')).toBe('#3B82F6');
    expect(() => hexColorSchema.parse('#fff')).toThrow();
    expect(() => hexColorSchema.parse('blue')).toThrow();
  });

  it('validates ISO datetimes', () => {
    expect(isoDateTimeSchema.parse('2026-12-03T12:00:00.000Z')).toBe('2026-12-03T12:00:00.000Z');
    expect(() => isoDateTimeSchema.parse('2026-12-03')).toThrow();
  });

  it('coerces pagination defaults and enforces max limit', () => {
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(paginationQuerySchema.parse({ page: '3', limit: '50', sortOrder: 'desc' })).toEqual({
      page: 3,
      limit: 50,
      sortOrder: 'desc',
    });

    expect(() => paginationQuerySchema.parse({ page: '0' })).toThrow();
    expect(() => paginationQuerySchema.parse({ limit: '101' })).toThrow();
    expect(() => paginationQuerySchema.parse({ sortOrder: 'random' })).toThrow();
  });
});
