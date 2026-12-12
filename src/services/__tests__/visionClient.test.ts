import { AiProxyError, callVisionProxy } from '../visionClient';

function mockFetchStatus(status: number, body = '{"error":"x"}') {
  global.fetch = jest.fn().mockResolvedValue({
    ok: false,
    status,
    text: () => Promise.resolve(body),
  }) as unknown as typeof fetch;
}

describe('callVisionProxy error messages', () => {
  it('gives a rate-limit message on 429 and keeps the raw detail', async () => {
    mockFetchStatus(429, '{"error":"Rate limit exceeded, try again later"}');
    const err = (await callVisionProxy('abc', 'prompt').catch(e => e)) as AiProxyError;
    expect(err).toBeInstanceOf(AiProxyError);
    expect(err.message).toBe('Too many checks right now. Try again in a few minutes.');
    expect(err.status).toBe(429);
    expect(err.detail).toContain('Rate limit exceeded');
  });

  it('gives an unavailable message on 5xx', async () => {
    mockFetchStatus(502);
    const err = (await callVisionProxy('abc', 'prompt').catch(e => e)) as AiProxyError;
    expect(err.message).toBe('The analysis service is unavailable right now. Try again shortly.');
  });

  it('asks the user to check their connection when the request never completes', async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed')) as unknown as typeof fetch;
    const err = await callVisionProxy('abc', 'prompt').catch(e => e) as Error;
    expect(err.message).toBe('Check your connection and try again.');
  });

  it('falls back to a generic message for other statuses', async () => {
    mockFetchStatus(401);
    const err = (await callVisionProxy('abc', 'prompt').catch(e => e)) as AiProxyError;
    expect(err.message).toBe('Analysis failed. Try again.');
  });
});
