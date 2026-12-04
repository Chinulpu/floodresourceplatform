export class ApiError extends Error {
  constructor(message, status, payload) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

export async function api(path, options = {}) {
  const { body, method = 'GET', signal, headers = {}, ...rest } = options;
  const isFormData = body instanceof FormData;
  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'include',
    signal,
    headers: {
      ...(isFormData ? {} : body != null ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: isFormData ? body : body != null ? JSON.stringify(body) : undefined,
    ...rest,
  });

  let payload = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    payload = await response.json().catch(() => null);
  }
  if (!response.ok) {
    throw new ApiError(payload?.error || `Request failed (${response.status})`, response.status, payload);
  }
  return payload;
}

export function subscribeEvents(onEvent) {
  if (typeof EventSource === 'undefined') return () => {};
  const source = new EventSource('/api/events', { withCredentials: true });
  const events = ['notification', 'activity', 'connected'];
  const handlers = events.map((event) => {
    const handler = (message) => {
      let data = null;
      try {
        data = JSON.parse(message.data);
      } catch {
        data = message.data;
      }
      onEvent(event, data);
    };
    source.addEventListener(event, handler);
    return [event, handler];
  });
  return () => {
    handlers.forEach(([event, handler]) => source.removeEventListener(event, handler));
    source.close();
  };
}


