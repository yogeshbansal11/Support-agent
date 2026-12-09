import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';
import * as chatService from '../services/chat.service.js';
import { AppError } from '../utils/app-error.js';

/**
 * The Gemini client. Tests put a fake one in app.locals.ai; otherwise one is made on first use,
 * with the key from GEMINI_API_KEY. null means there is no key.
 */
function aiClient(app) {
  if (app.locals.ai === undefined) {
    app.locals.ai = env.geminiApiKey
      ? new GoogleGenAI({
          apiKey: env.geminiApiKey,
          // When the API is busy, the SDK tries again by itself. Keep it short: a customer is waiting.
          httpOptions: { retryOptions: { attempts: 3, maxDelay: 4 } },
        })
      : null;
  }
  return app.locals.ai;
}

/**
 * The customer sends a message; the answer is streamed back as it is written.
 * The response is "NDJSON": one JSON event per line (see runTurn in chat.service.js for the events).
 */
export async function sendMessage(req, res) {
  const client = aiClient(req.app);
  if (!client) {
    throw new AppError(503, 'ai_not_configured', 'The AI assistant is not set up yet. Please write to support@example.com');
  }
  // Problems found here (too many messages, chat busy...) become a normal JSON error response.
  const turn = await chatService.beginTurn(req.user, req.body);

  res.status(200).set({
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Accel-Buffering': 'no', // tell proxies not to hold the stream back
  });
  res.flushHeaders();
  const send = (event) => res.write(`${JSON.stringify(event)}\n`);

  send({ type: 'start', conversationId: turn.conversation.id });
  try {
    await chatService.runTurn(turn, { client, onEvent: send });
    send({ type: 'done' });
  } catch (err) {
    // The answer has already started, so the error can only be another event.
    console.error(err);
    send({ type: 'error', message: chatService.describeAiError(err) });
  } finally {
    res.end();
  }
}

export async function getConversation(req, res) {
  res.json({ conversation: await chatService.getConversation(req.user, req.params.id) });
}
