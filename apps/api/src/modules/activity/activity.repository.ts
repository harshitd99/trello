import mongoose from 'mongoose';
import type { Logger } from 'pino';
import type {
  Activity,
  ActivityDto,
  ActivityEntityType,
  ActivityType,
  PaginatedResult,
  UserSummary,
} from '@trello/types';
import type { ListActivityQuery } from '@trello/validation';
import { createSilentLogger } from '../../config/logger.js';
import { buildPaginationMeta } from '../../utils/pagination.js';
import { UserModel } from '../users/user.model.js';
import {
  ActivityModel,
  toActivityDto,
  toPublicActivity,
  type ActivityLeanDocument,
} from './activity.model.js';

export interface CreateActivityRecordInput {
  organizationId: string;
  boardId?: string | null;
  listId?: string | null;
  cardId?: string | null;
  actorId: string;
  type: ActivityType;
  entityType: ActivityEntityType;
  entityId: string;
  summary: string;
  metadata?: Record<string, unknown>;
}

export interface ListOrganizationActivityOptions {
  allowedBoardIds?: readonly string[];
}

export interface ActivityRepository {
  createActivity(input: CreateActivityRecordInput): Promise<ActivityDto>;
  listByOrganization(
    organizationId: string,
    query?: Partial<ListActivityQuery>,
    options?: ListOrganizationActivityOptions,
  ): Promise<PaginatedResult<ActivityDto>>;
  listByBoard(
    boardId: string,
    query?: Partial<ListActivityQuery>,
  ): Promise<PaginatedResult<ActivityDto>>;
  listByCard(
    cardId: string,
    query?: Partial<ListActivityQuery>,
  ): Promise<PaginatedResult<ActivityDto>>;
  deleteByCardId?(cardId: string): Promise<number>;
  deleteByListId?(listId: string): Promise<number>;
  deleteByBoardId?(boardId: string): Promise<number>;
  deleteByOrganizationId?(organizationId: string): Promise<number>;
}

function buildFallbackActor(actorId: string): UserSummary {
  return {
    id: actorId,
    username: 'unknown',
    email: '',
    name: 'Unknown user',
  };
}

export class MongooseActivityRepository implements ActivityRepository {
  private readonly logger: Logger;

  constructor(options: { logger?: Logger } = {}) {
    this.logger = options.logger ?? createSilentLogger();
  }

  async createActivity(input: CreateActivityRecordInput): Promise<ActivityDto> {
    const created = await ActivityModel.create({
      organizationId: new mongoose.Types.ObjectId(input.organizationId),
      boardId: input.boardId ? new mongoose.Types.ObjectId(input.boardId) : null,
      listId: input.listId ? new mongoose.Types.ObjectId(input.listId) : null,
      cardId: input.cardId ? new mongoose.Types.ObjectId(input.cardId) : null,
      actorId: new mongoose.Types.ObjectId(input.actorId),
      type: input.type,
      entityType: input.entityType,
      entityId: new mongoose.Types.ObjectId(input.entityId),
      summary: input.summary.trim().slice(0, 300),
      metadata: input.metadata ?? {},
    });

    const publicActivity = toPublicActivity(created);
    const actors = await this.loadActorsMap([publicActivity.actorId]);
    return toActivityDto(
      publicActivity,
      actors.get(publicActivity.actorId) ?? buildFallbackActor(publicActivity.actorId),
    );
  }

  async listByOrganization(
    organizationId: string,
    query: Partial<ListActivityQuery> = {},
    options?: ListOrganizationActivityOptions,
  ): Promise<PaginatedResult<ActivityDto>> {
    if (options?.allowedBoardIds === undefined) {
      return this.listByFilter('organizationId', organizationId, query);
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    if (!mongoose.isValidObjectId(organizationId)) {
      return {
        items: [],
        meta: buildPaginationMeta(page, limit, 0),
      };
    }

    const validBoardObjectIds = options.allowedBoardIds
      .filter((id) => mongoose.isValidObjectId(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    const filter: Record<string, unknown> = {
      organizationId: new mongoose.Types.ObjectId(organizationId),
      ...(validBoardObjectIds.length > 0
        ? { $or: [{ boardId: null }, { boardId: { $in: validBoardObjectIds } }] }
        : { boardId: null }),
    };

    return this.executeListQuery(filter, query);
  }

  async listByBoard(
    boardId: string,
    query: Partial<ListActivityQuery> = {},
  ): Promise<PaginatedResult<ActivityDto>> {
    return this.listByFilter('boardId', boardId, query);
  }

  async listByCard(
    cardId: string,
    query: Partial<ListActivityQuery> = {},
  ): Promise<PaginatedResult<ActivityDto>> {
    return this.listByFilter('cardId', cardId, query);
  }

  async deleteByCardId(cardId: string): Promise<number> {
    if (!mongoose.isValidObjectId(cardId)) {
      return 0;
    }
    const res = await ActivityModel.deleteMany({
      cardId: new mongoose.Types.ObjectId(cardId),
    }).exec();
    return res.deletedCount ?? 0;
  }

  async deleteByListId(listId: string): Promise<number> {
    if (!mongoose.isValidObjectId(listId)) {
      return 0;
    }
    const res = await ActivityModel.deleteMany({
      listId: new mongoose.Types.ObjectId(listId),
    }).exec();
    return res.deletedCount ?? 0;
  }

  async deleteByBoardId(boardId: string): Promise<number> {
    if (!mongoose.isValidObjectId(boardId)) {
      return 0;
    }
    const res = await ActivityModel.deleteMany({
      boardId: new mongoose.Types.ObjectId(boardId),
    }).exec();
    return res.deletedCount ?? 0;
  }

  async deleteByOrganizationId(organizationId: string): Promise<number> {
    if (!mongoose.isValidObjectId(organizationId)) {
      return 0;
    }
    const res = await ActivityModel.deleteMany({
      organizationId: new mongoose.Types.ObjectId(organizationId),
    }).exec();
    return res.deletedCount ?? 0;
  }

  private async listByFilter(
    field: 'organizationId' | 'boardId' | 'cardId',
    id: string,
    query: Partial<ListActivityQuery>,
  ): Promise<PaginatedResult<ActivityDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    if (!mongoose.isValidObjectId(id)) {
      return {
        items: [],
        meta: buildPaginationMeta(page, limit, 0),
      };
    }

    return this.executeListQuery({ [field]: new mongoose.Types.ObjectId(id) }, query);
  }

  private async executeListQuery(
    filter: Record<string, unknown>,
    query: Partial<ListActivityQuery>,
  ): Promise<PaginatedResult<ActivityDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const dir = query.sortOrder === 'asc' ? 1 : -1;

    const [docs, total] = await Promise.all([
      ActivityModel.find(filter)
        .sort({ createdAt: dir, _id: dir })
        .skip(skip)
        .limit(limit)
        .lean<ActivityLeanDocument[]>()
        .exec(),
      ActivityModel.countDocuments(filter).exec(),
    ]);

    const activities: Activity[] = docs.map(toPublicActivity);
    const actors = await this.loadActorsMap(activities.map((a) => a.actorId));

    return {
      items: activities.map((activity) =>
        toActivityDto(
          activity,
          actors.get(activity.actorId) ?? buildFallbackActor(activity.actorId),
        ),
      ),
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  private async loadActorsMap(actorIds: readonly string[]): Promise<Map<string, UserSummary>> {
    const validIds = Array.from(new Set(actorIds)).filter((id) => mongoose.isValidObjectId(id));
    const map = new Map<string, UserSummary>();
    if (validIds.length === 0) {
      return map;
    }

    const users = await UserModel.find({ _id: { $in: validIds } })
      .select('username email name')
      .lean<
        Array<{ _id: mongoose.Types.ObjectId; username: string; email: string; name: string }>
      >()
      .exec();

    for (const user of users) {
      const id = String(user._id);
      map.set(id, {
        id,
        username: user.username,
        email: user.email,
        name: user.name,
      });
    }

    this.logger.debug?.(
      { requested: validIds.length, found: users.length },
      'Loaded activity actors',
    );
    return map;
  }
}
