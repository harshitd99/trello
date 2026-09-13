export type ID = string;

export type UserRole = 'owner' | 'admin' | 'member';

export interface User {
  id: ID;
  email: string;
  name: string;
}

export interface Organization {
  id: ID;
  name: string;
  slug: string;
}

export interface Board {
  id: ID;
  organizationId: ID;
  name: string;
}
