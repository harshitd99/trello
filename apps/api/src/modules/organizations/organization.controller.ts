import type { NextFunction, Request, Response } from 'express';
import '../../types/express.js';
import type { ApiSuccessResponse, OrganizationSummary, PaginatedApiResponse } from '@trello/types';
import type {
  CreateOrganizationInput,
  ListOrganizationsQuery,
  OrganizationIdParams,
  UpdateOrganizationInput,
} from '@trello/validation';
import type { DeleteOrganizationResult, OrganizationService } from './organization.service.js';

export class OrganizationController {
  private readonly organizationService: OrganizationService;

  constructor(organizationService: OrganizationService) {
    this.organizationService = organizationService;
  }

  list = async (
    req: Request,
    res: Response<PaginatedApiResponse<OrganizationSummary>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const query = (res.locals.validated?.query ?? {
        page: 1,
        limit: 20,
      }) as ListOrganizationsQuery;
      const result = await this.organizationService.listOrganizations(req.user, query);

      res.status(200).json({
        success: true,
        data: result.items,
        meta: result.meta,
      });
    } catch (error) {
      next(error);
    }
  };

  create = async (
    req: Request,
    res: Response<ApiSuccessResponse<OrganizationSummary>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const input = req.body as CreateOrganizationInput;
      const created = await this.organizationService.createOrganization(req.user, input);

      res.status(201).json({
        success: true,
        data: created,
      });
    } catch (error) {
      next(error);
    }
  };

  getById = async (
    req: Request,
    res: Response<ApiSuccessResponse<OrganizationSummary>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { organizationId } = req.params as unknown as OrganizationIdParams;
      const organization = await this.organizationService.getOrganization(
        req.user,
        organizationId,
        req.authorization,
      );

      res.status(200).json({
        success: true,
        data: organization,
      });
    } catch (error) {
      next(error);
    }
  };

  update = async (
    req: Request,
    res: Response<ApiSuccessResponse<OrganizationSummary>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { organizationId } = req.params as unknown as OrganizationIdParams;
      const input = req.body as UpdateOrganizationInput;
      const updated = await this.organizationService.updateOrganization(
        req.user,
        organizationId,
        input,
        req.authorization,
      );

      res.status(200).json({
        success: true,
        data: updated,
      });
    } catch (error) {
      next(error);
    }
  };

  remove = async (
    req: Request,
    res: Response<ApiSuccessResponse<DeleteOrganizationResult>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { organizationId } = req.params as unknown as OrganizationIdParams;
      const result = await this.organizationService.deleteOrganization(
        req.user,
        organizationId,
        req.authorization,
      );

      res.status(200).json({
        success: true,
        data: result,
        message: 'Organization deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  };
}
