import type { Logger } from 'pino';
import type { ActivityDto, PaginatedResult } from '@trello/types';
import type { ListActivityQuery } from '@trello/validation';
import {
  assertAuthorizedContext,
  PERMISSIONS,
  type AuthorizationActor,
  type AuthorizationService,
  type AuthorizedContext,
} from '../../authorization/index.js';
import { createSilentLogger } from '../../config/logger.js';
import type { BoardMembershipRepository } from '../boards/board-membership.repository.js';
import type { ActivityRepository, CreateActivityRecordInput } from './activity.repository.js';

export interface ActivityServiceDependencies {
  activityRepository: ActivityRepository;
  authorizationService: AuthorizationService;
  boardMembershipRepository?: BoardMembershipRepository;
  logger?: Logger;
}

export class ActivityService {
  private readonly activityRepository: ActivityRepository;
  private readonly authorizationService: AuthorizationService;
  private readonly boardMembershipRepository?: BoardMembershipRepository;
  private readonly logger: Logger;

  constructor(deps: ActivityServiceDependencies) {
    this.activityRepository = deps.activityRepository;
    this.authorizationService = deps.authorizationService;
    this.boardMembershipRepository = deps.boardMembershipRepository;
    this.logger = deps.logger ?? createSilentLogger();
  }

  async recordActivity(input: CreateActivityRecordInput): Promise<ActivityDto | null> {
    try {
      return await this.activityRepository.createActivity(input);
    } catch (error) {
      this.logger.warn(
        {
          err: error,
          type: input.type,
          entityId: input.entityId,
          organizationId: input.organizationId,
          boardId: input.boardId,
        },
        'Failed to record audit activity entry',
      );
      return null;
    }
  }

  async listOrganizationActivity(
    actor: AuthorizationActor | null | undefined,
    organizationId: string,
    query: Partial<ListActivityQuery> = {},
    authContext?: AuthorizedContext,
  ): Promise<PaginatedResult<ActivityDto>> {
    const context =
      authContext !== undefined
        ? assertAuthorizedContext(authContext, {
            actor,
            permission: PERMISSIONS.ORGANIZATION_READ,
            organizationId,
          })
        : await this.authorizationService.authorizeOrganization(actor, {
            organizationId,
            permission: PERMISSIONS.ORGANIZATION_READ,
          });

    const allowedBoardIds = this.boardMembershipRepository?.listBoardIdsByOrganizationAndUser
      ? await this.boardMembershipRepository.listBoardIdsByOrganizationAndUser(
          organizationId,
          context.actor.id,
        )
      : undefined;

    return this.activityRepository.listByOrganization(
      organizationId,
      query,
      allowedBoardIds !== undefined ? { allowedBoardIds } : undefined,
    );
  }

  async listBoardActivity(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    query: Partial<ListActivityQuery> = {},
    authContext?: AuthorizedContext,
  ): Promise<PaginatedResult<ActivityDto>> {
    if (authContext !== undefined) {
      assertAuthorizedContext(authContext, {
        actor,
        permission: PERMISSIONS.BOARD_READ,
        boardId,
      });
    } else {
      await this.authorizationService.authorizeBoard(actor, {
        boardId,
        permission: PERMISSIONS.BOARD_READ,
      });
    }

    return this.activityRepository.listByBoard(boardId, query);
  }

  async listCardActivity(
    actor: AuthorizationActor | null | undefined,
    cardId: string,
    query: Partial<ListActivityQuery> = {},
    authContext?: AuthorizedContext,
  ): Promise<PaginatedResult<ActivityDto>> {
    if (authContext !== undefined) {
      assertAuthorizedContext(authContext, {
        actor,
        permission: PERMISSIONS.CARD_READ,
        cardId,
      });
    } else {
      await this.authorizationService.authorizeCard(actor, {
        cardId,
        permission: PERMISSIONS.CARD_READ,
      });
    }

    return this.activityRepository.listByCard(cardId, query);
  }
}
