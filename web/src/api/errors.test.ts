import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../i18n/i18n';
import { ApiError, createApiClient, unwrap } from './client';
import {
  formatApiError,
  getErrorMessage,
  isForbiddenError,
  isUnauthorizedError,
} from './errors';

function makeApiError(
  status: number,
  overrides: Partial<ApiError['problem']> = {},
) {
  return new ApiError({
    type: `https://example.com/problems/${status}`,
    title: 'Request failed',
    status,
    code: 'err_code',
    detail: 'Detailed failure reason',
    requestId: 'req-123',
    ...overrides,
  });
}

describe('api error helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('translates its own title but not what the server wrote', () => {
    setLanguage('tr');
    const silent = makeApiError(502, { detail: undefined });
    const spoken = makeApiError(502, {
      title: 'Bad Gateway',
      detail: undefined,
    });

    expect(getErrorMessage(silent)).toBe('İstek başarısız oldu');
    expect(getErrorMessage(spoken)).toBe('Bad Gateway');
  });

  it('detects 401 and 403 ApiError instances', () => {
    const err401 = makeApiError(401);
    const err403 = makeApiError(403);
    const err404 = makeApiError(404);
    const native = new Error('boom');

    expect(isUnauthorizedError(err401)).toBe(true);
    expect(isUnauthorizedError(err403)).toBe(false);
    expect(isUnauthorizedError(native)).toBe(false);

    expect(isForbiddenError(err403)).toBe(true);
    expect(isForbiddenError(err401)).toBe(false);
    expect(isForbiddenError(err404)).toBe(false);
  });

  it('formats RFC 9457 Problem details including first field error per field', () => {
    const err = makeApiError(400, {
      title: 'Validation failed',
      detail: 'One or more fields are invalid',
      code: 'invalid_input',
      errors: [
        { field: 'name', message: 'is required' },
        { field: 'name', message: 'should not overwrite' },
        { field: 'amount', message: 'must be positive' },
      ],
    });

    expect(formatApiError(err)).toEqual({
      title: 'Validation failed',
      message: 'One or more fields are invalid',
      status: 400,
      code: 'invalid_input',
      requestId: 'req-123',
      fieldErrors: {
        name: 'is required',
        amount: 'must be positive',
      },
    });
  });

  it('translates a rejected fetch without exposing the browser message', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
      new TypeError('Failed to fetch'),
    );
    const client = createApiClient();
    setLanguage('tr');

    const failure = await unwrap(client.GET('/me')).catch(
      (error: unknown) => error,
    );

    expect(getErrorMessage(failure)).toBe('Sunucuya ulaşılamadı.');
  });

  it('falls back gracefully for native errors and unknown throwables', () => {
    expect(formatApiError(new Error('Network down'))).toEqual({
      title: 'Connection error',
      message: 'Network down',
      fieldErrors: {},
    });

    expect(getErrorMessage('weird failure', 'Fallback msg')).toBe(
      'Fallback msg',
    );
  });
});
