export {
  isMongoDuplicateKeyError,
  mapUserDuplicateKeyError,
  normalizeEmail,
  normalizeUsername,
  toPublicUser,
  toUserSummary,
  UserModel,
  userSchema,
  type UserDocument,
  type UserLeanDocument,
  type UserSchemaFields,
  type UserWithPasswordHash,
} from './user.model.js';

export {
  MongooseUserRepository,
  type CreateUserRecordInput,
  type UserRepository,
} from './user.repository.js';
