// Talking to the API. The login cookie is sent by the browser automatically.

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function errorFrom(res) {
  const data = await res.json().catch(() => ({}));
  return new ApiError(res.status, data.error?.code, data.error?.message ?? 'Something went wrong. Please try again.');
}

/** A normal request. Returns the JSON answer, or throws an ApiError. */
export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw await errorFrom(res);
  return res.status === 204 ? null : res.json();
}

/**
 * Sends a chat message. The answer arrives bit by bit: onEvent is called for each event
 * ({ type: 'start' | 'text' | 'tool' | 'refusal' | 'error' | 'done', ... }), one per line.
 */
export async function sendChatMessage(body, onEvent) {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await errorFrom(res);

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split('\n');
    buffer = lines.pop(); // the last line may be incomplete
    for (const line of lines) if (line.trim()) onEvent(JSON.parse(line));
  }
  if (buffer.trim()) onEvent(JSON.parse(buffer));
}

/** 149900 paise -> "Rs 1,499" */
export const rupees = (paise) =>
  `Rs ${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

export const dateTime = (iso) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
