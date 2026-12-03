import mongoose from 'mongoose';
import {
  RefreshTokenModel,
  toRefreshTokenRecord,
  type RefreshTokenLeanDocument,
  type RefreshTokenRecord,
  type RefreshTokenRevocationReason,
} from './refresh-token.model.js';

export interface CreateRefreshTokenInput {
  userId: string;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
  userAgent?: string | null;
  ipAddress?: string | null;
}

export interface RefreshTokenRepository {
  create(input: CreateRefreshTokenInput): Promise<RefreshTokenRecord>;
  findByTokenHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  rotateToken(
    currentTokenHash: string,
    nextToken: CreateRefreshTokenInput,
    now?: Date,
  ): Promise<RefreshTokenRecord | null>;
  revokeByTokenHash(
    tokenHash: string,
    reason: RefreshTokenRevocationReason,
    now?: Date,
  ): Promise<boolean>;
  revokeFamily(familyId: string, reason: RefreshTokenRevocationReason, now?: Date): Promise<number>;
  revokeAllForUser(
    userId: string,
    reason: RefreshTokenRevocationReason,
    now?: Date,
  ): Promise<number>;
}

/**
 * Mongoose-backed persistence adapter for hashed refresh token sessions.
 */
export class MongooseRefreshTokenRepository implements RefreshTokenRepository {
  async create(input: CreateRefreshTokenInput): Promise<RefreshTokenRecord> {
    const created = await RefreshTokenModel.create({
      userId: new mongoose.Types.ObjectId(input.userId),
      tokenHash: input.tokenHash,
      familyId: input.familyId,
      expiresAt: input.expiresAt,
      userAgent: input.userAgent ?? null,
      ipAddress: input.ipAddress ?? null,
    });

    return toRefreshTokenRecord(created);
  }

  async findByTokenHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    const doc = await RefreshTokenModel.findOne({ tokenHash })
      .lean<RefreshTokenLeanDocument>()
      .exec();

    return doc ? toRefreshTokenRecord(doc) : null;
  }

  async rotateToken(
    currentTokenHash: string,
    nextToken: CreateRefreshTokenInput,
    now: Date = new Date(),
  ): Promise<RefreshTokenRecord | null> {
    const revoked = await RefreshTokenModel.findOneAndUpdate(
      {
        tokenHash: currentTokenHash,
        revokedAt: null,
        expiresAt: { $gt: now },
      },
      {
        $set: {
          revokedAt: now,
          revokedReason: 'rotated',
          replacedByTokenHash: nextToken.tokenHash,
        },
      },
      { new: true },
    )
      .lean<RefreshTokenLeanDocument>()
      .exec();

    if (!revoked) {
      return null;
    }

    return this.create(nextToken);
  }

  async revokeByTokenHash(
    tokenHash: string,
    reason: RefreshTokenRevocationReason,
    now: Date = new Date(),
  ): Promise<boolean> {
    const result = await RefreshTokenModel.updateOne(
      {
        tokenHash,
        revokedAt: null,
      },
      {
        $set: {
          revokedAt: now,
          revokedReason: reason,
        },
      },
    ).exec();

    return result.modifiedCount > 0;
  }

  async revokeFamily(
    familyId: string,
    reason: RefreshTokenRevocationReason,
    now: Date = new Date(),
  ): Promise<number> {
    const result = await RefreshTokenModel.updateMany(
      {
        familyId,
        revokedAt: null,
      },
      {
        $set: {
          revokedAt: now,
          revokedReason: reason,
        },
      },
    ).exec();

    return result.modifiedCount;
  }

  async revokeAllForUser(
    userId: string,
    reason: RefreshTokenRevocationReason,
    now: Date = new Date(),
  ): Promise<number> {
    if (!mongoose.isValidObjectId(userId)) {
      return 0;
    }

    const result = await RefreshTokenModel.updateMany(
      {
        userId: new mongoose.Types.ObjectId(userId),
        revokedAt: null,
      },
      {
        $set: {
          revokedAt: now,
          revokedReason: reason,
        },
      },
    ).exec();

    return result.modifiedCount;
  }
}
