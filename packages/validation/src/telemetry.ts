import { z } from 'zod';
import { trimmedString } from './common.js';

export const CLIENT_ERROR_SOURCES = [
  'error-boundary',
  'window-error',
  'unhandled-rejection',
] as const;

export type ClientErrorSource = (typeof CLIENT_ERROR_SOURCES)[number];

export const clientErrorReportSchema = z.object({
  message: trimmedString('Message', 1, 500),
  name: trimmedString('Name', 1, 120).optional(),
  route: trimmedString('Route', 1, 256).optional(),
  source: z.enum(CLIENT_ERROR_SOURCES).default('error-boundary'),
  componentStack: z
    .string()
    .trim()
    .max(2000, 'Component stack must be at most 2000 characters')
    .optional(),
  release: trimmedString('Release', 1, 64).optional(),
});

export type ClientErrorReportInput = z.infer<typeof clientErrorReportSchema>;
