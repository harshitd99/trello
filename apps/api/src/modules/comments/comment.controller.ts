import type { NextFunction, Request, Response } from 'express';
import '../../types/express.js';
import type { ApiSuccessResponse, CommentDto, PaginatedApiResponse } from '@trello/types';
import type {
  CardCommentParams,
  CommentIdParams,
  CreateCommentInput,
  ListCommentsQuery,
  UpdateCommentInput,
} from '@trello/validation';
import type { CommentService, DeleteCommentResult } from './comment.service.js';

export class CommentController {
  constructor(private readonly commentService: CommentService) {}

  listByCard = async (
    req: Request,
    res: Response<PaginatedApiResponse<CommentDto>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const params = req.params as unknown as CardCommentParams;
      const query = (res.locals.validated?.query ?? {
        page: 1,
        limit: 20,
      }) as ListCommentsQuery;

      const result = await this.commentService.listComments(
        req.user,
        params.cardId,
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
    res: Response<ApiSuccessResponse<CommentDto>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const params = req.params as unknown as CardCommentParams;
      const body = (res.locals.validated?.body ?? req.body) as CreateCommentInput;

      const comment = await this.commentService.createComment(
        req.user,
        params.cardId,
        body,
        req.authorization,
      );

      res.status(201).json({
        success: true,
        data: comment,
      });
    } catch (error) {
      next(error);
    }
  };

  update = async (
    req: Request,
    res: Response<ApiSuccessResponse<CommentDto>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const params = req.params as unknown as CommentIdParams;
      const body = (res.locals.validated?.body ?? req.body) as UpdateCommentInput;

      const comment = await this.commentService.updateComment(
        req.user,
        params.commentId,
        body,
        req.authorization,
      );

      res.status(200).json({
        success: true,
        data: comment,
      });
    } catch (error) {
      next(error);
    }
  };

  remove = async (
    req: Request,
    res: Response<ApiSuccessResponse<DeleteCommentResult>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const params = req.params as unknown as CommentIdParams;

      const result = await this.commentService.deleteComment(
        req.user,
        params.commentId,
        req.authorization,
      );

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };
}
