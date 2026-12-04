import type { NextFunction, Request, Response } from 'express';
import '../../types/express.js';
import type { ApiSuccessResponse, Card, CardDetailDto, PaginatedApiResponse } from '@trello/types';
import type {
  BoardIdParams,
  CardIdParams,
  CreateCardInput,
  ListCardParams,
  ListCardsQuery,
  ListListCardsQuery,
  MoveCardInput,
  UpdateCardInput,
} from '@trello/validation';
import type { CardService, DeleteCardResult } from './card.service.js';

export class CardController {
  private readonly cardService: CardService;

  constructor(cardService: CardService) {
    this.cardService = cardService;
  }

  listByBoard = async (
    req: Request,
    res: Response<PaginatedApiResponse<Card>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { boardId } = req.params as unknown as BoardIdParams;
      const query = (res.locals.validated?.query ?? {
        page: 1,
        limit: 20,
      }) as ListCardsQuery;
      const result = await this.cardService.listBoardCards(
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

  listByList = async (
    req: Request,
    res: Response<ApiSuccessResponse<Card[]>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { listId } = req.params as unknown as ListCardParams;
      const query = (res.locals.validated?.query ?? {}) as ListListCardsQuery;
      const cards = await this.cardService.listListCards(
        req.user,
        listId,
        query,
        req.authorization,
      );

      res.status(200).json({
        success: true,
        data: cards,
      });
    } catch (error) {
      next(error);
    }
  };

  getById = async (
    req: Request,
    res: Response<ApiSuccessResponse<CardDetailDto>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { cardId } = req.params as unknown as CardIdParams;
      const card = await this.cardService.getCard(req.user, cardId, req.authorization);

      res.status(200).json({
        success: true,
        data: card,
      });
    } catch (error) {
      next(error);
    }
  };

  create = async (
    req: Request,
    res: Response<ApiSuccessResponse<Card>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { listId } = req.params as unknown as ListCardParams;
      const input = req.body as CreateCardInput;
      const created = await this.cardService.createCard(req.user, listId, input, req.authorization);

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
    res: Response<ApiSuccessResponse<Card>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { cardId } = req.params as unknown as CardIdParams;
      const input = req.body as UpdateCardInput;
      const updated = await this.cardService.updateCard(req.user, cardId, input, req.authorization);

      res.status(200).json({
        success: true,
        data: updated,
      });
    } catch (error) {
      next(error);
    }
  };

  move = async (
    req: Request,
    res: Response<ApiSuccessResponse<Card>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { cardId } = req.params as unknown as CardIdParams;
      const input = req.body as MoveCardInput;
      const moved = await this.cardService.moveCard(req.user, cardId, input, req.authorization);

      res.status(200).json({
        success: true,
        data: moved,
      });
    } catch (error) {
      next(error);
    }
  };

  remove = async (
    req: Request,
    res: Response<ApiSuccessResponse<DeleteCardResult>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { cardId } = req.params as unknown as CardIdParams;
      const result = await this.cardService.deleteCard(req.user, cardId, req.authorization);

      res.status(200).json({
        success: true,
        data: result,
        message: 'Card deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  };
}
