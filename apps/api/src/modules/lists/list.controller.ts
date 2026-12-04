import type { NextFunction, Request, Response } from 'express';
import '../../types/express.js';
import type { ApiSuccessResponse, List } from '@trello/types';
import type {
  BoardListParams,
  CreateListInput,
  ListIdParams,
  ListListsQuery,
  ReorderListsInput,
  UpdateListInput,
} from '@trello/validation';
import type { DeleteListResult, ListService } from './list.service.js';

export class ListController {
  private readonly listService: ListService;

  constructor(listService: ListService) {
    this.listService = listService;
  }

  listByBoard = async (
    req: Request,
    res: Response<ApiSuccessResponse<List[]>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { boardId } = req.params as unknown as BoardListParams;
      const query = (res.locals.validated?.query ?? {}) as ListListsQuery;
      const lists = await this.listService.listBoardLists(
        req.user,
        boardId,
        query,
        req.authorization,
      );

      res.status(200).json({
        success: true,
        data: lists,
      });
    } catch (error) {
      next(error);
    }
  };

  getById = async (
    req: Request,
    res: Response<ApiSuccessResponse<List>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { listId } = req.params as unknown as ListIdParams;
      const list = await this.listService.getList(req.user, listId, req.authorization);

      res.status(200).json({
        success: true,
        data: list,
      });
    } catch (error) {
      next(error);
    }
  };

  create = async (
    req: Request,
    res: Response<ApiSuccessResponse<List>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { boardId } = req.params as unknown as BoardListParams;
      const input = req.body as CreateListInput;
      const created = await this.listService.createList(
        req.user,
        boardId,
        input,
        req.authorization,
      );

      res.status(201).json({
        success: true,
        data: created,
      });
    } catch (error) {
      next(error);
    }
  };

  update = async (
    req: Request,
    res: Response<ApiSuccessResponse<List>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { listId } = req.params as unknown as ListIdParams;
      const input = req.body as UpdateListInput;
      const updated = await this.listService.updateList(req.user, listId, input, req.authorization);

      res.status(200).json({
        success: true,
        data: updated,
      });
    } catch (error) {
      next(error);
    }
  };

  reorder = async (
    req: Request,
    res: Response<ApiSuccessResponse<List[]>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { boardId } = req.params as unknown as BoardListParams;
      const input = req.body as ReorderListsInput;
      const lists = await this.listService.reorderLists(
        req.user,
        boardId,
        input,
        req.authorization,
      );

      res.status(200).json({
        success: true,
        data: lists,
      });
    } catch (error) {
      next(error);
    }
  };

  remove = async (
    req: Request,
    res: Response<ApiSuccessResponse<DeleteListResult>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { listId } = req.params as unknown as ListIdParams;
      const result = await this.listService.deleteList(req.user, listId, req.authorization);

      res.status(200).json({
        success: true,
        data: result,
        message: 'List deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  };
}
