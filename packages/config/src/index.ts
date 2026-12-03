import { z } from 'zod';

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    HOST: z.string().default('0.0.0.0'),
    MONGODB_URI: z.string().min(1),
    JWT_ACCESS_SECRET: z.string().min(16),
    JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
    JWT_REFRESH_SECRET: z.string().min(16),
    JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
    CORS_ORIGIN: z.string().min(1).optional(),
    LOG_LEVEL: z.string().default('info'),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      if (!data.CORS_ORIGIN) {
        ctx.addIssue({
          code: 'custom',
          path: ['CORS_ORIGIN'],
          message: 'CORS_ORIGIN must be explicitly configured in production',
        });
        return;
      }

      if (/localhost|127\.0\.0\.1/i.test(data.CORS_ORIGIN)) {
        ctx.addIssue({
          code: 'custom',
          path: ['CORS_ORIGIN'],
          message: 'CORS_ORIGIN must not point to localhost in production',
        });
      }
    }
  })
  .transform((data) => ({
    ...data,
    CORS_ORIGIN: data.CORS_ORIGIN ?? 'http://localhost:5173',
  }));

export type EnvConfig = z.output<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined> = process.env): EnvConfig {
  return envSchema.parse(source);
}

let cachedEnv: EnvConfig | undefined;

export function getEnv(): EnvConfig {
  if (!cachedEnv) {
    cachedEnv = parseEnv();
  }
  return cachedEnv;
}
