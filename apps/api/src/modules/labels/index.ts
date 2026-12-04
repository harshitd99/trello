export {
  LabelModel,
  labelSchema,
  mapLabelDuplicateKeyError,
  toPublicLabel,
  type LabelDocument,
  type LabelLeanDocument,
  type LabelSchemaFields,
} from './label.model.js';
export {
  MongooseLabelRepository,
  type CreateLabelRecordInput,
  type DeleteLabelCascadeResult,
  type LabelRepository,
  type MongooseLabelRepositoryOptions,
  type UpdateLabelRecordInput,
} from './label.repository.js';
export {
  LabelService,
  type DeleteLabelResult,
  type LabelServiceDependencies,
} from './label.service.js';
export { LabelController } from './label.controller.js';
export {
  createLabelModule,
  type CreateLabelRouterOptions,
  type LabelModuleOptions,
  type LabelRouterBundle,
} from './label.routes.js';
