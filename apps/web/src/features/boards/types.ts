import type {
  Board,
  BoardMemberDto,
  BoardMembership,
  BoardRole,
  BoardSummary,
  OrganizationRole,
  PaginatedResult,
} from '@trello/types';
import type {
  AddBoardMemberInput,
  CreateBoardInput,
  ListBoardMembersQuery,
  ListBoardsQuery,
  UpdateBoardInput,
  UpdateBoardMemberRoleInput,
} from '@trello/validation';

export type {
  AddBoardMemberInput,
  Board,
  BoardMemberDto,
  BoardMembership,
  BoardRole,
  BoardSummary,
  CreateBoardInput,
  ListBoardMembersQuery,
  ListBoardsQuery,
  OrganizationRole,
  PaginatedResult,
  UpdateBoardInput,
  UpdateBoardMemberRoleInput,
};

export interface DeleteBoardPayload {
  deleted: true;
  id: string;
}

export interface RemoveBoardMemberPayload {
  deleted: true;
  id: string;
  boardId: string;
  organizationId: string;
  userId: string;
}

export interface CreateBoardFormValues {
  name: string;
  description: string;
}

export type CreateBoardField = keyof CreateBoardFormValues;

export interface UpdateBoardFormValues {
  name: string;
  description: string;
}

export type UpdateBoardField = keyof UpdateBoardFormValues;

export interface AddBoardMemberFormValues {
  userId: string;
  role: BoardRole;
}

export type AddBoardMemberField = keyof AddBoardMemberFormValues;

export type BoardFieldErrors<TField extends string> = Partial<Record<TField, string>>;
