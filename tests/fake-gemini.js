/**
 * A pretend Gemini for tests: it plays back a script of answers and records every request it gets.
 * No API key, no network, same answers every time. Like the real one, it streams: each part of an
 * answer comes in its own chunk, and the last chunk has the finish reason and the token counts.
 *
 * Each step of the script is one answer:
 *   [text('Hi')]                                         a normal answer
 *   [call('get_order', { order_number: 'A1001' })]       the AI asks to use a tool
 *   { parts: [...], finishReason: 'SAFETY' }             any finish reason
 *   { blockReason: 'PROHIBITED_CONTENT' }                the question itself was blocked
 *   { parts: [...], delayMs: 200 }                       a slow answer
 *   { error: new Error('down') }                         the API fails
 */
export function fakeGemini(script) {
  const requests = [];
  const client = {
    models: {
      async generateContentStream(params) {
        requests.push(structuredClone(params));
        const step = script[requests.length - 1];
        if (!step) throw new Error(`The fake Gemini has no answer number ${requests.length}`);
        const { parts = [], finishReason = 'STOP', blockReason, delayMs = 0, error } = Array.isArray(step) ? { parts: step } : step;
        if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
        if (error) throw error;
        return stream({ parts, finishReason, blockReason });
      },
    },
  };
  return { client, requests };
}

const MODEL_VERSION = 'gemini-fake-001';

async function* stream({ parts, finishReason, blockReason }) {
  if (blockReason) {
    yield { promptFeedback: { blockReason }, modelVersion: MODEL_VERSION };
    return;
  }
  for (const part of parts) {
    yield { candidates: [{ content: { role: 'model', parts: [structuredClone(part)] }, index: 0 }], modelVersion: MODEL_VERSION };
  }
  yield {
    candidates: [{ content: { role: 'model', parts: [] }, finishReason, index: 0 }],
    usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 30, totalTokenCount: 150 },
    modelVersion: MODEL_VERSION,
  };
}

export const text = (t) => ({ text: t });

let nextId = 0;
/** A tool call. Gemini puts a "thought signature" on it that must be sent back unchanged. */
export function call(name, args) {
  nextId += 1;
  return { functionCall: { id: `call_${nextId}`, name, ...(args ? { args } : {}) }, thoughtSignature: `sig_${nextId}` };
}

/** The tool results in a request Gemini received (what the AI read back from the tools). */
export function toolResultsIn(request) {
  const last = request.contents.at(-1);
  if (last.role !== 'user') throw new Error('The last message is not tool results');
  return last.parts.map((part) => part.functionResponse);
}
