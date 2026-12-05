import mongoose, { type ConnectOptions } from 'mongoose';
import type { Logger } from 'pino';
import { createSilentLogger } from '../config/logger.js';

export type DatabaseConnectionState =
  'disconnected' | 'connected' | 'connecting' | 'disconnecting' | 'unknown';

export interface DatabaseAdmin {
  ping(): Promise<unknown>;
}

export interface DatabaseHandle {
  admin?: () => DatabaseAdmin;
}

export interface DatabaseConnectionLike {
  readonly readyState: number;
  readonly db?: DatabaseHandle;
  on(event: string, listener: (...args: unknown[]) => void): unknown;
}

export interface DatabaseClient {
  readonly connection: DatabaseConnectionLike;
  connect(uri: string, options?: ConnectOptions): Promise<unknown>;
  disconnect(): Promise<unknown>;
}

export interface ConnectDatabaseOptions {
  uri: string;
  logger?: Logger;
  client?: DatabaseClient;
  serverSelectionTimeoutMS?: number;
  connectTimeoutMS?: number;
  socketTimeoutMS?: number;
  maxPoolSize?: number;
  onStateChange?: (ready: boolean) => void;
}

export interface DisconnectDatabaseOptions {
  logger?: Logger;
  client?: DatabaseClient;
}

const DEFAULT_SERVER_SELECTION_TIMEOUT_MS = 5000;
const DEFAULT_CONNECT_TIMEOUT_MS = 10000;
const DEFAULT_SOCKET_TIMEOUT_MS = 45000;
const DEFAULT_MAX_POOL_SIZE = 10;
const DEFAULT_READINESS_PING_TIMEOUT_MS = 3000;
const MONGO_CREDENTIALS_REGEX = /(mongodb(?:\+srv)?:\/\/)([^@\s/]+@)/gi;

const registeredConnections = new WeakSet<DatabaseConnectionLike>();
const connectionStateCallbacks = new WeakMap<DatabaseConnectionLike, (ready: boolean) => void>();

export class DatabaseConnectionError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'DatabaseConnectionError';
  }
}

/**
 * Redacts embedded credentials from any MongoDB URI string.
 */
export function redactMongoUri(value: string): string {
  return value.replace(MONGO_CREDENTIALS_REGEX, '$1***:***@');
}

function toSafeError(error: unknown): Error {
  if (error instanceof Error) {
    const safeError = new Error(redactMongoUri(error.message));
    safeError.name = error.name;
    return safeError;
  }

  return new Error(redactMongoUri(String(error)));
}

function registerConnectionListeners(connection: DatabaseConnectionLike, logger: Logger): void {
  if (registeredConnections.has(connection)) {
    return;
  }

  registeredConnections.add(connection);

  connection.on('connected', () => {
    connectionStateCallbacks.get(connection)?.(true);
    logger.info('MongoDB connection established');
  });

  connection.on('reconnected', () => {
    connectionStateCallbacks.get(connection)?.(true);
    logger.info('MongoDB connection re-established');
  });

  connection.on('disconnected', () => {
    connectionStateCallbacks.get(connection)?.(false);
    logger.warn('MongoDB connection disconnected');
  });

  connection.on('error', (err: unknown) => {
    logger.error({ err: toSafeError(err) }, 'MongoDB connection error');
  });
}

/**
 * Connects to MongoDB using the configured URI and attaches lifecycle logging.
 */
export async function connectDatabase(options: ConnectDatabaseOptions): Promise<void> {
  const logger = options.logger ?? createSilentLogger();
  const client: DatabaseClient = options.client ?? mongoose;

  if (!options.uri || options.uri.trim().length === 0) {
    throw new DatabaseConnectionError('MongoDB connection URI is missing');
  }

  if (options.onStateChange) {
    connectionStateCallbacks.set(client.connection, options.onStateChange);
  }

  if (client.connection.readyState === 1) {
    logger.debug('MongoDB connection already active');
    return;
  }

  registerConnectionListeners(client.connection, logger);

  try {
    await client.connect(options.uri, {
      serverSelectionTimeoutMS:
        options.serverSelectionTimeoutMS ?? DEFAULT_SERVER_SELECTION_TIMEOUT_MS,
      connectTimeoutMS: options.connectTimeoutMS ?? DEFAULT_CONNECT_TIMEOUT_MS,
      socketTimeoutMS: options.socketTimeoutMS ?? DEFAULT_SOCKET_TIMEOUT_MS,
      maxPoolSize: options.maxPoolSize ?? DEFAULT_MAX_POOL_SIZE,
    });
  } catch (error) {
    const safeError = toSafeError(error);
    logger.error({ err: safeError }, 'Failed to connect to MongoDB');
    throw new DatabaseConnectionError('Failed to establish MongoDB connection', {
      cause: safeError,
    });
  }
}

/**
 * Gracefully closes the active MongoDB connection.
 */
export async function disconnectDatabase(options: DisconnectDatabaseOptions = {}): Promise<void> {
  const logger = options.logger ?? createSilentLogger();
  const client: DatabaseClient = options.client ?? mongoose;

  if (client.connection.readyState === 0) {
    logger.debug('MongoDB connection is already disconnected');
    return;
  }

  try {
    await client.disconnect();
    logger.info('MongoDB disconnected gracefully');
  } catch (error) {
    const safeError = toSafeError(error);
    logger.error({ err: safeError }, 'Error while disconnecting MongoDB');
    throw new DatabaseConnectionError('Failed to disconnect from MongoDB', {
      cause: safeError,
    });
  }
}

/**
 * Maps Mongoose readyState codes to explicit connection state names.
 */
export function getDatabaseStatus(client: DatabaseClient = mongoose): DatabaseConnectionState {
  switch (client.connection.readyState) {
    case 0:
      return 'disconnected';
    case 1:
      return 'connected';
    case 2:
      return 'connecting';
    case 3:
      return 'disconnecting';
    default:
      return 'unknown';
  }
}

/**
 * Verifies MongoDB readiness via connection state and an admin ping when available.
 */
export async function checkDatabaseReadiness(client: DatabaseClient = mongoose): Promise<boolean> {
  if (client.connection.readyState !== 1) {
    return false;
  }

  const admin = client.connection.db?.admin?.();
  if (!admin) {
    return true;
  }

  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      admin.ping(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error('Database readiness ping timed out'));
        }, DEFAULT_READINESS_PING_TIMEOUT_MS);
        timer.unref?.();
      }),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

export {
  isTransactionUnsupportedError,
  runWithOptionalTransaction,
  type RunWithOptionalTransactionOptions,
  type TransactionExecutionMode,
  type TransactionExecutionResult,
  type TransactionSessionClient,
} from './transaction.js';
