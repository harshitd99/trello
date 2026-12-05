import { realpathSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';
import type { Logger } from 'pino';
import { createAppWithRuntime } from './app.js';
import {
  createLogger,
  EnvValidationError,
  initializeConfig,
  type AppConfig,
} from './config/index.js';
import {
  connectDatabase,
  disconnectDatabase,
  type ConnectDatabaseOptions,
  type DisconnectDatabaseOptions,
} from './database/index.js';
import {
  createAppMetrics,
  createErrorTracker,
  type AppMetrics,
  type ErrorTracker,
} from './observability/index.js';
import {
  createRealtimeGateway,
  createRealtimeServer,
  type RealtimeServerHandle,
} from './realtime/index.js';

const DEFAULT_SHUTDOWN_TIMEOUT_MS = 10000;

export interface StartServerOptions {
  config?: AppConfig;
  logger?: Logger;
  connectDb?: (options: ConnectDatabaseOptions) => Promise<void>;
  disconnectDb?: (options: DisconnectDatabaseOptions) => Promise<void>;
  checkDatabaseReadiness?: () => Promise<boolean>;
  shutdownTimeoutMs?: number;
}

export interface StartedServer {
  app: Express;
  server: Server;
  realtime: RealtimeServerHandle;
  config: AppConfig;
  logger: Logger;
  metrics: AppMetrics;
  errorTracker: ErrorTracker;
  shutdown: (signal?: string) => Promise<void>;
}

function listenServer(server: Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error) => {
      server.off('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };

    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

function closeHttpServer(server: Server, timeoutMs: number): Promise<void> {
  if (!server.listening) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      server.closeAllConnections?.();
      reject(new Error(`HTTP server shutdown timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    server.close((error) => {
      clearTimeout(timer);
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function withTimeout(promise: Promise<void>, timeoutMs: number, label: string): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    promise,
    new Promise<void>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`${label} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      timer.unref?.();
    }),
  ]).finally(() => {
    if (timer) {
      clearTimeout(timer);
    }
  });
}

/**
 * Initializes infrastructure, connects to MongoDB, and starts the HTTP server.
 */
export async function startServer(options: StartServerOptions = {}): Promise<StartedServer> {
  const config = options.config ?? initializeConfig();
  const logger = options.logger ?? createLogger(config);
  const metrics = createAppMetrics(config);
  const errorTracker = createErrorTracker({
    logger,
    metrics,
    env: config.env,
    webhookUrl: config.observability.errorTrackingWebhookUrl,
  });
  const connectDb = options.connectDb ?? connectDatabase;
  const disconnectDb = options.disconnectDb ?? disconnectDatabase;
  const shutdownTimeoutMs = options.shutdownTimeoutMs ?? DEFAULT_SHUTDOWN_TIMEOUT_MS;

  await connectDb({
    uri: config.database.uri,
    maxPoolSize: config.database.maxPoolSize,
    logger,
    onStateChange: (ready) => metrics.setDatabaseReady(ready),
  });
  metrics.setDatabaseReady(true);

  const realtimeGateway = createRealtimeGateway();
  const { app, authService, authorizationService } = createAppWithRuntime({
    config,
    logger,
    metrics,
    errorTracker,
    checkDatabaseReadiness: options.checkDatabaseReadiness,
    realtimeGateway,
  });

  const server = createServer(app);
  // Keep Node idle keep-alive sockets slightly open past Nginx upstream defaults (60s)
  // to avoid half-closed connection 502 races.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  const realtime = createRealtimeServer({
    server,
    config,
    logger,
    authService,
    authorizationService,
    realtimeGateway,
    metrics,
    errorTracker,
  });

  try {
    await listenServer(server, config.server.port, config.server.host);
  } catch (error) {
    await realtime.close().catch(() => undefined);
    await disconnectDb({ logger }).catch(() => undefined);
    throw error;
  }

  logger.info(
    {
      host: config.server.host,
      port: config.server.port,
      env: config.env,
    },
    'API server listening',
  );

  let shutdownPromise: Promise<void> | undefined;

  const shutdown = (signal = 'MANUAL'): Promise<void> => {
    if (shutdownPromise) {
      return shutdownPromise;
    }

    shutdownPromise = (async () => {
      logger.info({ signal }, 'Graceful shutdown initiated');

      let closeError: unknown;
      server.closeIdleConnections?.();
      try {
        await withTimeout(realtime.close(), shutdownTimeoutMs, 'Socket.IO server shutdown');
      } catch (error) {
        closeError = error;
        logger.error({ err: error }, 'Error closing Socket.IO server');
      }

      try {
        await closeHttpServer(server, shutdownTimeoutMs);
      } catch (error) {
        closeError ??= error;
        logger.error({ err: error }, 'Error closing HTTP server');
      }

      try {
        await disconnectDb({ logger });
        metrics.setDatabaseReady(false);
      } catch (error) {
        closeError ??= error;
      }

      if (closeError) {
        throw closeError;
      }

      logger.info({ signal }, 'Graceful shutdown complete');
    })();

    return shutdownPromise;
  };

  return {
    app,
    server,
    realtime,
    config,
    logger,
    metrics,
    errorTracker,
    shutdown,
  };
}

function isMainModule(): boolean {
  const entryPath = process.argv[1];
  if (!entryPath) {
    return false;
  }

  try {
    return realpathSync(path.resolve(entryPath)) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

async function bootstrap(): Promise<void> {
  let started: StartedServer | undefined;

  const forceExitOnFatal = (
    reasonName: 'unhandledRejection' | 'uncaughtException',
    error: unknown,
  ) => {
    started?.errorTracker.captureException(error, {
      source: 'process',
      code: reasonName === 'unhandledRejection' ? 'UNHANDLED_REJECTION' : 'UNCAUGHT_EXCEPTION',
      statusCode: 500,
      isOperational: false,
    });
    if (started) {
      started.logger.fatal({ err: error }, `Fatal process error (${reasonName})`);
    } else {
      const message = error instanceof Error ? error.message : String(error);
      process.stderr.write(`Fatal startup error (${reasonName}): ${message}\n`);
    }

    const hardExitTimer = setTimeout(() => {
      process.exit(1);
    }, DEFAULT_SHUTDOWN_TIMEOUT_MS + 2000);
    hardExitTimer.unref?.();

    void Promise.resolve(started?.shutdown(reasonName))
      .catch(() => undefined)
      .finally(() => {
        clearTimeout(hardExitTimer);
        process.exit(1);
      });
  };

  process.on('unhandledRejection', (reason) => {
    forceExitOnFatal('unhandledRejection', reason);
  });

  process.on('uncaughtException', (error) => {
    forceExitOnFatal('uncaughtException', error);
  });

  try {
    started = await startServer();
  } catch (error) {
    if (error instanceof EnvValidationError) {
      process.stderr.write(`${error.message}\n`);
    } else {
      const message = error instanceof Error ? error.message : String(error);
      process.stderr.write(`Failed to start API server: ${message}\n`);
    }
    process.exit(1);
  }

  const handleSignal = (signal: string) => {
    void started
      ?.shutdown(signal)
      .then(() => {
        process.exit(0);
      })
      .catch(() => {
        process.exit(1);
      });
  };

  process.on('SIGTERM', () => handleSignal('SIGTERM'));
  process.on('SIGINT', () => handleSignal('SIGINT'));
}

if (isMainModule()) {
  void bootstrap();
}
