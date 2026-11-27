import { ApiError, api, buildQuery } from './api';

function mockFetch(response: Partial<Response> & { json?: () => Promise<unknown> }) {
  const fn = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}), ...response });
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe('buildQuery', () => {
  it('omits empty values and encodes the rest', () => {
    expect(buildQuery({ a: 1, b: '', c: undefined, d: null, search: 'R&D 100%' })).toBe('?a=1&search=R%26D+100%25');
    expect(buildQuery({})).toBe('');
  });
});

describe('api client', () => {
  it('calls the FastAPI endpoint with filters and pagination', async () => {
    const fetchMock = mockFetch({ json: async () => ({ items: [] }) });
    await api.articles({ sentiment: 'negative', page: 2, page_size: 20, sort_by: 'confidence', sort_order: 'asc' });
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toBe('/api/articles?sentiment=negative&page=2&page_size=20&sort_by=confidence&sort_order=asc');
  });

  it('encodes article ids in the path', async () => {
    const fetchMock = mockFetch({ json: async () => ({}) });
    await api.article('abc/def');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/articles/abc%2Fdef');
  });

  it('parses the backend error envelope', async () => {
    mockFetch({
      ok: false,
      status: 503,
      json: async () => ({
        error: { code: 'database_unavailable', message: 'Fabric unavailable', details: ['retry later'], request_id: 'r1' },
      }),
    });
    const error = await api.overview({}).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 503, code: 'database_unavailable', message: 'Fabric unavailable', requestId: 'r1' });
  });

  it('handles non-JSON error bodies', async () => {
    mockFetch({ ok: false, status: 502, json: async () => Promise.reject(new Error('not json')) });
    const error = await api.health().catch((e) => e);
    expect(error).toMatchObject({ status: 502, code: 'http_error' });
  });

  it('reports network failures clearly', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const error = await api.filters().catch((e) => e);
    expect(error).toMatchObject({ status: 0, code: 'network_error' });
  });
});
