import { z } from 'zod';
import { paginationQuerySchema } from './common.js';

export const listActivityQuerySchema = paginationQuerySchema;

export type ListActivityQuery = z.infer<typeof listActivityQuerySchema>;
