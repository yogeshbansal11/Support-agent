// The AI chat. One customer message = one "turn":
//   1. beginTurn(): check limits, find or start the conversation, lock it.
//   2. runTurn(): send the conversation to Gemini. If Gemini asks for tools (look up an order, request
//      a refund), run them for THIS customer and send the results back. Repeat until Gemini answers.
//   3. Save the new messages and unlock.
import { ApiError, FinishReason, ThinkingLevel } from '@google/genai';
import { buildSystemPrompt, loadHelpPages } from '../ai/prompt.js';
import { TOOL_DEFINITIONS, runTool } from '../ai/tools.js';
import { env } from '../config/env.js';
import { Conversation } from '../models/conversation.model.js';
import { AppError } from '../utils/app-error.js';
import { createRateLimiter } from '../utils/rate-limit.js';

const MAX_CUSTOMER_MESSAGES = 30; // per conversation
const MAX_STEPS_PER_TURN = 8; // Gemini -> tools -> Gemini ... at most this many calls to Gemini per message
const LOCK_MS = 2 * 60 * 1000;
const REFUSAL_REPLY =
  "Sorry, I can't help with that here. For anything else about your orders, I'm happy to help, or you can write to support@example.com.";

// The format `messages` are stored in. Chats saved in another format (the app used Claude before)
// can't be sent to Gemini, so they are treated as not found and the website starts a new chat.
const FORMAT = 'gemini';

// Gemini stopped because of its safety rules: the customer gets a polite "can't help with that".
const DECLINED = new Set([
  FinishReason.SAFETY,
  FinishReason.RECITATION,
  FinishReason.LANGUAGE,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
  FinishReason.ESCALATION,
]);

const THINKING = { low: ThinkingLevel.LOW, medium: ThinkingLevel.MEDIUM, high: ThinkingLevel.HIGH };

// Each AI answer uses up the API's limits, so one customer can't send unlimited messages.
const rateLimit = createRateLimiter({ max: 20, windowMs: 10 * 60 * 1000 });

const helpPages = loadHelpPages();

/** Step 1. Throws an AppError (sent as a normal JSON error) if the message can't be answered now. */
export async function beginTurn(customer, { conversationId, message }) {
  if (!rateLimit(customer.id)) {
    throw new AppError(429, 'too_many_messages', 'You are sending messages very fast. Please wait a few minutes');
  }
  const lockedUntil = new Date(Date.now() + LOCK_MS);

  if (!conversationId) {
    const conversation = await Conversation.create({ customer: customer.id, format: FORMAT, lockedUntil });
    return { conversation, customer, message };
  }

  // Lock it, but only if it is this customer's and not locked already. One step, so two messages
  // sent at the same moment can't both get the lock.
  const mine = { _id: conversationId, customer: customer.id, format: FORMAT };
  const conversation = await Conversation.findOneAndUpdate(
    { ...mine, $or: [{ lockedUntil: null }, { lockedUntil: { $lt: new Date() } }] },
    { lockedUntil },
    { returnDocument: 'after' },
  );
  if (!conversation) {
    // Someone else's conversation looks exactly like one that doesn't exist.
    if (await Conversation.exists(mine)) {
      throw new AppError(409, 'still_answering', 'Please wait for the answer to your last message');
    }
    throw new AppError(404, 'conversation_not_found', 'No such conversation');
  }
  if (conversation.customerMessages >= MAX_CUSTOMER_MESSAGES) {
    await unlock(conversation);
    throw new AppError(422, 'conversation_full', 'This chat is getting long. Please start a new chat');
  }
  return { conversation, customer, message };
}

/**
 * Step 2 and 3. Calls onEvent as things happen, so the website can show them right away:
 *   { type: 'text', text }      a piece of the AI's answer
 *   { type: 'tool', name }      the AI is using a tool (e.g. looking up an order)
 *   { type: 'refusal', text }   the AI declined; show this text instead of the answer
 * Returns a summary of the turn (used by the eval in evals/).
 */
export async function runTurn({ conversation, customer, message }, { client, onEvent = () => {} }) {
  const history = conversation.messages.map((m) => JSON.parse(m));
  const added = [{ role: 'user', parts: [{ text: message }] }];
  const config = {
    systemInstruction: buildSystemPrompt(helpPages, customer.name),
    tools: [{ functionDeclarations: TOOL_DEFINITIONS }],
    thinkingConfig: { thinkingLevel: THINKING[env.aiEffort] },
  };
  const summary = { conversationId: conversation.id, reply: '', toolCalls: [], usage: emptyUsage(), model: null, stopReason: null };
  let sentText = false;
  let saved = false;

  try {
    for (let step = 0; ; step++) {
      if (step === MAX_STEPS_PER_TURN) throw new Error(`No answer after ${MAX_STEPS_PER_TURN} calls to Gemini`);

      const stream = await client.models.generateContentStream({
        model: env.aiModel,
        contents: [...history, ...added],
        config,
      });

      // Every part is kept exactly as it came, in order, and never merged: some carry a "thought
      // signature" that Gemini needs back unchanged next time (even parts with empty text).
      const parts = [];
      let finishReason = null;
      let blocked = false;
      let usage = null;
      let stepHasText = false;
      for await (const chunk of stream) {
        if (chunk.promptFeedback?.blockReason) blocked = true;
        if (chunk.usageMetadata) usage = chunk.usageMetadata; // the last one has the totals
        if (chunk.modelVersion) summary.model = chunk.modelVersion;
        const candidate = chunk.candidates?.[0];
        if (candidate?.finishReason) finishReason = candidate.finishReason;
        for (const part of candidate?.content?.parts ?? []) {
          parts.push(part);
          if (!isVisibleText(part) || !part.text) continue;
          // A blank line between what the AI said before using a tool and what it says after.
          if (!stepHasText && sentText) onEvent({ type: 'text', text: '\n\n' });
          stepHasText = sentText = true;
          onEvent({ type: 'text', text: part.text });
        }
      }
      addUsage(summary.usage, usage);
      summary.stopReason = finishReason;

      if (blocked || DECLINED.has(finishReason)) {
        // Nothing from this turn is saved: the conversation goes on as if this message was never sent.
        onEvent({ type: 'refusal', text: REFUSAL_REPLY });
        summary.reply = REFUSAL_REPLY;
        return summary;
      }
      // Cut off (MAX_TOKENS), a broken tool call, or the stream ended early. A tool call that didn't
      // finish normally is never run. Nothing is saved, so the customer can just try again.
      if (finishReason !== FinishReason.STOP) throw new Error(`Gemini stopped: ${finishReason ?? 'stream ended early'}`);

      const calls = parts.filter((part) => part.functionCall).map((part) => part.functionCall);
      if (calls.length === 0 && !stepHasText) throw new Error('Gemini sent an empty answer');
      added.push({ role: 'model', parts });
      if (calls.length === 0) break;

      // All tool results go back together, in one message, in the order of the calls.
      const results = [];
      for (const call of calls) {
        onEvent({ type: 'tool', name: call.name });
        const result = await runTool(call.name, call.args, customer.id);
        summary.toolCalls.push({ name: call.name, input: call.args ?? {}, isError: result.isError });
        results.push({ functionResponse: { ...(call.id ? { id: call.id } : {}), name: call.name, response: result.response } });
      }
      added.push({ role: 'user', parts: results });
    }

    await Conversation.updateOne(
      { _id: conversation._id },
      {
        $push: { messages: { $each: added.map((m) => JSON.stringify(m)) } },
        $inc: { customerMessages: 1 },
        $set: { lockedUntil: null },
      },
    );
    saved = true;
    // What the customer saw: the text of every step of this turn.
    summary.reply = added
      .filter((m) => m.role === 'model')
      .map(visibleText)
      .filter(Boolean)
      .join('\n\n');
    summary.added = added; // the messages this turn added, as saved
    return summary;
  } finally {
    if (!saved) await unlock(conversation);
  }
}

/** The conversation as the website shows it: who said what, without tool calls and results. */
export async function getConversation(customer, conversationId) {
  const conversation = await Conversation.findOne({ _id: conversationId, customer: customer.id, format: FORMAT });
  if (!conversation) throw new AppError(404, 'conversation_not_found', 'No such conversation');
  const messages = [];
  for (const raw of conversation.messages) {
    const content = JSON.parse(raw);
    if (content.role === 'user') {
      // A user message is either the customer's words or tool results (which aren't shown).
      const text = content.parts.filter((p) => typeof p.text === 'string').map((p) => p.text).join('');
      if (text) messages.push({ role: 'customer', text });
      continue;
    }
    const text = visibleText(content);
    if (!text) continue;
    const last = messages.at(-1);
    if (last?.role === 'assistant') last.text += `\n\n${text}`; // one answer, split by tool calls
    else messages.push({ role: 'assistant', text });
  }
  return { id: conversation.id, messages };
}

/** Explains Gemini API errors in words a customer can read. */
export function describeAiError(err) {
  if (err instanceof ApiError) {
    // A wrong or missing key, or a model name that doesn't exist.
    if (err.status === 401 || err.status === 403 || err.status === 404 || (err.status === 400 && /api key/i.test(err.message))) {
      return 'The AI assistant is not set up yet. Please try again later, or write to support@example.com.';
    }
    // 429: the free tier's limit per minute or per day is used up.
    if (err.status === 429 || err.status >= 500) {
      return 'The AI assistant is very busy right now. Please try again in a minute.';
    }
  }
  return 'Sorry, something went wrong. Please try again.';
}

// Text the customer sees. Thought summaries (thought: true) are the model's notes, not its answer.
const isVisibleText = (part) => typeof part.text === 'string' && !part.thought;
const visibleText = (content) => content.parts.filter(isVisibleText).map((p) => p.text).join('');

async function unlock(conversation) {
  await Conversation.updateOne({ _id: conversation._id }, { $set: { lockedUntil: null } });
}

const emptyUsage = () => ({ input_tokens: 0, output_tokens: 0, thinking_tokens: 0, cached_input_tokens: 0 });

function addUsage(total, usage) {
  if (!usage) return;
  total.input_tokens += usage.promptTokenCount ?? 0;
  // Thinking tokens count as output tokens.
  total.output_tokens += (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0);
  total.thinking_tokens += usage.thoughtsTokenCount ?? 0;
  total.cached_input_tokens += usage.cachedContentTokenCount ?? 0;
}
