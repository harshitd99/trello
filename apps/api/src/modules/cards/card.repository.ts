import mongoose, { type ClientSession } from 'mongoose';
import type { Logger } from 'pino';
import type { Card, CardDetailDto, Label, PaginatedResult, UserSummary } from '@trello/types';
import type { ListCardsQuery } from '@trello/validation';
import type { CardLookupRepository } from '../../authorization/types.js';
import { createSilentLogger } from '../../config/logger.js';
import {
  runWithOptionalTransaction,
  type TransactionExecutionMode,
  type TransactionSessionClient,
} from '../../database/index.js';
import { AppError, buildPaginationMeta } from '../../utils/index.js';
import { CommentModel } from '../comments/comment.model.js';
import { LabelModel, toPublicLabel, type LabelLeanDocument } from '../labels/label.model.js';
import { ListModel, type ListLeanDocument } from '../lists/list.model.js';
import { UserModel, type UserLeanDocument } from '../users/user.model.js';
import {
  CardModel,
  mapCardDuplicateKeyError,
  toCardDetailDto,
  toPublicCard,
  type CardLeanDocument,
} from './card.model.js';

const MAX_POSITION_ATTEMPTS = 6;
const TEMP_POSITION_OFFSET = 1_000_000;
const TEMP_RETRY_DELAY_MS = 15;

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function hasInFlightTempPositions(docs: readonly Pick<CardLeanDocument, 'position'>[]): boolean {
  return docs.some((doc) => doc.position >= TEMP_POSITION_OFFSET);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toUniqueObjectIds(ids: readonly string[] | undefined): mongoose.Types.ObjectId[] {
  if (!ids || ids.length === 0) {
    return [];
  }
  const unique = Array.from(new Set(ids));
  return unique.map((id) => new mongoose.Types.ObjectId(id));
}

export interface CreateCardRecordInput {
  listId: string;
  title: string;
  description?: string;
  position?: number;
  dueDate?: string | null;
  assigneeIds?: readonly string[];
  labelIds?: readonly string[];
  createdById: string;
}

export interface CreateCardRecordResult {
  card: Card;
  consistencyMode: TransactionExecutionMode;
}

export interface UpdateCardRecordInput {
  title?: string;
  description?: string | null;
  dueDate?: string | null;
  assigneeIds?: readonly string[];
  labelIds?: readonly string[];
  isArchived?: boolean;
}

export interface UpdateCardRecordResult {
  card: Card;
  consistencyMode: TransactionExecutionMode;
}

export interface MoveCardRecordInput {
  targetListId: string;
  position: number;
}

export interface MoveCardRecordResult {
  card: Card;
  consistencyMode: TransactionExecutionMode;
}

export interface DeleteCardCascadeResult {
  card: Card;
  shiftedCount: number;
  consistencyMode: TransactionExecutionMode;
}

export interface CardRepository extends CardLookupRepository {
  findById(cardId: string): Promise<Card | null>;
  findDetailById(cardId: string): Promise<CardDetailDto | null>;
  listByBoard(boardId: string, query?: Partial<ListCardsQuery>): Promise<PaginatedResult<Card>>;
  listByList(listId: string, options?: { includeArchived?: boolean }): Promise<Card[]>;
  createCard(input: CreateCardRecordInput): Promise<CreateCardRecordResult>;
  updateCard(cardId: string, input: UpdateCardRecordInput): Promise<UpdateCardRecordResult | null>;
  moveCard(cardId: string, input: MoveCardRecordInput): Promise<MoveCardRecordResult | null>;
  deleteCardCascade(cardId: string): Promise<DeleteCardCascadeResult | null>;
  deleteByListId?(listId: string): Promise<number>;
  deleteByBoardId?(boardId: string): Promise<number>;
  deleteByOrganizationId?(organizationId: string): Promise<number>;
  removeAssigneeByOrganization?(organizationId: string, userId: string): Promise<number>;
  removeAssigneeByBoard?(boardId: string, userId: string): Promise<number>;
  addLabelToCard(cardId: string, labelId: string): Promise<Card | null>;
  removeLabelFromCard(cardId: string, labelId: string): Promise<Card | null>;
  removeLabelFromCards?(boardId: string, labelId: string): Promise<number>;
}

export interface MongooseCardRepositoryOptions {
  logger?: Logger;
  transactionClient?: TransactionSessionClient;
}

interface PositionTransition {
  id: string;
  oldPosition: number;
  tempPosition: number;
  finalPosition: number;
}

function isCardPositionConflict(error: unknown): boolean {
  if (error instanceof AppError && error.code === 'CONFLICT') {
    return Boolean(
      error.details?.some(
        (d) => d.code === 'DUPLICATE_CARD_POSITION' || d.code === 'CARD_POSITION_CONFLICT',
      ),
    );
  }
  return Boolean(mapCardDuplicateKeyError(error));
}

function buildCardPositionConflictError(
  message = 'List cards changed concurrently; please refresh and retry',
): AppError {
  return AppError.conflict(message, [
    {
      field: 'position',
      message,
      code: 'CARD_POSITION_CONFLICT',
    },
  ]);
}

/**
 * Mongoose-backed persistence adapter for cards.
 * Enforces unique contiguous card positions per list via `{ listId: 1, position: 1 }`
 * using MongoDB transactions when supported and explicit two-phase compensating
 * rollbacks on standalone MongoDB servers.
 */
export class MongooseCardRepository implements CardRepository {
  private readonly logger: Logger;
  private readonly transactionClient?: TransactionSessionClient;

  constructor(options: MongooseCardRepositoryOptions = {}) {
    this.logger = options.logger ?? createSilentLogger();
    this.transactionClient = options.transactionClient;
  }

  async findById(cardId: string): Promise<Card | null> {
    if (!mongoose.isValidObjectId(cardId)) {
      return null;
    }

    const doc = await CardModel.findById(cardId).lean<CardLeanDocument>().exec();
    return doc ? toPublicCard(doc) : null;
  }

  async findDetailById(cardId: string): Promise<CardDetailDto | null> {
    if (!mongoose.isValidObjectId(cardId)) {
      return null;
    }

    const doc = await CardModel.findById(cardId).lean<CardLeanDocument>().exec();
    if (!doc) {
      return null;
    }

    const card = toPublicCard(doc);
    const [assignees, labels, commentCount] = await Promise.all([
      this.loadAssignees(card.assigneeIds),
      this.loadLabels(card.labelIds),
      CommentModel.countDocuments({ cardId: doc._id }).exec(),
    ]);
    return toCardDetailDto(card, assignees, commentCount, labels);
  }

  async listByBoard(
    boardId: string,
    query: Partial<ListCardsQuery> = {},
  ): Promise<PaginatedResult<Card>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    if (!mongoose.isValidObjectId(boardId)) {
      return {
        items: [],
        meta: buildPaginationMeta(page, limit, 0),
      };
    }

    const filter: Record<string, unknown> = {
      boardId: new mongoose.Types.ObjectId(boardId),
      position: { $lt: TEMP_POSITION_OFFSET },
    };

    if (query.listId) {
      if (!mongoose.isValidObjectId(query.listId)) {
        return {
          items: [],
          meta: buildPaginationMeta(page, limit, 0),
        };
      }
      filter.listId = new mongoose.Types.ObjectId(query.listId);
    }

    if (query.assigneeId) {
      if (!mongoose.isValidObjectId(query.assigneeId)) {
        return {
          items: [],
          meta: buildPaginationMeta(page, limit, 0),
        };
      }
      filter.assigneeIds = new mongoose.Types.ObjectId(query.assigneeId);
    }

    if (query.labelId) {
      if (!mongoose.isValidObjectId(query.labelId)) {
        return {
          items: [],
          meta: buildPaginationMeta(page, limit, 0),
        };
      }
      filter.labelIds = new mongoose.Types.ObjectId(query.labelId);
    }

    if (!query.includeArchived) {
      filter.isArchived = false;
    }

    if (query.search) {
      const pattern = new RegExp(escapeRegex(query.search), 'i');
      filter.$or = [{ title: pattern }, { description: pattern }];
    }

    const skip = (page - 1) * limit;
    const positionDirection = query.sortOrder === 'desc' ? -1 : 1;

    const [docs, total] = await Promise.all([
      CardModel.find(filter)
        .sort({ listId: 1, position: positionDirection, _id: 1 })
        .skip(skip)
        .limit(limit)
        .lean<CardLeanDocument[]>()
        .exec(),
      CardModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map(toPublicCard),
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async listByList(listId: string, options: { includeArchived?: boolean } = {}): Promise<Card[]> {
    if (!mongoose.isValidObjectId(listId)) {
      return [];
    }

    const filter: Record<string, unknown> = {
      listId: new mongoose.Types.ObjectId(listId),
      position: { $lt: TEMP_POSITION_OFFSET },
    };
    if (!options.includeArchived) {
      filter.isArchived = false;
    }

    const docs = await CardModel.find(filter)
      .sort({ position: 1, _id: 1 })
      .lean<CardLeanDocument[]>()
      .exec();

    return docs.map(toPublicCard);
  }

  async createCard(input: CreateCardRecordInput): Promise<CreateCardRecordResult> {
    if (!mongoose.isValidObjectId(input.listId) || !mongoose.isValidObjectId(input.createdById)) {
      throw AppError.badRequest('Invalid list or user identifier');
    }

    const listDoc = await ListModel.findById(input.listId).lean<ListLeanDocument>().exec();
    if (!listDoc) {
      throw AppError.notFound('Target list not found');
    }

    const listObjectId = new mongoose.Types.ObjectId(String(listDoc._id));
    const boardObjectId = new mongoose.Types.ObjectId(String(listDoc.boardId));
    const orgObjectId = new mongoose.Types.ObjectId(String(listDoc.organizationId));
    const createdByObjectId = new mongoose.Types.ObjectId(input.createdById);
    const trimmedTitle = input.title.trim();
    const trimmedDescription = input.description?.trim();
    const dueDate =
      input.dueDate === undefined || input.dueDate === null ? null : new Date(input.dueDate);
    const assigneeIds = toUniqueObjectIds(input.assigneeIds);
    const labelIds = toUniqueObjectIds(input.labelIds);

    if (input.position === undefined) {
      for (let attempt = 0; attempt < MAX_POSITION_ATTEMPTS; attempt += 1) {
        const highest = await CardModel.findOne({ listId: listObjectId })
          .sort({ position: -1 })
          .select('position')
          .lean<{ position: number }>()
          .exec();

        if (highest && highest.position >= TEMP_POSITION_OFFSET) {
          if (attempt < MAX_POSITION_ATTEMPTS - 1) {
            await delayMs(TEMP_RETRY_DELAY_MS * (attempt + 1));
            continue;
          }
          throw buildCardPositionConflictError(
            'Cards in this list are currently being reordered; please retry',
          );
        }

        const nextPosition = highest ? highest.position + 1 : 0;

        try {
          const created = await CardModel.create({
            listId: listObjectId,
            boardId: boardObjectId,
            organizationId: orgObjectId,
            title: trimmedTitle,
            ...(trimmedDescription ? { description: trimmedDescription } : {}),
            position: nextPosition,
            assigneeIds,
            labelIds,
            dueDate,
            isArchived: false,
            createdById: createdByObjectId,
          });

          return {
            card: toPublicCard(created),
            consistencyMode: 'compensating_fallback',
          };
        } catch (error) {
          const conflict = mapCardDuplicateKeyError(error);
          if (conflict && attempt < MAX_POSITION_ATTEMPTS - 1) {
            continue;
          }
          if (conflict) {
            throw conflict;
          }
          throw error;
        }
      }

      throw AppError.conflict('Unable to allocate a unique card position; please retry');
    }

    const requestedPosition = Math.max(0, Math.floor(input.position));

    for (let attempt = 0; attempt < MAX_POSITION_ATTEMPTS; attempt += 1) {
      const existing = await CardModel.find({ listId: listObjectId })
        .sort({ position: 1, _id: 1 })
        .lean<CardLeanDocument[]>()
        .exec();

      if (hasInFlightTempPositions(existing)) {
        if (attempt < MAX_POSITION_ATTEMPTS - 1) {
          await delayMs(TEMP_RETRY_DELAY_MS * (attempt + 1));
          continue;
        }
        throw buildCardPositionConflictError(
          'Cards in this list are currently being reordered; please retry',
        );
      }

      const insertPosition = Math.min(requestedPosition, existing.length);
      const toShiftDesc = existing
        .filter((doc) => doc.position >= insertPosition)
        .sort((a, b) => b.position - a.position);

      try {
        const { result, mode } = await runWithOptionalTransaction({
          client: this.transactionClient,
          logger: this.logger,
          operationName: 'card:createWithExplicitPosition',
          runTransactional: async (session) => {
            try {
              for (const doc of toShiftDesc) {
                const res = await CardModel.updateOne(
                  { _id: doc._id, listId: listObjectId, position: doc.position },
                  { $set: { position: doc.position + 1 } },
                  { session },
                ).exec();

                if (res.matchedCount !== 1) {
                  throw buildCardPositionConflictError();
                }
              }

              const [created] = await CardModel.create(
                [
                  {
                    listId: listObjectId,
                    boardId: boardObjectId,
                    organizationId: orgObjectId,
                    title: trimmedTitle,
                    ...(trimmedDescription ? { description: trimmedDescription } : {}),
                    position: insertPosition,
                    assigneeIds,
                    labelIds,
                    dueDate,
                    isArchived: false,
                    createdById: createdByObjectId,
                  },
                ],
                { session },
              );

              return toPublicCard(created!);
            } catch (error) {
              throw mapCardDuplicateKeyError(error) ?? error;
            }
          },
          runCompensating: async () => {
            const shifted: Array<{ id: mongoose.Types.ObjectId; oldPosition: number }> = [];

            try {
              for (const doc of toShiftDesc) {
                const updated = await CardModel.findOneAndUpdate(
                  { _id: doc._id, listId: listObjectId, position: doc.position },
                  { $set: { position: doc.position + 1 } },
                  { new: false },
                )
                  .lean<CardLeanDocument>()
                  .exec();

                if (!updated) {
                  throw buildCardPositionConflictError();
                }

                shifted.push({
                  id: new mongoose.Types.ObjectId(String(doc._id)),
                  oldPosition: doc.position,
                });
              }

              const created = await CardModel.create({
                listId: listObjectId,
                boardId: boardObjectId,
                organizationId: orgObjectId,
                title: trimmedTitle,
                ...(trimmedDescription ? { description: trimmedDescription } : {}),
                position: insertPosition,
                assigneeIds,
                labelIds,
                dueDate,
                isArchived: false,
                createdById: createdByObjectId,
              });

              return toPublicCard(created);
            } catch (error) {
              if (shifted.length > 0) {
                try {
                  const restoreAsc = [...shifted].sort((a, b) => a.oldPosition - b.oldPosition);
                  for (const item of restoreAsc) {
                    const rollbackRes = await CardModel.updateOne(
                      { _id: item.id, listId: listObjectId, position: item.oldPosition + 1 },
                      { $set: { position: item.oldPosition } },
                    ).exec();
                    if (rollbackRes.matchedCount !== 1) {
                      throw buildCardPositionConflictError(
                        'Compensating rollback could not restore shifted card position',
                      );
                    }
                  }
                } catch (rollbackError) {
                  this.logger.error(
                    {
                      err: rollbackError,
                      originalError: error,
                      listId: input.listId,
                      insertPosition,
                    },
                    'Compensating rollback failed after explicit-position card creation failure',
                  );
                  throw AppError.internal(
                    'Failed to complete card creation cleanly',
                    rollbackError,
                  );
                }
              }

              throw mapCardDuplicateKeyError(error) ?? error;
            }
          },
        });

        return {
          card: result,
          consistencyMode: mode,
        };
      } catch (error) {
        if (isCardPositionConflict(error) && attempt < MAX_POSITION_ATTEMPTS - 1) {
          await delayMs(TEMP_RETRY_DELAY_MS * (attempt + 1));
          continue;
        }
        throw error;
      }
    }

    throw AppError.conflict('Card position conflict detected; please retry');
  }

  async updateCard(
    cardId: string,
    input: UpdateCardRecordInput,
  ): Promise<UpdateCardRecordResult | null> {
    if (!mongoose.isValidObjectId(cardId)) {
      return null;
    }

    const updateSet: Record<string, unknown> = {};
    const updateUnset: Record<string, 1> = {};

    if (input.title !== undefined) {
      updateSet.title = input.title.trim();
    }
    if (input.description === null) {
      updateUnset.description = 1;
    } else if (input.description !== undefined) {
      const trimmed = input.description.trim();
      if (trimmed.length === 0) {
        updateUnset.description = 1;
      } else {
        updateSet.description = trimmed;
      }
    }
    if (input.dueDate !== undefined) {
      updateSet.dueDate = input.dueDate === null ? null : new Date(input.dueDate);
    }
    if (input.assigneeIds !== undefined) {
      updateSet.assigneeIds = toUniqueObjectIds(input.assigneeIds);
    }
    if (input.labelIds !== undefined) {
      updateSet.labelIds = toUniqueObjectIds(input.labelIds);
    }
    if (input.isArchived !== undefined) {
      updateSet.isArchived = input.isArchived;
    }

    const updateDoc: Record<string, unknown> = {};
    if (Object.keys(updateSet).length > 0) {
      updateDoc.$set = updateSet;
    }
    if (Object.keys(updateUnset).length > 0) {
      updateDoc.$unset = updateUnset;
    }

    const cardObjectId = new mongoose.Types.ObjectId(cardId);

    for (let attempt = 0; attempt < MAX_POSITION_ATTEMPTS; attempt += 1) {
      const updated = await CardModel.findOneAndUpdate(
        { _id: cardObjectId, position: { $lt: TEMP_POSITION_OFFSET } },
        updateDoc,
        { new: true, runValidators: true },
      )
        .lean<CardLeanDocument>()
        .exec();

      if (updated) {
        return {
          card: toPublicCard(updated),
          consistencyMode: 'compensating_fallback',
        };
      }

      const existing = await CardModel.findById(cardObjectId)
        .select('position')
        .lean<{ position: number }>()
        .exec();

      if (!existing) {
        return null;
      }

      if (existing.position >= TEMP_POSITION_OFFSET) {
        if (attempt < MAX_POSITION_ATTEMPTS - 1) {
          await delayMs(TEMP_RETRY_DELAY_MS * (attempt + 1));
          continue;
        }
        throw buildCardPositionConflictError('Card is currently being moved; please retry');
      }
    }

    throw buildCardPositionConflictError('Card is currently being moved; please retry');
  }

  async moveCard(cardId: string, input: MoveCardRecordInput): Promise<MoveCardRecordResult | null> {
    if (!mongoose.isValidObjectId(cardId) || !mongoose.isValidObjectId(input.targetListId)) {
      return null;
    }

    const cardObjectId = new mongoose.Types.ObjectId(cardId);
    const targetListObjectId = new mongoose.Types.ObjectId(input.targetListId);
    const requestedPosition = Math.max(0, Math.floor(input.position));

    for (let attempt = 0; attempt < MAX_POSITION_ATTEMPTS; attempt += 1) {
      const [currentCard, targetList] = await Promise.all([
        CardModel.findById(cardObjectId).lean<CardLeanDocument>().exec(),
        ListModel.findById(targetListObjectId).lean<ListLeanDocument>().exec(),
      ]);

      if (!currentCard) {
        return null;
      }

      if (!targetList) {
        throw AppError.notFound('Target list not found');
      }

      if (
        String(currentCard.boardId) !== String(targetList.boardId) ||
        String(currentCard.organizationId) !== String(targetList.organizationId)
      ) {
        throw AppError.forbidden('Forbidden');
      }

      const sourceListId = String(currentCard.listId);
      const sourceListObjectId = new mongoose.Types.ObjectId(sourceListId);

      if (sourceListId === input.targetListId) {
        const listCards = await CardModel.find({ listId: sourceListObjectId })
          .sort({ position: 1, _id: 1 })
          .lean<CardLeanDocument[]>()
          .exec();

        if (hasInFlightTempPositions(listCards)) {
          if (attempt < MAX_POSITION_ATTEMPTS - 1) {
            await delayMs(TEMP_RETRY_DELAY_MS * (attempt + 1));
            continue;
          }
          throw buildCardPositionConflictError(
            'Cards in this list are currently being moved; please retry',
          );
        }

        const latestCard = listCards.find((doc) => String(doc._id) === cardId);
        if (!latestCard) {
          return null;
        }

        const orderedIds = listCards.map((doc) => String(doc._id)).filter((id) => id !== cardId);
        const targetIndex = Math.min(requestedPosition, orderedIds.length);
        orderedIds.splice(targetIndex, 0, cardId);

        const transitions = this.buildListTransitions(listCards, orderedIds);
        if (transitions.length === 0) {
          return {
            card: toPublicCard(latestCard),
            consistencyMode: 'compensating_fallback',
          };
        }

        try {
          const { result, mode } = await runWithOptionalTransaction({
            client: this.transactionClient,
            logger: this.logger,
            operationName: 'card:moveSameList',
            runTransactional: async (session) => {
              await this.applyListTransitionsTransactional(
                sourceListObjectId,
                transitions,
                session,
              );
              const refreshed = await CardModel.findOne({
                _id: cardObjectId,
                listId: sourceListObjectId,
              })
                .session(session)
                .lean<CardLeanDocument>()
                .exec();

              if (!refreshed) {
                throw AppError.notFound('Card not found');
              }

              return toPublicCard(refreshed);
            },
            runCompensating: async () => {
              await this.applyListTransitionsCompensating(
                sourceListObjectId,
                transitions,
                'card:moveSameList',
              );

              const refreshed = await CardModel.findOne({
                _id: cardObjectId,
                listId: sourceListObjectId,
              })
                .lean<CardLeanDocument>()
                .exec();

              if (!refreshed) {
                throw AppError.notFound('Card not found');
              }

              return toPublicCard(refreshed);
            },
          });

          return {
            card: result,
            consistencyMode: mode,
          };
        } catch (error) {
          if (isCardPositionConflict(error) && attempt < MAX_POSITION_ATTEMPTS - 1) {
            await delayMs(TEMP_RETRY_DELAY_MS * (attempt + 1));
            continue;
          }
          throw error;
        }
      }

      const [sourceCards, targetCards] = await Promise.all([
        CardModel.find({ listId: sourceListObjectId })
          .sort({ position: 1, _id: 1 })
          .lean<CardLeanDocument[]>()
          .exec(),
        CardModel.find({ listId: targetListObjectId })
          .sort({ position: 1, _id: 1 })
          .lean<CardLeanDocument[]>()
          .exec(),
      ]);

      if (hasInFlightTempPositions(sourceCards) || hasInFlightTempPositions(targetCards)) {
        if (attempt < MAX_POSITION_ATTEMPTS - 1) {
          await delayMs(TEMP_RETRY_DELAY_MS * (attempt + 1));
          continue;
        }
        throw buildCardPositionConflictError(
          'Cards in source or target list are currently being moved; please retry',
        );
      }

      const movingCard = sourceCards.find((doc) => String(doc._id) === cardId);
      if (!movingCard) {
        continue;
      }

      const sourceSubsequent = sourceCards.filter((doc) => doc.position > movingCard.position);
      const sourceMaxPos =
        sourceCards.length > 0 ? sourceCards[sourceCards.length - 1]!.position : 0;
      const sourceTempBase = Math.max(
        sourceMaxPos + sourceCards.length + 1000,
        TEMP_POSITION_OFFSET,
      );
      const sourceTransitions: PositionTransition[] = sourceSubsequent.map((doc, idx) => ({
        id: String(doc._id),
        oldPosition: doc.position,
        tempPosition: sourceTempBase + idx,
        finalPosition: doc.position - 1,
      }));

      const targetInsertPos = Math.min(requestedPosition, targetCards.length);
      const targetToShift = targetCards.filter((doc) => doc.position >= targetInsertPos);
      const targetMaxPos =
        targetCards.length > 0 ? targetCards[targetCards.length - 1]!.position : 0;
      const targetTempBase = Math.max(
        targetMaxPos + targetCards.length + 1000,
        TEMP_POSITION_OFFSET,
      );
      const targetTransitions: PositionTransition[] = targetToShift.map((doc, idx) => ({
        id: String(doc._id),
        oldPosition: doc.position,
        tempPosition: targetTempBase + idx,
        finalPosition: doc.position + 1,
      }));
      const movingTempPos = targetTempBase + targetTransitions.length + 1;

      try {
        const { result, mode } = await runWithOptionalTransaction({
          client: this.transactionClient,
          logger: this.logger,
          operationName: 'card:moveCrossList',
          runTransactional: async (session) => {
            try {
              await this.applyListTransitionsTransactional(
                targetListObjectId,
                targetTransitions,
                session,
              );

              const moved = await CardModel.findOneAndUpdate(
                {
                  _id: cardObjectId,
                  listId: sourceListObjectId,
                  position: movingCard.position,
                },
                {
                  $set: {
                    listId: targetListObjectId,
                    position: targetInsertPos,
                  },
                },
                { new: true, session },
              )
                .lean<CardLeanDocument>()
                .exec();

              if (!moved) {
                throw buildCardPositionConflictError();
              }

              await this.applyListTransitionsTransactional(
                sourceListObjectId,
                sourceTransitions,
                session,
              );

              return toPublicCard(moved);
            } catch (error) {
              throw mapCardDuplicateKeyError(error) ?? error;
            }
          },
          runCompensating: async () => {
            const targetToTemp: PositionTransition[] = [];
            const sourceToTemp: PositionTransition[] = [];
            const targetToFinal: PositionTransition[] = [];
            const sourceToFinal: PositionTransition[] = [];
            let cardMovedToTargetTemp = false;
            let cardMovedToTargetFinal = false;

            try {
              // Phase 1: Isolate both source and target lists using temporary positions >= 1_000_000.
              for (const item of targetTransitions) {
                const res = await CardModel.findOneAndUpdate(
                  {
                    _id: new mongoose.Types.ObjectId(item.id),
                    listId: targetListObjectId,
                    position: item.oldPosition,
                  },
                  { $set: { position: item.tempPosition } },
                  { new: false },
                )
                  .lean<CardLeanDocument>()
                  .exec();

                if (!res) {
                  throw buildCardPositionConflictError();
                }
                targetToTemp.push(item);
              }

              for (const item of sourceTransitions) {
                const res = await CardModel.findOneAndUpdate(
                  {
                    _id: new mongoose.Types.ObjectId(item.id),
                    listId: sourceListObjectId,
                    position: item.oldPosition,
                  },
                  { $set: { position: item.tempPosition } },
                  { new: false },
                )
                  .lean<CardLeanDocument>()
                  .exec();

                if (!res) {
                  throw buildCardPositionConflictError();
                }
                sourceToTemp.push(item);
              }

              const movedToTemp = await CardModel.findOneAndUpdate(
                {
                  _id: cardObjectId,
                  listId: sourceListObjectId,
                  position: movingCard.position,
                },
                {
                  $set: {
                    listId: targetListObjectId,
                    position: movingTempPos,
                  },
                },
                { new: false },
              )
                .lean<CardLeanDocument>()
                .exec();

              if (!movedToTemp) {
                throw buildCardPositionConflictError();
              }
              cardMovedToTargetTemp = true;

              // Phase 2: Commit final contiguous positions in target and source lists.
              for (const item of targetTransitions) {
                const res = await CardModel.findOneAndUpdate(
                  {
                    _id: new mongoose.Types.ObjectId(item.id),
                    listId: targetListObjectId,
                    position: item.tempPosition,
                  },
                  { $set: { position: item.finalPosition } },
                  { new: false },
                )
                  .lean<CardLeanDocument>()
                  .exec();

                if (!res) {
                  throw buildCardPositionConflictError();
                }
                targetToFinal.push(item);
              }

              const movedFinal = await CardModel.findOneAndUpdate(
                {
                  _id: cardObjectId,
                  listId: targetListObjectId,
                  position: movingTempPos,
                },
                { $set: { position: targetInsertPos } },
                { new: true },
              )
                .lean<CardLeanDocument>()
                .exec();

              if (!movedFinal) {
                throw buildCardPositionConflictError();
              }
              cardMovedToTargetFinal = true;

              for (const item of sourceTransitions) {
                const res = await CardModel.findOneAndUpdate(
                  {
                    _id: new mongoose.Types.ObjectId(item.id),
                    listId: sourceListObjectId,
                    position: item.tempPosition,
                  },
                  { $set: { position: item.finalPosition } },
                  { new: false },
                )
                  .lean<CardLeanDocument>()
                  .exec();

                if (!res) {
                  throw buildCardPositionConflictError();
                }
                sourceToFinal.push(item);
              }

              return toPublicCard(movedFinal);
            } catch (error) {
              try {
                // Reverse order rollback: every step checks matchedCount === 1.
                for (const item of sourceToFinal) {
                  const res = await CardModel.updateOne(
                    {
                      _id: new mongoose.Types.ObjectId(item.id),
                      listId: sourceListObjectId,
                      position: item.finalPosition,
                    },
                    { $set: { position: item.tempPosition } },
                  ).exec();
                  if (res.matchedCount !== 1) {
                    throw buildCardPositionConflictError(
                      'Compensating rollback could not revert source card from final position',
                    );
                  }
                }

                if (cardMovedToTargetFinal) {
                  const res = await CardModel.updateOne(
                    {
                      _id: cardObjectId,
                      listId: targetListObjectId,
                      position: targetInsertPos,
                    },
                    { $set: { position: movingTempPos } },
                  ).exec();
                  if (res.matchedCount !== 1) {
                    throw buildCardPositionConflictError(
                      'Compensating rollback could not revert moved card from target final position',
                    );
                  }
                }

                for (const item of targetToFinal) {
                  const res = await CardModel.updateOne(
                    {
                      _id: new mongoose.Types.ObjectId(item.id),
                      listId: targetListObjectId,
                      position: item.finalPosition,
                    },
                    { $set: { position: item.tempPosition } },
                  ).exec();
                  if (res.matchedCount !== 1) {
                    throw buildCardPositionConflictError(
                      'Compensating rollback could not revert target card from final position',
                    );
                  }
                }

                if (cardMovedToTargetTemp) {
                  const res = await CardModel.updateOne(
                    {
                      _id: cardObjectId,
                      listId: targetListObjectId,
                      position: movingTempPos,
                    },
                    {
                      $set: {
                        listId: sourceListObjectId,
                        position: movingCard.position,
                      },
                    },
                  ).exec();
                  if (res.matchedCount !== 1) {
                    throw buildCardPositionConflictError(
                      'Compensating rollback could not restore moved card to source list',
                    );
                  }
                }

                for (const item of sourceToTemp) {
                  const res = await CardModel.updateOne(
                    {
                      _id: new mongoose.Types.ObjectId(item.id),
                      listId: sourceListObjectId,
                      position: item.tempPosition,
                    },
                    { $set: { position: item.oldPosition } },
                  ).exec();
                  if (res.matchedCount !== 1) {
                    throw buildCardPositionConflictError(
                      'Compensating rollback could not restore source card to original position',
                    );
                  }
                }

                for (const item of targetToTemp) {
                  const res = await CardModel.updateOne(
                    {
                      _id: new mongoose.Types.ObjectId(item.id),
                      listId: targetListObjectId,
                      position: item.tempPosition,
                    },
                    { $set: { position: item.oldPosition } },
                  ).exec();
                  if (res.matchedCount !== 1) {
                    throw buildCardPositionConflictError(
                      'Compensating rollback could not restore target card to original position',
                    );
                  }
                }
              } catch (rollbackError) {
                this.logger.error(
                  {
                    err: rollbackError,
                    originalError: error,
                    cardId,
                    sourceListId,
                    targetListId: input.targetListId,
                  },
                  'Compensating rollback failed during standalone cross-list card move',
                );
                throw AppError.internal('Failed to complete card move cleanly', rollbackError);
              }

              throw mapCardDuplicateKeyError(error) ?? error;
            }
          },
        });

        return {
          card: result,
          consistencyMode: mode,
        };
      } catch (error) {
        if (isCardPositionConflict(error) && attempt < MAX_POSITION_ATTEMPTS - 1) {
          await delayMs(TEMP_RETRY_DELAY_MS * (attempt + 1));
          continue;
        }
        throw error;
      }
    }

    throw buildCardPositionConflictError(
      'List cards changed concurrently; please refresh and retry',
    );
  }

  async deleteCardCascade(cardId: string): Promise<DeleteCardCascadeResult | null> {
    if (!mongoose.isValidObjectId(cardId)) {
      return null;
    }

    const cardObjectId = new mongoose.Types.ObjectId(cardId);

    for (let attempt = 0; attempt < MAX_POSITION_ATTEMPTS; attempt += 1) {
      let shouldRetryForInFlight = false;

      const { result, mode } = await runWithOptionalTransaction({
        client: this.transactionClient,
        logger: this.logger,
        operationName: 'card:deleteCardCascade',
        runTransactional: async (session) => {
          const deleted = await CardModel.findOneAndDelete(
            { _id: cardObjectId, position: { $lt: TEMP_POSITION_OFFSET } },
            { session },
          )
            .lean<CardLeanDocument>()
            .exec();

          if (!deleted) {
            const existingDoc = await CardModel.findById(cardObjectId)
              .select('position')
              .session(session)
              .lean<{ position: number }>()
              .exec();
            // Retry whenever the card still exists (either still in TEMP_POSITION_OFFSET or just finished moving).
            if (existingDoc) {
              shouldRetryForInFlight = true;
            }
            return null;
          }

          const listObjectId = new mongoose.Types.ObjectId(String(deleted.listId));
          const subsequent = await CardModel.find({
            listId: listObjectId,
            position: { $gt: deleted.position },
          })
            .sort({ position: 1, _id: 1 })
            .session(session)
            .lean<CardLeanDocument[]>()
            .exec();

          if (hasInFlightTempPositions(subsequent)) {
            throw buildCardPositionConflictError('Concurrent card move during delete');
          }

          for (const doc of subsequent) {
            const res = await CardModel.updateOne(
              { _id: doc._id, listId: listObjectId, position: doc.position },
              { $set: { position: doc.position - 1 } },
              { session },
            ).exec();

            if (res.matchedCount !== 1) {
              throw buildCardPositionConflictError('Concurrent card modification during delete');
            }
          }

          return {
            card: toPublicCard(deleted),
            shiftedCount: subsequent.length,
          };
        },
        runCompensating: async () => {
          const deleted = await CardModel.findOneAndDelete({
            _id: cardObjectId,
            position: { $lt: TEMP_POSITION_OFFSET },
          })
            .lean<CardLeanDocument>()
            .exec();

          if (!deleted) {
            const existingDoc = await CardModel.findById(cardObjectId)
              .select('position')
              .lean<{ position: number }>()
              .exec();
            // Retry whenever the card still exists (either still in TEMP_POSITION_OFFSET or just finished moving).
            if (existingDoc) {
              shouldRetryForInFlight = true;
            }
            return null;
          }

          const listObjectId = new mongoose.Types.ObjectId(String(deleted.listId));
          const shiftedToTemp: PositionTransition[] = [];
          const movedToFinal: PositionTransition[] = [];

          try {
            if (deleted.position >= TEMP_POSITION_OFFSET) {
              throw buildCardPositionConflictError('Concurrent card move during delete');
            }

            const subsequent = await CardModel.find({
              listId: listObjectId,
              position: { $gt: deleted.position },
            })
              .sort({ position: 1, _id: 1 })
              .lean<CardLeanDocument[]>()
              .exec();

            if (hasInFlightTempPositions(subsequent)) {
              throw buildCardPositionConflictError('Concurrent card move during delete');
            }

            const maxSubsequentPos =
              subsequent.length > 0
                ? subsequent[subsequent.length - 1]!.position
                : deleted.position;
            const tempBase = Math.max(
              maxSubsequentPos + subsequent.length + 1000,
              TEMP_POSITION_OFFSET,
            );
            const transitions: PositionTransition[] = subsequent.map((doc, idx) => ({
              id: String(doc._id),
              oldPosition: doc.position,
              tempPosition: tempBase + idx,
              finalPosition: doc.position - 1,
            }));

            for (const item of transitions) {
              const step1 = await CardModel.findOneAndUpdate(
                {
                  _id: new mongoose.Types.ObjectId(item.id),
                  listId: listObjectId,
                  position: item.oldPosition,
                },
                { $set: { position: item.tempPosition } },
                { new: false },
              )
                .lean<CardLeanDocument>()
                .exec();

              if (!step1) {
                throw buildCardPositionConflictError('Concurrent card modification during delete');
              }
              shiftedToTemp.push(item);
            }

            for (const item of transitions) {
              const step2 = await CardModel.findOneAndUpdate(
                {
                  _id: new mongoose.Types.ObjectId(item.id),
                  listId: listObjectId,
                  position: item.tempPosition,
                },
                { $set: { position: item.finalPosition } },
                { new: false },
              )
                .lean<CardLeanDocument>()
                .exec();

              if (!step2) {
                throw buildCardPositionConflictError('Concurrent card modification during delete');
              }
              movedToFinal.push(item);
            }

            return {
              card: toPublicCard(deleted),
              shiftedCount: transitions.length,
            };
          } catch (error) {
            try {
              for (const item of movedToFinal) {
                const res = await CardModel.updateOne(
                  {
                    _id: new mongoose.Types.ObjectId(item.id),
                    listId: listObjectId,
                    position: item.finalPosition,
                  },
                  { $set: { position: item.tempPosition } },
                ).exec();
                if (res.matchedCount !== 1) {
                  throw buildCardPositionConflictError(
                    'Compensating rollback could not revert compacted card position',
                  );
                }
              }

              for (const item of shiftedToTemp) {
                const res = await CardModel.updateOne(
                  {
                    _id: new mongoose.Types.ObjectId(item.id),
                    listId: listObjectId,
                    position: item.tempPosition,
                  },
                  { $set: { position: item.oldPosition } },
                ).exec();
                if (res.matchedCount !== 1) {
                  throw buildCardPositionConflictError(
                    'Compensating rollback could not restore compacted card position',
                  );
                }
              }

              await CardModel.create({
                _id: new mongoose.Types.ObjectId(String(deleted._id)),
                listId: new mongoose.Types.ObjectId(String(deleted.listId)),
                boardId: new mongoose.Types.ObjectId(String(deleted.boardId)),
                organizationId: new mongoose.Types.ObjectId(String(deleted.organizationId)),
                title: deleted.title,
                ...(deleted.description ? { description: deleted.description } : {}),
                position: deleted.position,
                assigneeIds: (deleted.assigneeIds ?? []).map(
                  (id) => new mongoose.Types.ObjectId(String(id)),
                ),
                labelIds: (deleted.labelIds ?? []).map(
                  (id) => new mongoose.Types.ObjectId(String(id)),
                ),
                dueDate: deleted.dueDate ?? null,
                isArchived: deleted.isArchived,
                createdById: new mongoose.Types.ObjectId(String(deleted.createdById)),
                createdAt: deleted.createdAt,
                updatedAt: deleted.updatedAt,
              });
            } catch (rollbackError) {
              this.logger.error(
                {
                  err: rollbackError,
                  originalError: error,
                  cardId,
                  listId: String(deleted.listId),
                },
                'Compensating rollback failed after standalone card deletion failure',
              );
              throw AppError.internal('Failed to complete card deletion cleanly', rollbackError);
            }

            throw mapCardDuplicateKeyError(error) ?? error;
          }
        },
      });

      if (shouldRetryForInFlight) {
        if (attempt < MAX_POSITION_ATTEMPTS - 1) {
          await delayMs(TEMP_RETRY_DELAY_MS * (attempt + 1));
          continue;
        }
        throw buildCardPositionConflictError('Cards are currently being modified; please retry');
      }

      if (!result) {
        return null;
      }

      return {
        ...result,
        consistencyMode: mode,
      };
    }

    throw buildCardPositionConflictError('Cards are currently being modified; please retry');
  }

  async deleteByListId(listId: string): Promise<number> {
    if (!mongoose.isValidObjectId(listId)) {
      return 0;
    }

    const result = await CardModel.deleteMany({
      listId: new mongoose.Types.ObjectId(listId),
    }).exec();
    return result.deletedCount ?? 0;
  }

  async deleteByBoardId(boardId: string): Promise<number> {
    if (!mongoose.isValidObjectId(boardId)) {
      return 0;
    }

    const result = await CardModel.deleteMany({
      boardId: new mongoose.Types.ObjectId(boardId),
    }).exec();
    return result.deletedCount ?? 0;
  }

  async deleteByOrganizationId(organizationId: string): Promise<number> {
    if (!mongoose.isValidObjectId(organizationId)) {
      return 0;
    }

    const result = await CardModel.deleteMany({
      organizationId: new mongoose.Types.ObjectId(organizationId),
    }).exec();
    return result.deletedCount ?? 0;
  }

  async removeAssigneeByOrganization(organizationId: string, userId: string): Promise<number> {
    if (!mongoose.isValidObjectId(organizationId) || !mongoose.isValidObjectId(userId)) {
      return 0;
    }

    const userObjectId = new mongoose.Types.ObjectId(userId);
    const result = await CardModel.updateMany(
      {
        organizationId: new mongoose.Types.ObjectId(organizationId),
        assigneeIds: userObjectId,
      },
      {
        $pull: { assigneeIds: userObjectId },
      },
    ).exec();
    return result.modifiedCount ?? 0;
  }

  async removeAssigneeByBoard(boardId: string, userId: string): Promise<number> {
    if (!mongoose.isValidObjectId(boardId) || !mongoose.isValidObjectId(userId)) {
      return 0;
    }

    const userObjectId = new mongoose.Types.ObjectId(userId);
    const result = await CardModel.updateMany(
      {
        boardId: new mongoose.Types.ObjectId(boardId),
        assigneeIds: userObjectId,
      },
      {
        $pull: { assigneeIds: userObjectId },
      },
    ).exec();
    return result.modifiedCount ?? 0;
  }

  async addLabelToCard(cardId: string, labelId: string): Promise<Card | null> {
    if (!mongoose.isValidObjectId(cardId) || !mongoose.isValidObjectId(labelId)) {
      return null;
    }

    const updated = await CardModel.findByIdAndUpdate(
      cardId,
      { $addToSet: { labelIds: new mongoose.Types.ObjectId(labelId) } },
      { new: true },
    )
      .lean<CardLeanDocument>()
      .exec();

    return updated ? toPublicCard(updated) : null;
  }

  async removeLabelFromCard(cardId: string, labelId: string): Promise<Card | null> {
    if (!mongoose.isValidObjectId(cardId) || !mongoose.isValidObjectId(labelId)) {
      return null;
    }

    const updated = await CardModel.findByIdAndUpdate(
      cardId,
      { $pull: { labelIds: new mongoose.Types.ObjectId(labelId) } },
      { new: true },
    )
      .lean<CardLeanDocument>()
      .exec();

    return updated ? toPublicCard(updated) : null;
  }

  async removeLabelFromCards(boardId: string, labelId: string): Promise<number> {
    if (!mongoose.isValidObjectId(boardId) || !mongoose.isValidObjectId(labelId)) {
      return 0;
    }

    const labelObjectId = new mongoose.Types.ObjectId(labelId);
    const result = await CardModel.updateMany(
      {
        boardId: new mongoose.Types.ObjectId(boardId),
        labelIds: labelObjectId,
      },
      { $pull: { labelIds: labelObjectId } },
    ).exec();

    return result.modifiedCount ?? 0;
  }

  private async loadLabels(labelIds: readonly string[]): Promise<Label[]> {
    if (labelIds.length === 0) {
      return [];
    }

    const validIds = labelIds.filter((id) => mongoose.isValidObjectId(id));
    if (validIds.length === 0) {
      return [];
    }

    const labels = await LabelModel.find({
      _id: { $in: validIds.map((id) => new mongoose.Types.ObjectId(id)) },
    })
      .lean<LabelLeanDocument[]>()
      .exec();

    const byId = new Map<string, Label>();
    for (const label of labels) {
      const publicLabel = toPublicLabel(label);
      byId.set(publicLabel.id, publicLabel);
    }

    return labelIds
      .map((id) => byId.get(id))
      .filter((label): label is Label => label !== undefined);
  }

  private async loadAssignees(assigneeIds: readonly string[]): Promise<UserSummary[]> {
    if (assigneeIds.length === 0) {
      return [];
    }

    const validIds = assigneeIds.filter((id) => mongoose.isValidObjectId(id));
    if (validIds.length === 0) {
      return [];
    }

    const users = await UserModel.find({
      _id: { $in: validIds.map((id) => new mongoose.Types.ObjectId(id)) },
    })
      .select('_id username email name')
      .lean<Array<Pick<UserLeanDocument, '_id' | 'username' | 'email' | 'name'>>>()
      .exec();

    const byId = new Map<string, UserSummary>();
    for (const user of users) {
      const id = String(user._id);
      byId.set(id, {
        id,
        username: user.username,
        email: user.email,
        name: user.name,
      });
    }

    return assigneeIds
      .map((id) => byId.get(id))
      .filter((summary): summary is UserSummary => summary !== undefined);
  }

  private buildListTransitions(
    existingDocs: readonly CardLeanDocument[],
    targetSequence: readonly string[],
  ): PositionTransition[] {
    const existingById = new Map<string, CardLeanDocument>();
    let maxPosition = 0;
    for (const doc of existingDocs) {
      existingById.set(String(doc._id), doc);
      if (doc.position > maxPosition) {
        maxPosition = doc.position;
      }
    }

    const tempBase = Math.max(maxPosition + existingDocs.length + 1000, TEMP_POSITION_OFFSET);
    const transitions: PositionTransition[] = [];

    targetSequence.forEach((id, index) => {
      const doc = existingById.get(id);
      if (doc && doc.position !== index) {
        transitions.push({
          id,
          oldPosition: doc.position,
          tempPosition: tempBase + index,
          finalPosition: index,
        });
      }
    });

    return transitions;
  }

  private async applyListTransitionsTransactional(
    listObjectId: mongoose.Types.ObjectId,
    transitions: readonly PositionTransition[],
    session: ClientSession,
  ): Promise<void> {
    if (transitions.length === 0) {
      return;
    }

    try {
      for (const item of transitions) {
        const step1 = await CardModel.updateOne(
          {
            _id: new mongoose.Types.ObjectId(item.id),
            listId: listObjectId,
            position: item.oldPosition,
          },
          { $set: { position: item.tempPosition } },
          { session },
        ).exec();

        if (step1.matchedCount !== 1) {
          throw buildCardPositionConflictError();
        }
      }

      for (const item of transitions) {
        const step2 = await CardModel.updateOne(
          {
            _id: new mongoose.Types.ObjectId(item.id),
            listId: listObjectId,
            position: item.tempPosition,
          },
          { $set: { position: item.finalPosition } },
          { session },
        ).exec();

        if (step2.matchedCount !== 1) {
          throw buildCardPositionConflictError();
        }
      }
    } catch (error) {
      throw mapCardDuplicateKeyError(error) ?? error;
    }
  }

  private async applyListTransitionsCompensating(
    listObjectId: mongoose.Types.ObjectId,
    transitions: readonly PositionTransition[],
    operationName: string,
  ): Promise<PositionTransition[]> {
    if (transitions.length === 0) {
      return [];
    }

    const shiftedToTemp: PositionTransition[] = [];
    const movedToFinal: PositionTransition[] = [];

    try {
      for (const item of transitions) {
        const step1 = await CardModel.findOneAndUpdate(
          {
            _id: new mongoose.Types.ObjectId(item.id),
            listId: listObjectId,
            position: item.oldPosition,
          },
          { $set: { position: item.tempPosition } },
          { new: false },
        )
          .lean<CardLeanDocument>()
          .exec();

        if (!step1) {
          throw buildCardPositionConflictError();
        }
        shiftedToTemp.push(item);
      }

      for (const item of transitions) {
        const step2 = await CardModel.findOneAndUpdate(
          {
            _id: new mongoose.Types.ObjectId(item.id),
            listId: listObjectId,
            position: item.tempPosition,
          },
          { $set: { position: item.finalPosition } },
          { new: false },
        )
          .lean<CardLeanDocument>()
          .exec();

        if (!step2) {
          throw buildCardPositionConflictError();
        }
        movedToFinal.push(item);
      }

      return transitions.slice();
    } catch (error) {
      await this.rollbackListTransitionsCompensating(
        listObjectId,
        shiftedToTemp,
        movedToFinal,
        error,
        operationName,
      );
      throw mapCardDuplicateKeyError(error) ?? error;
    }
  }

  private async rollbackListTransitionsCompensating(
    listObjectId: mongoose.Types.ObjectId,
    shiftedToTemp: readonly PositionTransition[],
    movedToFinal: readonly PositionTransition[],
    originalError: unknown,
    operationName: string,
  ): Promise<void> {
    if (shiftedToTemp.length === 0 && movedToFinal.length === 0) {
      return;
    }

    try {
      for (const item of movedToFinal) {
        const res = await CardModel.updateOne(
          {
            _id: new mongoose.Types.ObjectId(item.id),
            listId: listObjectId,
            position: item.finalPosition,
          },
          { $set: { position: item.tempPosition } },
        ).exec();
        if (res.matchedCount !== 1) {
          throw buildCardPositionConflictError(
            'Compensating rollback could not revert card from final position',
          );
        }
      }

      for (const item of shiftedToTemp) {
        const res = await CardModel.updateOne(
          {
            _id: new mongoose.Types.ObjectId(item.id),
            listId: listObjectId,
            position: item.tempPosition,
          },
          { $set: { position: item.oldPosition } },
        ).exec();
        if (res.matchedCount !== 1) {
          throw buildCardPositionConflictError(
            'Compensating rollback could not restore card to original position',
          );
        }
      }
    } catch (rollbackError) {
      this.logger.error(
        {
          err: rollbackError,
          originalError,
          listId: String(listObjectId),
          operationName,
        },
        'Compensating rollback failed during standalone card position update',
      );
      throw AppError.internal('Failed to complete card move cleanly', rollbackError);
    }
  }
}
