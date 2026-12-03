import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import {
  checkDatabaseReadiness,
  connectDatabase,
  DatabaseConnectionError,
  disconnectDatabase,
  getDatabaseStatus,
  redactMongoUri,
  type DatabaseClient,
} from '../src/database/index.js';

function createMockDatabaseClient(
  overrides: {
    readyState?: number;
    ping?: () => Promise<unknown>;
    connectImpl?: () => Promise<unknown>;
    disconnectImpl?: () => Promise<unknown>;
  } = {},
) {
  const emitter = new EventEmitter();
  let readyState = overrides.readyState ?? 0;

  const connection = {
    get readyState() {
      return readyState;
    },
    db: overrides.ping
      ? {
          admin: () => ({
            ping: overrides.ping!,
          }),
        }
      : undefined,
    on: (event: string, listener: (...args: unknown[]) => void) => emitter.on(event, listener),
  };

  const connect = vi.fn(async () => {
    if (overrides.connectImpl) {
      await overrides.connectImpl();
    }
    readyState = 1;
    emitter.emit('connected');
  });

  const disconnect = vi.fn(async () => {
    if (overrides.disconnectImpl) {
      await overrides.disconnectImpl();
    }
    readyState = 0;
    emitter.emit('disconnected');
  });

  const client: DatabaseClient = {
    connection,
    connect,
    disconnect,
  };

  return {
    client,
    connect,
    disconnect,
    setReadyState: (state: number) => {
      readyState = state;
    },
  };
}

describe('Database infrastructure', () => {
  it('connects using the configured URI and disconnects gracefully', async () => {
    const mock = createMockDatabaseClient();

    await connectDatabase({
      uri: 'mongodb://localhost:27017/trello',
      client: mock.client,
    });

    expect(mock.connect).toHaveBeenCalledTimes(1);
    expect(mock.connect).toHaveBeenCalledWith(
      'mongodb://localhost:27017/trello',
      expect.objectContaining({
        serverSelectionTimeoutMS: expect.any(Number),
        connectTimeoutMS: expect.any(Number),
      }),
    );
    expect(getDatabaseStatus(mock.client)).toBe('connected');

    // Calling connect again while connected is a no-op.
    await connectDatabase({
      uri: 'mongodb://localhost:27017/trello',
      client: mock.client,
    });
    expect(mock.connect).toHaveBeenCalledTimes(1);

    await disconnectDatabase({ client: mock.client });
    expect(mock.disconnect).toHaveBeenCalledTimes(1);
    expect(getDatabaseStatus(mock.client)).toBe('disconnected');

    // Calling disconnect when already disconnected is a no-op.
    await disconnectDatabase({ client: mock.client });
    expect(mock.disconnect).toHaveBeenCalledTimes(1);
  });

  it('handles connection failures cleanly and redacts URI credentials', async () => {
    const mock = createMockDatabaseClient({
      connectImpl: async () => {
        throw new Error(
          'Authentication failed for mongodb+srv://admin:TopSecret123@cluster.local/db',
        );
      },
    });

    await expect(
      connectDatabase({
        uri: 'mongodb+srv://admin:TopSecret123@cluster.local/db',
        client: mock.client,
      }),
    ).rejects.toThrow(DatabaseConnectionError);

    expect(redactMongoUri('mongodb+srv://admin:TopSecret123@cluster.local/db')).toBe(
      'mongodb+srv://***:***@cluster.local/db',
    );
  });

  it('maps database states and verifies readiness via connection state and admin ping', async () => {
    const ping = vi.fn(async () => ({ ok: 1 }));
    const mock = createMockDatabaseClient({ readyState: 0, ping });

    expect(getDatabaseStatus(mock.client)).toBe('disconnected');
    expect(await checkDatabaseReadiness(mock.client)).toBe(false);

    mock.setReadyState(2);
    expect(getDatabaseStatus(mock.client)).toBe('connecting');
    expect(await checkDatabaseReadiness(mock.client)).toBe(false);

    mock.setReadyState(3);
    expect(getDatabaseStatus(mock.client)).toBe('disconnecting');
    expect(await checkDatabaseReadiness(mock.client)).toBe(false);

    mock.setReadyState(1);
    expect(getDatabaseStatus(mock.client)).toBe('connected');
    expect(await checkDatabaseReadiness(mock.client)).toBe(true);
    expect(ping).toHaveBeenCalledTimes(1);

    ping.mockRejectedValueOnce(new Error('ping timeout'));
    expect(await checkDatabaseReadiness(mock.client)).toBe(false);
  });
});
