import type { ID, Timestamps } from './common.js';

export interface List extends Timestamps {
  id: ID;
  boardId: ID;
  organizationId: ID;
  name: string;
  position: number;
  isArchived: boolean;
}
