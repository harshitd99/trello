import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  reportClientError,
  resetClientErrorReporterForTests,
  type ClientErrorReporterPayload,
} from '../src/utils/errorReporter';

describe('Client error reporter', () => {
  beforeEach(() => {
    resetClientErrorReporterForTests();
  });

  it('sanitizes error payloads and deduplicates repeated bursts', () => {
    const sender = vi.fn(async () => ({ accepted: true }));

    const firstSent = reportClientError(
      {
        error: new TypeError('Unexpected crash'),
        source: 'error-boundary',
        route: '/boards/123',
        componentStack: '  at BoardPage\n  at App  ',
      },
      sender,
    );
    expect(firstSent).toBe(true);
    expect(sender).toHaveBeenCalledTimes(1);
    expect(sender).toHaveBeenCalledWith({
      name: 'TypeError',
      message: 'Unexpected crash',
      source: 'error-boundary',
      route: '/boards/123',
      componentStack: 'at BoardPage\n  at App',
    });

    // Duplicate identical error within dedupe window is suppressed
    const duplicateSent = reportClientError(
      {
        error: new TypeError('Unexpected crash'),
        source: 'error-boundary',
        route: '/boards/123',
      },
      sender,
    );
    expect(duplicateSent).toBe(false);
    expect(sender).toHaveBeenCalledTimes(1);
  });

  it('scrubs JWTs, Bearer tokens, connection URIs, and query strings before sending', () => {
    const sender = vi.fn<(payload: ClientErrorReporterPayload) => Promise<unknown>>(async () => ({
      accepted: true,
    }));
    const jwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MSJ9.sig12345';

    reportClientError(
      {
        error: new Error(
          `Request failed Bearer secretToken99 ${jwt} mongodb://admin:pw123@db.host/app`,
        ),
        source: 'window-error',
        route: '/boards/123?token=leak123',
        componentStack: 'at CardModal authorization: Bearer anotherSecret',
      },
      sender,
    );

    expect(sender).toHaveBeenCalledTimes(1);
    const sent = sender.mock.calls[0]?.[0];
    expect(sent?.route).toBe('/boards/123');
    expect(sent?.message).not.toContain('secretToken99');
    expect(sent?.message).not.toContain(jwt);
    expect(sent?.message).not.toContain('pw123');
    expect(sent?.message).toContain('[REDACTED_JWT]');
    expect(sent?.componentStack).not.toContain('anotherSecret');
  });
});
