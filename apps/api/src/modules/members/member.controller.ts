import type { NextFunction, Request, Response } from 'express';
import '../../types/express.js';
import type {
  ApiSuccessResponse,
  OrganizationMemberDto,
  PaginatedApiResponse,
} from '@trello/types';
import type {
  AddOrganizationMemberInput,
  ListOrganizationMembersQuery,
  OrganizationIdParams,
  OrganizationMemberParams,
  UpdateOrganizationMemberRoleInput,
} from '@trello/validation';
import type { MemberService, RemoveOrganizationMemberResult } from './member.service.js';

export class MemberController {
  private readonly memberService: MemberService;

  constructor(memberService: MemberService) {
    this.memberService = memberService;
  }

  list = async (
    req: Request,
    res: Response<PaginatedApiResponse<OrganizationMemberDto>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { organizationId } = req.params as unknown as OrganizationIdParams;
      const query = (res.locals.validated?.query ?? {
        page: 1,
        limit: 20,
      }) as ListOrganizationMembersQuery;

      const result = await this.memberService.listMembers(
        req.user,
        organizationId,
        query,
        req.authorization,
      );

      res.status(200).json({
        success: true,
        data: result.items,
        meta: result.meta,
      });
    } catch (error) {
      next(error);
    }
  };

  getById = async (
    req: Request,
    res: Response<ApiSuccessResponse<OrganizationMemberDto>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { organizationId, memberId } = req.params as unknown as OrganizationMemberParams;
      const member = await this.memberService.getMember(
        req.user,
        organizationId,
        memberId,
        req.authorization,
      );

      res.status(200).json({
        success: true,
        data: member,
      });
    } catch (error) {
      next(error);
    }
  };

  add = async (
    req: Request,
    res: Response<ApiSuccessResponse<OrganizationMemberDto>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { organizationId } = req.params as unknown as OrganizationIdParams;
      const input = req.body as AddOrganizationMemberInput;
      const member = await this.memberService.addMember(
        req.user,
        organizationId,
        input,
        req.authorization,
      );

      res.status(201).json({
        success: true,
        data: member,
      });
    } catch (error) {
      next(error);
    }
  };

  updateRole = async (
    req: Request,
    res: Response<ApiSuccessResponse<OrganizationMemberDto>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { organizationId, memberId } = req.params as unknown as OrganizationMemberParams;
      const input = req.body as UpdateOrganizationMemberRoleInput;
      const updated = await this.memberService.updateMemberRole(
        req.user,
        organizationId,
        memberId,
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
    res: Response<ApiSuccessResponse<RemoveOrganizationMemberResult>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { organizationId, memberId } = req.params as unknown as OrganizationMemberParams;
      const result = await this.memberService.removeMember(
        req.user,
        organizationId,
        memberId,
        req.authorization,
      );

      res.status(200).json({
        success: true,
        data: result,
        message: 'Organization member removed successfully',
      });
    } catch (error) {
      next(error);
    }
  };
}
