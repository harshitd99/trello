import mongoose, { type ClientSession } from 'mongoose';
import type { Logger } from 'pino';
import type { List } from '@trello/types';
import type { ListLookupRepository } from '../../authorization/types.js';
import { createSilentLogger } from '../../config/logger.js';
import {
  runWithOptionalTransaction,
  type TransactionExecutionMode,
  type TransactionSessionClient,
} from '../../database/index.js';
import { AppError } from '../../utils/errors.js';
import {
  ListModel,
  mapListDuplicateKeyError,
  toPublicList,
  type ListLeanDocument,
} from './list.model.js';

const MAX_AUTO_POSITION_ATTEMPTS = 6;

export interface CreateListRecordInput {
  boardId: string;
  organizationId: string;
  name: string;
  position?: number;
}

export interface CreateListRecordResult {
  list: List;
  consistencyMode: TransactionExecutionMode;
}

export interface UpdateListRecordInput {
  name?: string;
  position?: number;
  isArchived?: boolean;
}

export interface UpdateListRecordResult {
  list: List;
  consistencyMode: TransactionExecutionMode;
}

export interface ReorderListsResult {
  lists: List[];
  consistencyMode: TransactionExecutionMode;
}

export interface DeleteListCascadeResult {
  list: List;
  shiftedCount: number;
  consistencyMode: TransactionExecutionMode;
}

export interface ListRepository extends ListLookupRepository {
  findById(listId: string): Promise<List | null>;
  listByBoard(boardId: string, options?: { includeArchived?: boolean }): Promise<List[]>;
  createList(input: CreateListRecordInput): Promise<CreateListRecordResult>;
  updateList(listId: string, input: UpdateListRecordInput): Promise<UpdateListRecordResult | null>;
  reorderLists(boardId: string, orderedListIds: readonly string[]): Promise<ReorderListsResult>;
  deleteListCascade(listId: string): Promise<DeleteListCascadeResult | null>;
  deleteByBoardId?(boardId: string): Promise<number>;
  deleteByOrganizationId?(organizationId: string): Promise<number>;
}

export interface MongooseListRepositoryOptions {
  logger?: Logger;
  transactionClient?: TransactionSessionClient;
}

interface PositionTransition {
  id: string;
  oldPosition: number;
  tempPosition: number;
  finalPosition: number;
}

function isDuplicatePositionConflict(error: unknown): boolean {
  if (error instanceof AppError && error.code === 'CONFLICT') {
    return Boolean(error.details?.some((d) => d.code === 'DUPLICATE_LIST_POSITION'));
  }
  return Boolean(mapListDuplicateKeyError(error));
}

function buildReorderConflictError(
  message = 'Board lists changed concurrently; please refresh and retry',
): AppError {
  return AppError.conflict(message, [
    {
      field: 'listIds',
      message,
      code: 'LIST_REORDER_CONFLICT',
    },
  ]);
}

/**
 * Mongoose-backed persistence adapter for board lists.
 * Enforces contiguous unique list positions via `{ boardId: 1, position: 1 }`
 * using MongoDB transactions when available and explicit two-phase compensating
 * rollbacks on standalone MongoDB servers.
 */
export class MongooseListRepository implements ListRepository {
  private readonly logger: Logger;
  private readonly transactionClient?: TransactionSessionClient;

  constructor(options: MongooseListRepositoryOptions = {}) {
    this.logger = options.logger ?? createSilentLogger();
    this.transactionClient = options.transactionClient;
  }

  async findById(listId: string): Promise<List | null> {
    if (!mongoose.isValidObjectId(listId)) {
      return null;
    }

    const doc = await ListModel.findById(listId).lean<ListLeanDocument>().exec();
    return doc ? toPublicList(doc) : null;
  }

  async listByBoard(boardId: string, options: { includeArchived?: boolean } = {}): Promise<List[]> {
    if (!mongoose.isValidObjectId(boardId)) {
      return [];
    }

    const filter: Record<string, unknown> = {
      boardId: new mongoose.Types.ObjectId(boardId),
    };
    if (!options.includeArchived) {
      filter.isArchived = false;
    }

    const docs = await ListModel.find(filter)
      .sort({ position: 1, _id: 1 })
      .lean<ListLeanDocument[]>()
      .exec();

    return docs.map(toPublicList);
  }

  async createList(input: CreateListRecordInput): Promise<CreateListRecordResult> {
    if (
      !mongoose.isValidObjectId(input.boardId) ||
      !mongoose.isValidObjectId(input.organizationId)
    ) {
      throw AppError.badRequest('Invalid board or organization identifier');
    }

    const boardObjectId = new mongoose.Types.ObjectId(input.boardId);
    const orgObjectId = new mongoose.Types.ObjectId(input.organizationId);
    const trimmedName = input.name.trim();

    if (input.position === undefined) {
      for (let attempt = 0; attempt < MAX_AUTO_POSITION_ATTEMPTS; attempt += 1) {
        const highest = await ListModel.findOne({ boardId: boardObjectId })
          .sort({ position: -1 })
          .select('position')
          .lean<{ position: number }>()
          .exec();

        const nextPosition = highest ? highest.position + 1 : 0;

        try {
          const created = await ListModel.create({
            boardId: boardObjectId,
            organizationId: orgObjectId,
            name: trimmedName,
            position: nextPosition,
            isArchived: false,
          });

          return {
            list: toPublicList(created),
            consistencyMode: 'compensating_fallback',
          };
        } catch (error) {
          const conflict = mapListDuplicateKeyError(error);
          if (conflict && attempt < MAX_AUTO_POSITION_ATTEMPTS - 1) {
            continue;
          }
          if (conflict) {
            throw conflict;
          }
          throw error;
        }
      }

      throw AppError.conflict('Unable to allocate a unique list position; please retry');
    }

    const requestedPosition = Math.max(0, Math.floor(input.position));

    for (let attempt = 0; attempt < MAX_AUTO_POSITION_ATTEMPTS; attempt += 1) {
      const existing = await ListModel.find({ boardId: boardObjectId })
        .sort({ position: 1, _id: 1 })
        .lean<ListLeanDocument[]>()
        .exec();

      const insertPosition = Math.min(requestedPosition, existing.length);
      const toShiftDesc = existing
        .filter((doc) => doc.position >= insertPosition)
        .sort((a, b) => b.position - a.position);

      try {
        const { result, mode } = await runWithOptionalTransaction({
          client: this.transactionClient,
          logger: this.logger,
          operationName: 'list:createWithExplicitPosition',
          runTransactional: async (session) => {
            try {
              for (const doc of toShiftDesc) {
                const res = await ListModel.updateOne(
                  { _id: doc._id, boardId: boardObjectId, position: doc.position },
                  { $set: { position: doc.position + 1 } },
                  { session },
                ).exec();

                if (res.matchedCount !== 1) {
                  throw buildReorderConflictError();
                }
              }

              const [created] = await ListModel.create(
                [
                  {
                    boardId: boardObjectId,
                    organizationId: orgObjectId,
                    name: trimmedName,
                    position: insertPosition,
                    isArchived: false,
                  },
                ],
                { session },
              );

              return toPublicList(created!);
            } catch (error) {
              throw mapListDuplicateKeyError(error) ?? error;
            }
          },
          runCompensating: async () => {
            const shifted: Array<{ id: mongoose.Types.ObjectId; oldPosition: number }> = [];

            try {
              for (const doc of toShiftDesc) {
                const updated = await ListModel.findOneAndUpdate(
                  { _id: doc._id, boardId: boardObjectId, position: doc.position },
                  { $set: { position: doc.position + 1 } },
                  { new: false },
                )
                  .lean<ListLeanDocument>()
                  .exec();

                if (!updated) {
                  throw buildReorderConflictError();
                }

                shifted.push({
                  id: new mongoose.Types.ObjectId(String(doc._id)),
                  oldPosition: doc.position,
                });
              }

              const created = await ListModel.create({
                boardId: boardObjectId,
                organizationId: orgObjectId,
                name: trimmedName,
                position: insertPosition,
                isArchived: false,
              });

              return toPublicList(created);
            } catch (error) {
              if (shifted.length > 0) {
                try {
                  // Restore shifted lists in ascending oldPosition order so each vacated slot is free.
                  const restoreAsc = [...shifted].sort((a, b) => a.oldPosition - b.oldPosition);
                  for (const item of restoreAsc) {
                    await ListModel.updateOne(
                      { _id: item.id, boardId: boardObjectId, position: item.oldPosition + 1 },
                      { $set: { position: item.oldPosition } },
                    ).exec();
                  }
                } catch (rollbackError) {
                  this.logger.error(
                    {
                      err: rollbackError,
                      originalError: error,
                      boardId: input.boardId,
                      insertPosition,
                    },
                    'Compensating rollback failed after explicit-position list creation failure',
                  );
                  throw AppError.internal(
                    'Failed to complete list creation cleanly',
                    rollbackError,
                  );
                }
              }

              throw mapListDuplicateKeyError(error) ?? error;
            }
          },
        });

        return {
          list: result,
          consistencyMode: mode,
        };
      } catch (error) {
        const isConflict =
          isDuplicatePositionConflict(error) ||
          (error instanceof AppError &&
            error.details?.some((d) => d.code === 'LIST_REORDER_CONFLICT'));
        if (isConflict && attempt < MAX_AUTO_POSITION_ATTEMPTS - 1) {
          continue;
        }
        throw error;
      }
    }

    throw AppError.conflict('List position conflict detected; please retry');
  }

  async updateList(
    listId: string,
    input: UpdateListRecordInput,
  ): Promise<UpdateListRecordResult | null> {
    if (!mongoose.isValidObjectId(listId)) {
      return null;
    }

    const existing = await ListModel.findById(listId).lean<ListLeanDocument>().exec();
    if (!existing) {
      return null;
    }

    const updateSet: Record<string, unknown> = {};
    if (input.name !== undefined) {
      updateSet.name = input.name.trim();
    }
    if (input.isArchived !== undefined) {
      updateSet.isArchived = input.isArchived;
    }

    if (input.position === undefined) {
      const updated = await ListModel.findByIdAndUpdate(
        listId,
        { $set: updateSet },
        { new: true, runValidators: true },
      )
        .lean<ListLeanDocument>()
        .exec();

      return updated
        ? {
            list: toPublicList(updated),
            consistencyMode: 'compensating_fallback',
          }
        : null;
    }

    const boardId = String(existing.boardId);
    const boardObjectId = new mongoose.Types.ObjectId(boardId);
    const allBoardLists = await ListModel.find({ boardId: boardObjectId })
      .sort({ position: 1, _id: 1 })
      .lean<ListLeanDocument[]>()
      .exec();

    const orderedIds = allBoardLists.map((doc) => String(doc._id)).filter((id) => id !== listId);
    const targetIndex = Math.min(Math.max(0, Math.floor(input.position)), orderedIds.length);
    orderedIds.splice(targetIndex, 0, listId);

    const transitions = this.buildTransitions(allBoardLists, orderedIds);

    const { result, mode } = await runWithOptionalTransaction({
      client: this.transactionClient,
      logger: this.logger,
      operationName: 'list:updateWithReorder',
      runTransactional: async (session) => {
        await this.applyTransitionsTransactional(boardObjectId, transitions, session);
        const updated = await ListModel.findOneAndUpdate(
          { _id: new mongoose.Types.ObjectId(listId), boardId: boardObjectId },
          ...(Object.keys(updateSet).length > 0 ? [{ $set: updateSet }] : [{ $set: {} }]),
          { new: true, runValidators: true, session },
        )
          .lean<ListLeanDocument>()
          .exec();

        return updated ? toPublicList(updated) : null;
      },
      runCompensating: async () => {
        const applied = await this.applyTransitionsCompensating(
          boardObjectId,
          transitions,
          'list:updateWithReorder',
        );

        try {
          const updated = await ListModel.findOneAndUpdate(
            { _id: new mongoose.Types.ObjectId(listId), boardId: boardObjectId },
            ...(Object.keys(updateSet).length > 0 ? [{ $set: updateSet }] : [{ $set: {} }]),
            { new: true, runValidators: true },
          )
            .lean<ListLeanDocument>()
            .exec();

          if (!updated) {
            throw AppError.notFound('List not found');
          }

          return toPublicList(updated);
        } catch (error) {
          if (applied.length > 0) {
            await this.rollbackTransitionsCompensating(
              boardObjectId,
              applied,
              applied,
              error,
              'list:updateWithReorder',
            );
          }
          throw error;
        }
      },
    });

    if (!result) {
      return null;
    }

    return {
      list: result,
      consistencyMode: mode,
    };
  }

  async reorderLists(
    boardId: string,
    orderedListIds: readonly string[],
  ): Promise<ReorderListsResult> {
    if (!mongoose.isValidObjectId(boardId)) {
      throw AppError.badRequest('Invalid board identifier');
    }

    const boardObjectId = new mongoose.Types.ObjectId(boardId);
    const existingDocs = await ListModel.find({ boardId: boardObjectId })
      .sort({ position: 1, _id: 1 })
      .lean<ListLeanDocument[]>()
      .exec();

    const byId = new Map<string, ListLeanDocument>();
    for (const doc of existingDocs) {
      byId.set(String(doc._id), doc);
    }

    const missingIds = orderedListIds.filter((id) => !byId.has(id));
    if (missingIds.length > 0) {
      const validMissingObjectIds = missingIds
        .filter((id) => mongoose.isValidObjectId(id))
        .map((id) => new mongoose.Types.ObjectId(id));

      if (validMissingObjectIds.length > 0) {
        const foreignCount = await ListModel.countDocuments({
          _id: { $in: validMissingObjectIds },
        }).exec();
        if (foreignCount > 0) {
          throw AppError.forbidden('Forbidden');
        }
      }

      throw AppError.notFound('One or more lists were not found');
    }

    const suppliedSet = new Set(orderedListIds);
    const missingActive = existingDocs.filter(
      (doc) => !doc.isArchived && !suppliedSet.has(String(doc._id)),
    );
    if (missingActive.length > 0) {
      throw buildReorderConflictError('Reorder payload must include all active lists on the board');
    }

    const trailingArchivedIds = existingDocs
      .filter((doc) => !suppliedSet.has(String(doc._id)))
      .map((doc) => String(doc._id));

    const targetSequence = [...orderedListIds, ...trailingArchivedIds];
    const transitions = this.buildTransitions(existingDocs, targetSequence);

    if (transitions.length === 0) {
      return {
        lists: existingDocs.filter((doc) => !doc.isArchived).map(toPublicList),
        consistencyMode: 'compensating_fallback',
      };
    }

    const { result, mode } = await runWithOptionalTransaction({
      client: this.transactionClient,
      logger: this.logger,
      operationName: 'list:reorderLists',
      runTransactional: async (session) => {
        await this.applyTransitionsTransactional(boardObjectId, transitions, session);
        const refreshed = await ListModel.find({ boardId: boardObjectId, isArchived: false })
          .sort({ position: 1, _id: 1 })
          .session(session)
          .lean<ListLeanDocument[]>()
          .exec();
        return refreshed.map(toPublicList);
      },
      runCompensating: async () => {
        await this.applyTransitionsCompensating(boardObjectId, transitions, 'list:reorderLists');
        const refreshed = await ListModel.find({ boardId: boardObjectId, isArchived: false })
          .sort({ position: 1, _id: 1 })
          .lean<ListLeanDocument[]>()
          .exec();
        return refreshed.map(toPublicList);
      },
    });

    return {
      lists: result,
      consistencyMode: mode,
    };
  }

  async deleteListCascade(listId: string): Promise<DeleteListCascadeResult | null> {
    if (!mongoose.isValidObjectId(listId)) {
      return null;
    }

    const listObjectId = new mongoose.Types.ObjectId(listId);

    const { result, mode } = await runWithOptionalTransaction({
      client: this.transactionClient,
      logger: this.logger,
      operationName: 'list:deleteListCascade',
      runTransactional: async (session) => {
        const deleted = await ListModel.findOneAndDelete({ _id: listObjectId }, { session })
          .lean<ListLeanDocument>()
          .exec();

        if (!deleted) {
          return null;
        }

        const boardObjectId = new mongoose.Types.ObjectId(String(deleted.boardId));
        const subsequent = await ListModel.find({
          boardId: boardObjectId,
          position: { $gt: deleted.position },
        })
          .sort({ position: 1, _id: 1 })
          .session(session)
          .lean<ListLeanDocument[]>()
          .exec();

        for (const doc of subsequent) {
          const res = await ListModel.updateOne(
            { _id: doc._id, boardId: boardObjectId, position: doc.position },
            { $set: { position: doc.position - 1 } },
            { session },
          ).exec();

          if (res.matchedCount !== 1) {
            throw buildReorderConflictError('Concurrent list modification during delete');
          }
        }

        return {
          list: toPublicList(deleted),
          shiftedCount: subsequent.length,
        };
      },
      runCompensating: async () => {
        const deleted = await ListModel.findOneAndDelete({ _id: listObjectId })
          .lean<ListLeanDocument>()
          .exec();

        if (!deleted) {
          return null;
        }

        const boardObjectId = new mongoose.Types.ObjectId(String(deleted.boardId));
        const shifted: Array<{ id: mongoose.Types.ObjectId; oldPosition: number }> = [];

        try {
          const subsequent = await ListModel.find({
            boardId: boardObjectId,
            position: { $gt: deleted.position },
          })
            .sort({ position: 1, _id: 1 })
            .lean<ListLeanDocument[]>()
            .exec();

          for (const doc of subsequent) {
            const updated = await ListModel.findOneAndUpdate(
              { _id: doc._id, boardId: boardObjectId, position: doc.position },
              { $set: { position: doc.position - 1 } },
              { new: false },
            )
              .lean<ListLeanDocument>()
              .exec();

            if (!updated) {
              throw buildReorderConflictError('Concurrent list modification during delete');
            }

            shifted.push({
              id: new mongoose.Types.ObjectId(String(doc._id)),
              oldPosition: doc.position,
            });
          }

          return {
            list: toPublicList(deleted),
            shiftedCount: shifted.length,
          };
        } catch (error) {
          try {
            // Shift back in descending oldPosition order so each target slot is free before restoring deleted doc.
            const restoreDesc = [...shifted].sort((a, b) => b.oldPosition - a.oldPosition);
            for (const item of restoreDesc) {
              await ListModel.updateOne(
                { _id: item.id, boardId: boardObjectId, position: item.oldPosition - 1 },
                { $set: { position: item.oldPosition } },
              ).exec();
            }

            await ListModel.create({
              _id: new mongoose.Types.ObjectId(String(deleted._id)),
              boardId: new mongoose.Types.ObjectId(String(deleted.boardId)),
              organizationId: new mongoose.Types.ObjectId(String(deleted.organizationId)),
              name: deleted.name,
              position: deleted.position,
              isArchived: deleted.isArchived,
              createdAt: deleted.createdAt,
              updatedAt: deleted.updatedAt,
            });
          } catch (rollbackError) {
            this.logger.error(
              {
                err: rollbackError,
                originalError: error,
                listId,
                boardId: String(deleted.boardId),
              },
              'Compensating rollback failed after standalone list deletion failure',
            );
            throw AppError.internal('Failed to complete list deletion cleanly', rollbackError);
          }

          throw error;
        }
      },
    });

    if (!result) {
      return null;
    }

    return {
      ...result,
      consistencyMode: mode,
    };
  }

  async deleteByBoardId(boardId: string): Promise<number> {
    if (!mongoose.isValidObjectId(boardId)) {
      return 0;
    }

    const result = await ListModel.deleteMany({
      boardId: new mongoose.Types.ObjectId(boardId),
    }).exec();
    return result.deletedCount ?? 0;
  }

  async deleteByOrganizationId(organizationId: string): Promise<number> {
    if (!mongoose.isValidObjectId(organizationId)) {
      return 0;
    }

    const result = await ListModel.deleteMany({
      organizationId: new mongoose.Types.ObjectId(organizationId),
    }).exec();
    return result.deletedCount ?? 0;
  }

  private buildTransitions(
    existingDocs: readonly ListLeanDocument[],
    targetSequence: readonly string[],
  ): PositionTransition[] {
    const existingById = new Map<string, ListLeanDocument>();
    let maxPosition = 0;
    for (const doc of existingDocs) {
      existingById.set(String(doc._id), doc);
      if (doc.position > maxPosition) {
        maxPosition = doc.position;
      }
    }

    const tempBase = maxPosition + existingDocs.length + 1000;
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

  private async applyTransitionsTransactional(
    boardObjectId: mongoose.Types.ObjectId,
    transitions: readonly PositionTransition[],
    session: ClientSession,
  ): Promise<void> {
    if (transitions.length === 0) {
      return;
    }

    try {
      for (const item of transitions) {
        const step1 = await ListModel.updateOne(
          {
            _id: new mongoose.Types.ObjectId(item.id),
            boardId: boardObjectId,
            position: item.oldPosition,
          },
          { $set: { position: item.tempPosition } },
          { session },
        ).exec();

        if (step1.matchedCount !== 1) {
          throw buildReorderConflictError();
        }
      }

      for (const item of transitions) {
        const step2 = await ListModel.updateOne(
          {
            _id: new mongoose.Types.ObjectId(item.id),
            boardId: boardObjectId,
            position: item.tempPosition,
          },
          { $set: { position: item.finalPosition } },
          { session },
        ).exec();

        if (step2.matchedCount !== 1) {
          throw buildReorderConflictError();
        }
      }
    } catch (error) {
      throw mapListDuplicateKeyError(error) ?? error;
    }
  }

  private async applyTransitionsCompensating(
    boardObjectId: mongoose.Types.ObjectId,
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
        const step1 = await ListModel.findOneAndUpdate(
          {
            _id: new mongoose.Types.ObjectId(item.id),
            boardId: boardObjectId,
            position: item.oldPosition,
          },
          { $set: { position: item.tempPosition } },
          { new: false },
        )
          .lean<ListLeanDocument>()
          .exec();

        if (!step1) {
          throw buildReorderConflictError();
        }
        shiftedToTemp.push(item);
      }

      for (const item of transitions) {
        const step2 = await ListModel.findOneAndUpdate(
          {
            _id: new mongoose.Types.ObjectId(item.id),
            boardId: boardObjectId,
            position: item.tempPosition,
          },
          { $set: { position: item.finalPosition } },
          { new: false },
        )
          .lean<ListLeanDocument>()
          .exec();

        if (!step2) {
          throw buildReorderConflictError();
        }
        movedToFinal.push(item);
      }

      return transitions.slice();
    } catch (error) {
      await this.rollbackTransitionsCompensating(
        boardObjectId,
        shiftedToTemp,
        movedToFinal,
        error,
        operationName,
      );
      throw mapListDuplicateKeyError(error) ?? error;
    }
  }

  private async rollbackTransitionsCompensating(
    boardObjectId: mongoose.Types.ObjectId,
    shiftedToTemp: readonly PositionTransition[],
    movedToFinal: readonly PositionTransition[],
    originalError: unknown,
    operationName: string,
  ): Promise<void> {
    if (shiftedToTemp.length === 0 && movedToFinal.length === 0) {
      return;
    }

    try {
      // First clear finalPosition slots back to their unique tempPosition slots.
      for (const item of movedToFinal) {
        await ListModel.updateOne(
          {
            _id: new mongoose.Types.ObjectId(item.id),
            boardId: boardObjectId,
            position: item.finalPosition,
          },
          { $set: { position: item.tempPosition } },
        ).exec();
      }

      // Then restore every shifted item from tempPosition back to its original oldPosition.
      for (const item of shiftedToTemp) {
        await ListModel.updateOne(
          {
            _id: new mongoose.Types.ObjectId(item.id),
            boardId: boardObjectId,
            position: item.tempPosition,
          },
          { $set: { position: item.oldPosition } },
        ).exec();
      }
    } catch (rollbackError) {
      this.logger.error(
        {
          err: rollbackError,
          originalError,
          boardId: String(boardObjectId),
          operationName,
        },
        'Compensating rollback failed during standalone list position update',
      );
      throw AppError.internal('Failed to complete list reorder cleanly', rollbackError);
    }
  }
}
