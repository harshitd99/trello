import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function loadSocketIoClient() {
  try {
    return require('socket.io-client');
  } catch {
    return require('../apps/web/node_modules/socket.io-client');
  }
}

const { io } = loadSocketIoClient();

const BASE_URL = (process.env.SMOKE_BASE_URL || 'http://127.0.0.1').replace(/\/+$/, '');
const RUN_ID = Date.now();
const email = `ci-smoke-${RUN_ID}@example.com`;
const username = `ci_smoke_${RUN_ID}`;
const password = 'CiSmokePassword!2026';

async function api(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
  });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { res, body };
}

function extractRefreshCookie(res) {
  const cookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const refresh = cookies.find((c) => c.startsWith('refreshToken='));
  return refresh ? refresh.split(';')[0] : null;
}

async function main() {
  const homeRes = await fetch(`${BASE_URL}/`);
  const homeHtml = await homeRes.text();
  if (!homeRes.ok || !homeHtml.includes('<div id="root">')) {
    throw new Error(`Frontend / check failed: status=${homeRes.status}`);
  }

  const unversionedApi = await api('/api/nonexistent');
  if (unversionedApi.res.status !== 404 || unversionedApi.body?.error?.code !== 'NOT_FOUND') {
    throw new Error(`Expected 404 JSON for /api/nonexistent, got ${unversionedApi.res.status}`);
  }

  const ready = await api('/api/v1/health/ready');
  if (!ready.res.ok || ready.body?.data?.checks?.database !== 'up') {
    throw new Error(`Readiness check failed: ${JSON.stringify(ready.body)}`);
  }

  const signup = await api('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name: 'CI Smoke User', username, email, password }),
  });
  if (signup.res.status !== 201) {
    throw new Error(`Signup failed (${signup.res.status}): ${JSON.stringify(signup.body)}`);
  }

  const signin = await api('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  if (signin.res.status !== 200) {
    throw new Error(`Signin failed (${signin.res.status}): ${JSON.stringify(signin.body)}`);
  }
  const cookie = extractRefreshCookie(signin.res);
  if (!cookie) {
    throw new Error('Missing refreshToken cookie on signin');
  }

  const refresh = await api('/api/v1/auth/refresh', {
    method: 'POST',
    headers: { Cookie: cookie },
    body: JSON.stringify({}),
  });
  if (refresh.res.status !== 200 || !refresh.body?.data?.accessToken) {
    throw new Error(`Refresh failed (${refresh.res.status}): ${JSON.stringify(refresh.body)}`);
  }
  const token = refresh.body.data.accessToken;

  const me = await api('/api/v1/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (me.res.status !== 200 || me.body?.data?.user?.email !== email) {
    throw new Error(`/auth/me failed: ${JSON.stringify(me.body)}`);
  }

  const org = await api('/api/v1/organizations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: `CI Smoke Org ${RUN_ID}` }),
  });
  if (org.res.status !== 201) {
    throw new Error(`Create org failed: ${JSON.stringify(org.body)}`);
  }
  const orgId = org.body.data.id;

  const board = await api('/api/v1/boards', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ organizationId: orgId, name: 'CI Smoke Board' }),
  });
  if (board.res.status !== 201) {
    throw new Error(`Create board failed: ${JSON.stringify(board.body)}`);
  }
  const boardId = board.body.data.id;

  await new Promise((resolve, reject) => {
    const socket = io(BASE_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
      rejectUnauthorized: false,
      timeout: 5000,
    });
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error('Socket.IO handshake timed out'));
    }, 6000);
    socket.once('connect', () => {
      socket.emit('board:join', { boardId }, (ack) => {
        clearTimeout(timer);
        socket.disconnect();
        if (!ack?.ok) {
          reject(new Error(`Socket board:join failed: ${JSON.stringify(ack)}`));
          return;
        }
        resolve();
      });
    });
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      socket.disconnect();
      reject(new Error(`Socket connect_error: ${err.message}`));
    });
  });

  console.log('Container smoke test passed:', { BASE_URL, boardId });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
