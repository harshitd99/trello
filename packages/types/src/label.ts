import type { ID, Timestamps } from './common.js';

export interface Label extends Timestamps {
  id: ID;
  boardId: ID;
  organizationId: ID;
  name: string;
  color: string;
}
