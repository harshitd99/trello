import mongoose, { type ClientSession } from 'mongoose';
import type { Logger } from 'pino';
import { createSilentLogger } from '../config/logger.js';

export type TransactionExecutionMode = 'transaction' | 'compensating_fallback';

export interface TransactionSessionClient {
  readonly connection?: {
    readonly readyState: number;
  };
  startSession?: () => Promise<ClientSession>;
}

export interface RunWithOptionalTransactionOptions<T> {
  client?: TransactionSessionClient;
  logger?: Logger;
  operationName?: string;
  runTransactional: (session: ClientSession) => Promise<T>;
  runCompensating: () => Promise<T>;
}

export interface TransactionExecutionResult<T> {
  result: T;
  mode: TransactionExecutionMode;
}

const UNSUPPORTED_TRANSACTION_MESSAGES = [
  /transaction numbers are only allowed on a replica set member or mongos/i,
  /sessions are not supported/i,
  /standalone servers do not support transactions/i,
  /replica set/i,
];

function getErrorProp(error: unknown, key: string): unknown {
  if (typeof error === 'object' && error !== null && key in error) {
    return (error as Record<string, unknown>)[key];
  }
  return undefined;
}

/**
 * Returns true when MongoDB rejected a multi-document transaction because the
 * connected topology does not support transactions (e.g. standalone mongod).
 */
export function isTransactionUnsupportedError(error: unknown): boolean {
  const code = getErrorProp(error, 'code');
  const codeName = getErrorProp(error, 'codeName');

  if (code === 20 || code === 263 || codeName === 'IllegalOperation') {
    return true;
  }

  const message =
    error instanceof Error
      ? error.message
      : typeof getErrorProp(error, 'message') === 'string'
        ? String(getErrorProp(error, 'message'))
        : '';

  if (UNSUPPORTED_TRANSACTION_MESSAGES.some((pattern) => pattern.test(message))) {
    return true;
  }

  const cause = getErrorProp(error, 'cause');
  if (cause && cause !== error) {
    return isTransactionUnsupportedError(cause);
  }

  return false;
}

/**
 * Executes a multi-document operation inside a MongoDB ACID transaction when
 * supported by the connected topology (replica set / mongos). When running
 * against a standalone MongoDB server without transaction support, falls back
 * to the caller's explicit compensating-action handler.
 *
 * NOTE: The compensating fallback is NOT equivalent to multi-document ACID
 * atomicity; callers must provide explicit rollback/cleanup handling inside
 * `runCompensating`.
 */
export async function runWithOptionalTransaction<T>(
  options: RunWithOptionalTransactionOptions<T>,
): Promise<TransactionExecutionResult<T>> {
  const client: TransactionSessionClient = options.client ?? mongoose;
  const logger = options.logger ?? createSilentLogger();
  const operationName = options.operationName ?? 'database-operation';

  if (client.connection?.readyState !== 1 || typeof client.startSession !== 'function') {
    const result = await options.runCompensating();
    return { result, mode: 'compensating_fallback' };
  }

  let session: ClientSession;
  try {
    session = await client.startSession();
  } catch (error) {
    if (isTransactionUnsupportedError(error)) {
      logger.debug({ operationName }, 'MongoDB sessions unsupported; using compensating fallback');
      const result = await options.runCompensating();
      return { result, mode: 'compensating_fallback' };
    }
    throw error;
  }

  try {
    let txResult!: T;
    await session.withTransaction(async () => {
      txResult = await options.runTransactional(session);
    });
    return { result: txResult, mode: 'transaction' };
  } catch (error) {
    if (isTransactionUnsupportedError(error)) {
      logger.warn(
        { operationName },
        'MongoDB topology does not support multi-document transactions; falling back to ordered compensating writes',
      );
      const result = await options.runCompensating();
      return { result, mode: 'compensating_fallback' };
    }
    throw error;
  } finally {
    await session.endSession().catch((endError: unknown) => {
      logger.warn({ err: endError, operationName }, 'Failed to close MongoDB session');
    });
  }
}
