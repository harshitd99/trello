import type { CookieOptions, NextFunction, Request, Response } from 'express';
import '../../types/express.js';
import type { AppConfig } from '@trello/config';
import type {
  AccessTokenPayload,
  ApiSuccessResponse,
  AuthSession,
  AuthenticatedUserPayload,
  LogoutPayload,
} from '@trello/types';
import type { LoginInput, LogoutInput, RefreshInput, RegisterInput } from '@trello/validation';
import { parseCookieHeader } from '../../utils/cookie.js';
import { AppError } from '../../utils/errors.js';
import type { AuthRequestContext, AuthService } from './auth.service.js';
import { parseDurationToMs } from './jwt.service.js';

export const REFRESH_TOKEN_COOKIE_NAME = 'refreshToken';
export const REFRESH_TOKEN_COOKIE_PATH = '/api/v1/auth';

export function buildRefreshCookieOptions(config: AppConfig): CookieOptions {
  return {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'lax',
    path: REFRESH_TOKEN_COOKIE_PATH,
    maxAge: parseDurationToMs(config.jwt.refreshExpiresIn),
  };
}

export function buildClearRefreshCookieOptions(config: AppConfig): CookieOptions {
  return {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'lax',
    path: REFRESH_TOKEN_COOKIE_PATH,
  };
}

function getRequestContext(req: Request): AuthRequestContext {
  const userAgentHeader = req.headers['user-agent'];
  const userAgent =
    typeof userAgentHeader === 'string' && userAgentHeader.trim().length > 0
      ? userAgentHeader.slice(0, 512)
      : null;

  return {
    userAgent,
    ipAddress: req.ip ?? null,
  };
}

function extractRefreshToken(req: Request): string | undefined {
  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[REFRESH_TOKEN_COOKIE_NAME];
  if (cookieToken && cookieToken.length > 0) {
    return cookieToken;
  }

  const body = req.body as RefreshInput | LogoutInput | undefined;
  return body?.refreshToken;
}

export class AuthController {
  private readonly authService: AuthService;
  private readonly config: AppConfig;

  constructor(authService: AuthService, config: AppConfig) {
    this.authService = authService;
    this.config = config;
  }

  register = async (
    req: Request,
    res: Response<ApiSuccessResponse<AuthSession>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const input = req.body as RegisterInput;
      const result = await this.authService.registerUser(input, getRequestContext(req));

      res.cookie(
        REFRESH_TOKEN_COOKIE_NAME,
        result.refreshToken,
        buildRefreshCookieOptions(this.config),
      );
      res.status(201).json({
        success: true,
        data: result.session,
      });
    } catch (error) {
      next(error);
    }
  };

  login = async (
    req: Request,
    res: Response<ApiSuccessResponse<AuthSession>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const input = req.body as LoginInput;
      const result = await this.authService.loginUser(input, getRequestContext(req));

      res.cookie(
        REFRESH_TOKEN_COOKIE_NAME,
        result.refreshToken,
        buildRefreshCookieOptions(this.config),
      );
      res.status(200).json({
        success: true,
        data: result.session,
      });
    } catch (error) {
      next(error);
    }
  };

  refresh = async (
    req: Request,
    res: Response<ApiSuccessResponse<AccessTokenPayload>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const rawRefreshToken = extractRefreshToken(req);
      const result = await this.authService.refreshTokens(rawRefreshToken, getRequestContext(req));

      res.cookie(
        REFRESH_TOKEN_COOKIE_NAME,
        result.refreshToken,
        buildRefreshCookieOptions(this.config),
      );
      res.status(200).json({
        success: true,
        data: result.accessTokenPayload,
      });
    } catch (error) {
      next(error);
    }
  };

  logout = async (
    req: Request,
    res: Response<ApiSuccessResponse<LogoutPayload>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const rawRefreshToken = extractRefreshToken(req);
      await this.authService.logoutUser(rawRefreshToken);

      res.clearCookie(REFRESH_TOKEN_COOKIE_NAME, buildClearRefreshCookieOptions(this.config));
      res.status(200).json({
        success: true,
        data: { loggedOut: true },
        message: 'Logged out successfully',
      });
    } catch (error) {
      next(error);
    }
  };

  me = (
    req: Request,
    res: Response<ApiSuccessResponse<AuthenticatedUserPayload>>,
    next: NextFunction,
  ): void => {
    if (!req.user) {
      next(AppError.unauthorized('Authentication required'));
      return;
    }

    res.status(200).json({
      success: true,
      data: { user: req.user },
    });
  };
}
