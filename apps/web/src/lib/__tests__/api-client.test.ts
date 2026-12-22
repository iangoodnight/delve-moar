import MockAdapter from 'axios-mock-adapter';
import { afterEach, describe, expect, expectTypeOf, it } from 'vitest';

import {
  apiClient,
  ApiError,
  getApiErrorMessage,
  requestWithEtag,
} from '../api-client';

describe('apiClient', () => {
  const mock = new MockAdapter(apiClient);

  afterEach(() => {
    mock.reset();
    document.cookie = 'dm_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  });

  it('unwraps response.data on 2xx', async () => {
    mock.onGet('/health').reply(200, { status: 'ok', version: '0.0.0' });
    const body = await apiClient.get<{ status: string; version: string }>(
      '/health',
    );
    expect(body).toEqual({ status: 'ok', version: '0.0.0' });
  });

  it('types unwrapped get<T> as Promise<T>, not Promise<AxiosResponse<T>>', () => {
    // Regression net for the axios.d.ts augmentation. If axios's original
    // overload wins again, this assertion fails at compile time. Uses
    // `declare` so the type is checked without firing an HTTP request.
    type Resolved = Awaited<ReturnType<typeof apiClient.get<{ x: number }>>>;
    expectTypeOf<Resolved>().toEqualTypeOf<{ x: number }>();
  });

  it('uses env.API_URL as baseURL', () => {
    // env.API_URL is resolved at import time from VITE_APP_API_URL.
    // We only assert the client exposes a non-empty string, to avoid coupling
    // the test to a specific env value.
    expect(typeof apiClient.defaults.baseURL).toBe('string');
    expect(apiClient.defaults.baseURL).not.toBe('');
  });

  it('wraps an ErrorResponse envelope into an ApiError with matching fields', async () => {
    const envelope = {
      developerMessage: 'Item not found: flame-tongue',
      errorCode: 'item_not_found',
      moreInfo: 'https://docs.example.com/errors/item_not_found',
      status: 404,
      userMessage: 'That item could not be found.',
    };
    mock.onGet('/v1/items/flame-tongue').reply(404, envelope);

    await expect(apiClient.get('/v1/items/flame-tongue')).rejects.toMatchObject(
      {
        developerMessage: envelope.developerMessage,
        errorCode: 'item_not_found',
        moreInfo: envelope.moreInfo,
        name: 'ApiError',
        status: 404,
        userMessage: envelope.userMessage,
      },
    );
  });

  it('wraps HTTPValidationError 422 as ApiError with errorCode "validation_error"', async () => {
    mock.onGet('/v1/items/bad').reply(422, {
      detail: [
        {
          loc: ['query', 'namespace'],
          msg: 'field required',
          type: 'value_error.missing',
        },
      ],
    });

    let caught: unknown;
    try {
      await apiClient.get('/v1/items/bad');
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ApiError);
    const error = caught as ApiError;
    expect(error.status).toBe(422);
    expect(error.errorCode).toBe('validation_error');
    expect(error.developerMessage).toContain('query.namespace');
    expect(error.developerMessage).toContain('field required');
  });

  it('wraps network errors as ApiError with status 0 and errorCode "unknown_error"', async () => {
    mock.onGet('/v1/items/x').networkError();

    let caught: unknown;
    try {
      await apiClient.get('/v1/items/x');
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ApiError);
    const error = caught as ApiError;
    expect(error.status).toBe(0);
    expect(error.errorCode).toBe('unknown_error');
  });

  it('sets withCredentials so session cookies ride along on API calls', () => {
    expect(apiClient.defaults.withCredentials).toBe(true);
  });

  it('echoes the dm_csrf cookie in X-CSRF-Token on mutating requests', async () => {
    document.cookie = 'dm_csrf=csrf-token-value';
    mock.onPost('/v1/auth/logout').reply(204);

    await apiClient.post('/v1/auth/logout');

    expect(mock.history.post[0]?.headers?.['X-CSRF-Token']).toBe(
      'csrf-token-value',
    );
  });

  it('omits X-CSRF-Token when the dm_csrf cookie is absent', async () => {
    mock.onPost('/v1/auth/login').reply(200, {});

    await apiClient.post('/v1/auth/login');

    expect(mock.history.post[0]?.headers?.['X-CSRF-Token']).toBeUndefined();
  });

  it('does not attach X-CSRF-Token on non-mutating GET requests', async () => {
    document.cookie = 'dm_csrf=csrf-token-value';
    mock.onGet('/v1/spells').reply(200, {});

    await apiClient.get('/v1/spells');

    expect(mock.history.get[0]?.headers?.['X-CSRF-Token']).toBeUndefined();
  });

  it('resolves the body with its ETag for a requestWithEtag call', async () => {
    mock
      .onGet('/v1/campaigns/abc')
      .reply(200, { name: 'Barovia' }, { ETag: '"3f2a"' });

    const result = await requestWithEtag<{ name: string }>({
      method: 'get',
      url: '/v1/campaigns/abc',
    });

    expect(result).toEqual({ body: { name: 'Barovia' }, etag: '"3f2a"' });
  });

  it('leaves the etag undefined when the response carries none', async () => {
    mock.onGet('/v1/campaigns/abc').reply(200, { name: 'Barovia' });

    const result = await requestWithEtag<{ name: string }>({
      method: 'get',
      url: '/v1/campaigns/abc',
    });

    expect(result.etag).toBeUndefined();
  });

  it('keeps unwrapping plain requests to the bare body', async () => {
    mock
      .onGet('/v1/campaigns/abc')
      .reply(200, { name: 'Barovia' }, { ETag: '"3f2a"' });

    await expect(apiClient.get('/v1/campaigns/abc')).resolves.toEqual({
      name: 'Barovia',
    });
  });

  it('still rejects a requestWithEtag failure as an ApiError', async () => {
    mock.onPatch('/v1/campaigns/abc').reply(412, {
      developerMessage: 'If-Match: no listed tag matches.',
      errorCode: 'PRECONDITION_FAILED',
      moreInfo: '',
      status: 412,
      userMessage: 'This was changed since you loaded it.',
    });

    await expect(
      requestWithEtag({
        headers: { 'If-Match': '"old"' },
        method: 'patch',
        url: '/v1/campaigns/abc',
      }),
    ).rejects.toMatchObject({ errorCode: 'PRECONDITION_FAILED', status: 412 });
    expect(mock.history.patch[0]?.headers?.['If-Match']).toBe('"old"');
  });

  it('ApiError is an instance of Error', () => {
    const error = new ApiError({
      developerMessage: 'dev',
      envelope: null,
      errorCode: 'boom',
      moreInfo: '',
      status: 500,
      userMessage: 'user',
    });
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('user');
  });
});

describe('getApiErrorMessage', () => {
  function apiError(userMessage: string): ApiError {
    return new ApiError({
      developerMessage: 'dev',
      envelope: null,
      errorCode: 'X',
      moreInfo: '',
      status: 400,
      userMessage,
    });
  }

  it("returns the ApiError's userMessage", () => {
    expect(getApiErrorMessage(apiError('Bad credentials.'))).toBe(
      'Bad credentials.',
    );
  });

  it('falls back for a non-ApiError', () => {
    expect(getApiErrorMessage(new Error('boom'))).toBe(
      'Something went wrong. Please try again.',
    );
  });

  it('falls back when the userMessage is empty', () => {
    expect(getApiErrorMessage(apiError(''))).toBe(
      'Something went wrong. Please try again.',
    );
  });
});
