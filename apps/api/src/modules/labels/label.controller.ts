import type { NextFunction, Request, Response } from 'express';
import '../../types/express.js';
import type { ApiSuccessResponse, Card, Label, PaginatedApiResponse } from '@trello/types';
import type {
  BoardLabelParams,
  CardLabelParams,
  CreateLabelInput,
  LabelIdParams,
  ListLabelsQuery,
  UpdateLabelInput,
} from '@trello/validation';
import type { DeleteLabelResult, LabelService } from './label.service.js';

export class LabelController {
  constructor(private readonly labelService: LabelService) {}

  listByBoard = async (
    req: Request,
    res: Response<PaginatedApiResponse<Label>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const params = req.params as unknown as BoardLabelParams;
      const query = (res.locals.validated?.query ?? {
        page: 1,
        limit: 20,
      }) as ListLabelsQuery;

      const result = await this.labelService.listBoardLabels(
        req.user,
        params.boardId,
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

  create = async (
    req: Request,
    res: Response<ApiSuccessResponse<Label>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const params = req.params as unknown as BoardLabelParams;
      const body = (res.locals.validated?.body ?? req.body) as CreateLabelInput;

      const label = await this.labelService.createLabel(
        req.user,
        params.boardId,
        body,
        req.authorization,
      );

      res.status(201).json({
        success: true,
        data: label,
      });
    } catch (error) {
      next(error);
    }
  };

  update = async (
    req: Request,
    res: Response<ApiSuccessResponse<Label>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const params = req.params as unknown as LabelIdParams;
      const body = (res.locals.validated?.body ?? req.body) as UpdateLabelInput;

      const label = await this.labelService.updateLabel(req.user, params.labelId, body);

      res.status(200).json({
        success: true,
        data: label,
      });
    } catch (error) {
      next(error);
    }
  };

  remove = async (
    req: Request,
    res: Response<ApiSuccessResponse<DeleteLabelResult>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const params = req.params as unknown as LabelIdParams;

      const result = await this.labelService.deleteLabel(req.user, params.labelId);

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  assignToCard = async (
    req: Request,
    res: Response<ApiSuccessResponse<Card>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const params = req.params as unknown as CardLabelParams;

      const card = await this.labelService.assignLabelToCard(
        req.user,
        params.cardId,
        params.labelId,
        req.authorization,
      );

      res.status(200).json({
        success: true,
        data: card,
      });
    } catch (error) {
      next(error);
    }
  };

  removeFromCard = async (
    req: Request,
    res: Response<ApiSuccessResponse<Card>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const params = req.params as unknown as CardLabelParams;

      const card = await this.labelService.removeLabelFromCard(
        req.user,
        params.cardId,
        params.labelId,
        req.authorization,
      );

      res.status(200).json({
        success: true,
        data: card,
      });
    } catch (error) {
      next(error);
    }
  };
}
