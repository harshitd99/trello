import type { NextFunction, Request, Response } from 'express';
import '../../types/express.js';
import type {
  ApiSuccessResponse,
  BoardMemberDto,
  BoardSummary,
  PaginatedApiResponse,
} from '@trello/types';
import type {
  AddBoardMemberInput,
  BoardIdParams,
  BoardMemberParams,
  CreateBoardInput,
  ListBoardMembersQuery,
  ListBoardsQuery,
  UpdateBoardInput,
  UpdateBoardMemberRoleInput,
} from '@trello/validation';
import type { BoardService, DeleteBoardResult, RemoveBoardMemberResult } from './board.service.js';

export class BoardController {
  private readonly boardService: BoardService;

  constructor(boardService: BoardService) {
    this.boardService = boardService;
  }

  list = async (
    req: Request,
    res: Response<PaginatedApiResponse<BoardSummary>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const query = (res.locals.validated?.query ?? {
        page: 1,
        limit: 20,
      }) as ListBoardsQuery;

      const result = await this.boardService.listBoards(req.user, query, req.authorization);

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
    res: Response<ApiSuccessResponse<BoardSummary>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const input = req.body as CreateBoardInput;
      const created = await this.boardService.createBoard(req.user, input, req.authorization);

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
    res: Response<ApiSuccessResponse<BoardSummary>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { boardId } = req.params as unknown as BoardIdParams;
      const board = await this.boardService.getBoard(req.user, boardId, req.authorization);

      res.status(200).json({
        success: true,
        data: board,
      });
    } catch (error) {
      next(error);
    }
  };

  update = async (
    req: Request,
    res: Response<ApiSuccessResponse<BoardSummary>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { boardId } = req.params as unknown as BoardIdParams;
      const input = req.body as UpdateBoardInput;
      const updated = await this.boardService.updateBoard(
        req.user,
        boardId,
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
    res: Response<ApiSuccessResponse<DeleteBoardResult>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { boardId } = req.params as unknown as BoardIdParams;
      const result = await this.boardService.deleteBoard(req.user, boardId, req.authorization);

      res.status(200).json({
        success: true,
        data: result,
        message: 'Board deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  };

  listMembers = async (
    req: Request,
    res: Response<PaginatedApiResponse<BoardMemberDto>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { boardId } = req.params as unknown as BoardIdParams;
      const query = (res.locals.validated?.query ?? {
        page: 1,
        limit: 20,
      }) as ListBoardMembersQuery;

      const result = await this.boardService.listBoardMembers(
        req.user,
        boardId,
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

  getMember = async (
    req: Request,
    res: Response<ApiSuccessResponse<BoardMemberDto>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { boardId, memberId } = req.params as unknown as BoardMemberParams;
      const member = await this.boardService.getBoardMember(
        req.user,
        boardId,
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

  addMember = async (
    req: Request,
    res: Response<ApiSuccessResponse<BoardMemberDto>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { boardId } = req.params as unknown as BoardIdParams;
      const input = req.body as AddBoardMemberInput;
      const member = await this.boardService.addBoardMember(
        req.user,
        boardId,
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

  updateMemberRole = async (
    req: Request,
    res: Response<ApiSuccessResponse<BoardMemberDto>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { boardId, memberId } = req.params as unknown as BoardMemberParams;
      const input = req.body as UpdateBoardMemberRoleInput;
      const updated = await this.boardService.updateBoardMemberRole(
        req.user,
        boardId,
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

  removeMember = async (
    req: Request,
    res: Response<ApiSuccessResponse<RemoveBoardMemberResult>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { boardId, memberId } = req.params as unknown as BoardMemberParams;
      const result = await this.boardService.removeBoardMember(
        req.user,
        boardId,
        memberId,
        req.authorization,
      );

      res.status(200).json({
        success: true,
        data: result,
        message: 'Board member removed successfully',
      });
    } catch (error) {
      next(error);
    }
  };
}
