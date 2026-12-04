import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppError, buildErrorResponse, mapZodIssues, normalizeError } from '../src/utils/errors.js';
import { buildPaginationMeta } from '../src/utils/pagination.js';

describe('@trello/api utilities', () => {
  it('constructs operational AppError instances and error envelopes safely', () => {
    const validationErr = AppError.validation('Bad payload', [
      { field: 'title', message: 'Required', code: 'too_small' },
    ]);
    expect(validationErr.statusCode).toBe(400);
    expect(validationErr.code).toBe('VALIDATION_ERROR');
    expect(validationErr.isOperational).toBe(true);

    expect(AppError.unauthorized().statusCode).toBe(401);
    expect(AppError.forbidden().statusCode).toBe(403);
    expect(AppError.notFound().statusCode).toBe(404);
    expect(AppError.conflict().statusCode).toBe(409);
    expect(AppError.rateLimited().statusCode).toBe(429);
    expect(AppError.serviceUnavailable().statusCode).toBe(503);

    const internal = AppError.internal('Hidden failure', new Error('db leak'));
    expect(internal.statusCode).toBe(500);
    expect(internal.isOperational).toBe(false);

    expect(buildErrorResponse(validationErr, 'req-123')).toEqual({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Bad payload',
        details: [{ field: 'title', message: 'Required', code: 'too_small' }],
        requestId: 'req-123',
      },
    });
  });

  it('normalizes ZodError, malformed JSON, payload-too-large, and unknown errors', () => {
    const schema = z.object({ name: z.string().min(2) });
    const parsed = schema.safeParse({ name: '' });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const issues = mapZodIssues(parsed.error);
      expect(issues[0]?.field).toBe('name');
      const normalizedZod = normalizeError(parsed.error);
      expect(normalizedZod.code).toBe('VALIDATION_ERROR');
      expect(normalizedZod.statusCode).toBe(400);
    }

    const jsonErr = Object.assign(new SyntaxError('Unexpected token'), { status: 400 });
    expect(normalizeError(jsonErr).message).toBe('Invalid JSON request body');

    const tooLarge = { status: 413, type: 'entity.too.large' };
    expect(normalizeError(tooLarge).statusCode).toBe(413);

    const unknownNormalized = normalizeError(new Error('sensitive secret'));
    expect(unknownNormalized.statusCode).toBe(500);
    expect(unknownNormalized.message).toBe('Internal server error');
  });

  it('computes pagination metadata accurately for empty, middle, and final pages', () => {
    expect(buildPaginationMeta(1, 20, 0)).toEqual({
      page: 1,
      limit: 20,
      total: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    });

    expect(buildPaginationMeta(2, 10, 25)).toEqual({
      page: 2,
      limit: 10,
      total: 25,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true,
    });

    expect(buildPaginationMeta(3, 10, 25)).toEqual({
      page: 3,
      limit: 10,
      total: 25,
      totalPages: 3,
      hasNextPage: false,
      hasPreviousPage: true,
    });
  });
});
