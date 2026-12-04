export {
  CommentModel,
  commentSchema,
  toPublicComment,
  toCommentDto,
  type CommentDocument,
  type CommentLeanDocument,
  type CommentSchemaFields,
} from './comment.model.js';
export {
  MongooseCommentRepository,
  type CommentRepository,
  type CreateCommentRecordInput,
  type DeleteCommentRecordResult,
  type MongooseCommentRepositoryOptions,
} from './comment.repository.js';
export {
  CommentService,
  type CommentServiceDependencies,
  type DeleteCommentResult,
} from './comment.service.js';
export { CommentController } from './comment.controller.js';
export {
  createCommentModule,
  type CommentModuleOptions,
  type CommentRouterBundle,
  type CreateCommentRouterOptions,
} from './comment.routes.js';
