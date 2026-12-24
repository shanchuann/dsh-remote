import { ApiError, isApiError } from './errors';

/** The deadline includes headers and the entire body, even on a half-open link. */
export async function fetchText(
  fetchImpl: typeof fetch, url: string, init: RequestInit, timeoutMs: number,
  onResponse?: (response: Response) => void,
): Promise<{ response: Response; text: string }> {
  const external = init.signal;
  if (external?.aborted) throw new ApiError(0, 'aborted', '请求已取消');
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onExternalAbort: (() => void) | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new ApiError(0, 'timeout', '请求超时'));
      controller.abort();
    }, timeoutMs);
    // A caller can cancel a pending restore; reject immediately even when the
    // underlying fetch ignores its signal and the socket is still half-open.
    if (external) {
      onExternalAbort = () => {
        reject(new ApiError(0, 'aborted', '请求已取消'));
        controller.abort();
      };
      external.addEventListener('abort', onExternalAbort, { once: true });
    }
  });
  try {
    return await Promise.race([
      (async () => {
        const response = await fetchImpl(url, { ...init, signal: controller.signal });
        onResponse?.(response);
        return { response, text: await response.text() };
      })(),
      deadline,
    ]);
  } catch (error) {
    controller.abort();
    if (isApiError(error)) throw error;
    if (external?.aborted) throw new ApiError(0, 'aborted', '请求已取消');
    throw new ApiError(0, 'network', '网络请求失败', error);
  } finally {
    clearTimeout(timer);
    if (external && onExternalAbort) external.removeEventListener('abort', onExternalAbort);
  }
}
