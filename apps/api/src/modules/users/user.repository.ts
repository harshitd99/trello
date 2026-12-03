import mongoose from 'mongoose';
import type { GlobalRole, User, UserStatus } from '@trello/types';
import {
  mapUserDuplicateKeyError,
  normalizeEmail,
  normalizeUsername,
  toPublicUser,
  UserModel,
  type UserLeanDocument,
  type UserWithPasswordHash,
} from './user.model.js';

export interface CreateUserRecordInput {
  username: string;
  email: string;
  name: string;
  passwordHash: string;
  status?: UserStatus;
  globalRole?: GlobalRole;
}

export interface UserRepository {
  create(input: CreateUserRecordInput): Promise<User>;
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  findByUsername(username: string): Promise<User | null>;
  findByEmailForAuth(email: string): Promise<UserWithPasswordHash | null>;
}

/**
 * Mongoose-backed persistence adapter for user accounts.
 */
export class MongooseUserRepository implements UserRepository {
  async create(input: CreateUserRecordInput): Promise<User> {
    try {
      const created = await UserModel.create({
        username: normalizeUsername(input.username),
        email: normalizeEmail(input.email),
        name: input.name.trim(),
        passwordHash: input.passwordHash,
        status: input.status ?? 'active',
        globalRole: input.globalRole ?? 'user',
      });

      return toPublicUser(created);
    } catch (error) {
      const conflictError = mapUserDuplicateKeyError(error);
      if (conflictError) {
        throw conflictError;
      }
      throw error;
    }
  }

  async findById(id: string): Promise<User | null> {
    if (!mongoose.isValidObjectId(id)) {
      return null;
    }

    const doc = await UserModel.findById(id).lean<UserLeanDocument>().exec();
    return doc ? toPublicUser(doc) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const normalized = normalizeEmail(email);
    const doc = await UserModel.findOne({ email: normalized }).lean<UserLeanDocument>().exec();
    return doc ? toPublicUser(doc) : null;
  }

  async findByUsername(username: string): Promise<User | null> {
    const normalized = normalizeUsername(username);
    const doc = await UserModel.findOne({ username: normalized }).lean<UserLeanDocument>().exec();
    return doc ? toPublicUser(doc) : null;
  }

  async findByEmailForAuth(email: string): Promise<UserWithPasswordHash | null> {
    const normalized = normalizeEmail(email);
    const doc = await UserModel.findOne({ email: normalized })
      .select('+passwordHash')
      .lean<UserLeanDocument>()
      .exec();

    if (!doc) {
      return null;
    }

    return {
      user: toPublicUser(doc),
      passwordHash: doc.passwordHash,
    };
  }
}
