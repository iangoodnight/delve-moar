import { HttpStatus } from '@goodnight-dev/http';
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
    mock
      .onGet('/health')
      .reply(HttpStatus.OK, { status: 'ok', version: '0.0.0' });
    const body = await apiClient.get<{ status: string; version: string }>(
      '/health',
    );
    expect(body).toStrictEqual({ status: 'ok', version: '0.0.0' });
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
    expect(apiClient.defaults.baseURL).toBeTypeOf('string');
    expect(apiClient.defaults.baseURL).not.toBe('');
  });

  it('wraps an ErrorResponse envelope into an ApiError with matching fields', async () => {
    const envelope = {
      developerMessage: 'Item not found: flame-tongue',
      errorCode: 'item_not_found',
      moreInfo: 'https://docs.example.com/errors/item_not_found',
      status: HttpStatus.NOT_FOUND,
      userMessage: 'That item could not be found.',
    };
    mock.onGet('/v1/items/flame-tongue').reply(HttpStatus.NOT_FOUND, envelope);

    await expect(apiClient.get('/v1/items/flame-tongue')).rejects.toMatchObject(
      {
        developerMessage: envelope.developerMessage,
        errorCode: 'item_not_found',
        moreInfo: envelope.moreInfo,
        name: 'ApiError',
        status: HttpStatus.NOT_FOUND,
        userMessage: envelope.userMessage,
      },
    );
  });

  it('wraps HTTPValidationError 422 as ApiError with errorCode "validation_error"', async () => {
    mock.onGet('/v1/items/bad').reply(HttpStatus.UNPROCESSABLE_CONTENT, {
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
    const wrapped = caught as ApiError;
    expect(wrapped.status).toBe(HttpStatus.UNPROCESSABLE_CONTENT);
    expect(wrapped.errorCode).toBe('validation_error');
    expect(wrapped.developerMessage).toContain('query.namespace');
    expect(wrapped.developerMessage).toContain('field required');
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
    const wrapped = caught as ApiError;
    expect(wrapped.status).toBe(0);
    expect(wrapped.errorCode).toBe('unknown_error');
  });

  it('sets withCredentials so session cookies ride along on API calls', () => {
    expect(apiClient.defaults.withCredentials).toBe(true);
  });

  it('echoes the dm_csrf cookie in X-CSRF-Token on mutating requests', async () => {
    document.cookie = 'dm_csrf=csrf-token-value';
    mock.onPost('/v1/auth/logout').reply(HttpStatus.NO_CONTENT);

    await apiClient.post('/v1/auth/logout');

    expect(mock.history.post[0]?.headers?.['X-CSRF-Token']).toBe(
      'csrf-token-value',
    );
  });

  it('omits X-CSRF-Token when the dm_csrf cookie is absent', async () => {
    mock.onPost('/v1/auth/login').reply(HttpStatus.OK, {});

    await apiClient.post('/v1/auth/login');

    expect(mock.history.post[0]?.headers?.['X-CSRF-Token']).toBeUndefined();
  });

  it('does not attach X-CSRF-Token on non-mutating GET requests', async () => {
    document.cookie = 'dm_csrf=csrf-token-value';
    mock.onGet('/v1/spells').reply(HttpStatus.OK, {});

    await apiClient.get('/v1/spells');

    expect(mock.history.get[0]?.headers?.['X-CSRF-Token']).toBeUndefined();
  });

  it('resolves the body with its ETag for a requestWithEtag call', async () => {
    mock
      .onGet('/v1/campaigns/abc')
      .reply(HttpStatus.OK, { name: 'Barovia' }, { ETag: '"3f2a"' });

    const result = await requestWithEtag<{ name: string }>({
      method: 'get',
      url: '/v1/campaigns/abc',
    });

    expect(result).toStrictEqual({ body: { name: 'Barovia' }, etag: '"3f2a"' });
  });

  it('leaves the etag undefined when the response carries none', async () => {
    mock.onGet('/v1/campaigns/abc').reply(HttpStatus.OK, { name: 'Barovia' });

    const result = await requestWithEtag<{ name: string }>({
      method: 'get',
      url: '/v1/campaigns/abc',
    });

    expect(result.etag).toBeUndefined();
  });

  it('keeps unwrapping plain requests to the bare body', async () => {
    mock
      .onGet('/v1/campaigns/abc')
      .reply(HttpStatus.OK, { name: 'Barovia' }, { ETag: '"3f2a"' });

    await expect(apiClient.get('/v1/campaigns/abc')).resolves.toStrictEqual({
      name: 'Barovia',
    });
  });

  it('still rejects a requestWithEtag failure as an ApiError', async () => {
    mock.onPatch('/v1/campaigns/abc').reply(HttpStatus.PRECONDITION_FAILED, {
      developerMessage: 'If-Match: no listed tag matches.',
      errorCode: 'PRECONDITION_FAILED',
      moreInfo: '',
      status: HttpStatus.PRECONDITION_FAILED,
      userMessage: 'This was changed since you loaded it.',
    });

    await expect(
      requestWithEtag({
        headers: { 'If-Match': '"old"' },
        method: 'patch',
        url: '/v1/campaigns/abc',
      }),
    ).rejects.toMatchObject({
      errorCode: 'PRECONDITION_FAILED',
      status: HttpStatus.PRECONDITION_FAILED,
    });
    expect(mock.history.patch[0]?.headers?.['If-Match']).toBe('"old"');
  });

  it('apiError is an instance of Error', () => {
    const error = new ApiError({
      developerMessage: 'dev',
      envelope: null,
      errorCode: 'boom',
      moreInfo: '',
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      userMessage: 'user',
    });
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('user');
  });
});

function apiError(userMessage: string): ApiError {
  return new ApiError({
    developerMessage: 'dev',
    envelope: null,
    errorCode: 'X',
    moreInfo: '',
    status: HttpStatus.BAD_REQUEST,
    userMessage,
  });
}

describe('getApiErrorMessage', () => {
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
