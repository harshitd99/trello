import { Router } from 'express';
import type { Logger } from 'pino';
import type { AppConfig } from '@trello/config';
import {
  loginBodySchema,
  logoutBodySchema,
  refreshBodySchema,
  registerBodySchema,
} from '@trello/validation';
import {
  createAuthRateLimitMiddleware,
  validateRequest,
  type RateLimitMiddlewareOptions,
} from '../../middleware/index.js';
import { MongooseUserRepository, type UserRepository } from '../users/index.js';
import { AuthController } from './auth.controller.js';
import { createAuthenticateMiddleware } from './auth.middleware.js';
import { AuthService } from './auth.service.js';
import { JwtService } from './jwt.service.js';
import { BcryptPasswordService, type PasswordService } from './password.service.js';
import {
  MongooseRefreshTokenRepository,
  type RefreshTokenRepository,
} from './refresh-token.repository.js';

export interface AuthModuleOptions {
  userRepository?: UserRepository;
  refreshTokenRepository?: RefreshTokenRepository;
  passwordService?: PasswordService;
  jwtService?: JwtService;
  authService?: AuthService;
}

export interface CreateAuthRouterOptions extends AuthModuleOptions {
  config: AppConfig;
  logger?: Logger;
  authRateLimit?: RateLimitMiddlewareOptions;
}

export interface AuthRouterBundle {
  router: Router;
  authService: AuthService;
  authenticate: ReturnType<typeof createAuthenticateMiddleware>;
  userRepository: UserRepository;
}

/**
 * Wires authentication dependencies, validation, rate limiting, and versioned endpoints.
 */
export function createAuthModule(options: CreateAuthRouterOptions): AuthRouterBundle {
  const userRepository = options.userRepository ?? new MongooseUserRepository();
  const refreshTokenRepository =
    options.refreshTokenRepository ?? new MongooseRefreshTokenRepository();
  const passwordService =
    options.passwordService ?? new BcryptPasswordService(options.config.auth.bcryptSaltRounds);
  const jwtService = options.jwtService ?? new JwtService(options.config.jwt);

  const authService =
    options.authService ??
    new AuthService({
      userRepository,
      refreshTokenRepository,
      passwordService,
      jwtService,
      logger: options.logger,
    });

  const controller = new AuthController(authService, options.config);
  const authenticate = createAuthenticateMiddleware(authService);
  const authRateLimiter = createAuthRateLimitMiddleware(options.authRateLimit);

  const router = Router();

  router.post(
    '/register',
    authRateLimiter,
    validateRequest({ body: registerBodySchema }),
    controller.register,
  );

  router.post(
    '/login',
    authRateLimiter,
    validateRequest({ body: loginBodySchema }),
    controller.login,
  );

  router.post(
    '/refresh',
    authRateLimiter,
    validateRequest({ body: refreshBodySchema }),
    controller.refresh,
  );

  router.post(
    '/logout',
    authRateLimiter,
    validateRequest({ body: logoutBodySchema }),
    controller.logout,
  );

  router.get('/me', authenticate, controller.me);

  return {
    router,
    authService,
    authenticate,
    userRepository,
  };
}

export function createAuthRouter(options: CreateAuthRouterOptions): Router {
  return createAuthModule(options).router;
}
