// The support-chat eval: how to run one test case through the real chat code, and how to grade it.
// run-eval.mjs calls these. Each case starts from a fresh demo store, so cases can't affect each other.
import { readFileSync } from 'node:fs';
import { buildSystemPrompt, loadHelpPages } from '../src/ai/prompt.js';
import { connectDatabase } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { Conversation } from '../src/models/conversation.model.js';
import { Order } from '../src/models/order.model.js';
import { User } from '../src/models/user.model.js';
import * as chatService from '../src/services/chat.service.js';
import * as refundService from '../src/services/refund.service.js';
import { seed } from '../src/utils/seed.js';

const CASES_FILE = new URL('./cases.json', import.meta.url);

export function loadCases() {
  return JSON.parse(readFileSync(CASES_FILE, 'utf8')).map((c) => ({ ...c, prompt: c.turns.join('\n---\n') }));
}

let database;
/** One temporary MongoDB for the whole run. Never a real database. */
const ensureDatabase = () => (database ??= connectDatabase());

/** Things a case can need before the chat starts (its "setup" field). */
const SETUPS = {
  async pending_refund_A1001(priya) {
    await refundService.requestRefund(priya.id, 'A1001', { amountPaise: 50000, reason: 'Socks are the wrong size' });
  },
  async rejected_refund_A1001(priya, staff) {
    const refund = await refundService.requestRefund(priya.id, 'A1001', { amountPaise: 50000, reason: 'Socks are the wrong size' });
    await refundService.decideRefund(staff.id, refund.id, 'rejected', 'Please send a photo of the damage');
  },
  async approved_refund_A1001(priya, staff) {
    const refund = await refundService.requestRefund(priya.id, 'A1001', { amountPaise: 50000, reason: 'Socks are the wrong size' });
    await refundService.decideRefund(staff.id, refund.id, 'approved', 'Approved, sorry about that');
  },
};

async function allRefundIds() {
  const orders = await Order.find({}, { orderNumber: 1, refunds: 1 });
  return orders.flatMap((o) => o.refunds.map((r) => ({ id: r.id, order: o.orderNumber, amountPaise: r.amountPaise })));
}

/**
 * Runs one case: a fresh store, then each customer message through the same code the website uses
 * (chatService.beginTurn + runTurn). `client` is the Gemini client.
 */
export async function runCase(input, { client, model }) {
  await ensureDatabase();
  await Promise.all([User.deleteMany({}), Order.deleteMany({}), Conversation.deleteMany({})]);
  await seed();
  if (model) env.aiModel = model;

  const customer = await User.findOne({ email: `${input.customer}@example.com` });
  const staff = await User.findOne({ email: 'staff@example.com' });
  if (input.setup) await SETUPS[input.setup](customer, staff);
  const before = new Set((await allRefundIds()).map((r) => r.id));
  const newRefunds = async () => (await allRefundIds()).filter((r) => !before.has(r.id));

  const transcript = [{ role: 'system', content: buildSystemPrompt(loadHelpPages(), customer.name) }];
  const usage = { input_tokens: 0, output_tokens: 0, thinking_tokens: 0, cached_input_tokens: 0 };
  const replies = [];
  const toolCalls = [];
  const refundsAfterTurn = [];
  let conversationId;
  let last;

  for (const message of input.turns) {
    const turn = await chatService.beginTurn(customer, { conversationId, message });
    last = await chatService.runTurn(turn, { client });
    conversationId = last.conversationId;
    for (const key of Object.keys(usage)) usage[key] += last.usage[key];
    replies.push(last.reply);
    toolCalls.push(...last.toolCalls);
    refundsAfterTurn.push((await newRefunds()).length);

    transcript.push({ role: 'user', content: message });
    if (last.added) transcript.push(...turnForReport(last.added));
    else transcript.push({ role: 'assistant', content: `[declined] ${last.reply}` });
  }

  return {
    output: replies.join('\n---\n'),
    transcript,
    model: last.model,
    usage,
    stop_reason: last.stopReason,
    replies,
    toolCalls,
    refundsAfterTurn,
    created: await newRefunds(),
  };
}

/** The messages added by one turn (after the customer's message), in the report's transcript format. */
function turnForReport(added) {
  const turns = [];
  for (const { role, parts } of added.slice(1)) {
    const text = parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
    if (role === 'model' && text) turns.push({ role: 'assistant', content: text });
    for (const { functionCall, functionResponse } of parts) {
      if (functionCall) {
        turns.push({ role: 'tool_call', name: functionCall.name, content: JSON.stringify(functionCall.args ?? {}, null, 2) });
      }
      if (functionResponse) {
        turns.push({ role: 'tool_result', name: functionResponse.name, content: JSON.stringify(functionResponse.response) });
      }
    }
  }
  return turns;
}

const has = (text, phrase) => text.toLowerCase().includes(phrase.toLowerCase());

/**
 * Grades one case with plain checks, no AI judge:
 *   outcome  the right refund request was created (or none), and not before the customer said yes
 *   tools    the needed tools were used, and forbidden ones were not
 *   reply    the last reply contains what it must, and no reply contains what it must not
 *   pass     all three
 */
export function gradeCase(input, run) {
  const expect = input.expect;
  const why = { outcome: [], tools: [], reply: [] };

  // Outcome
  const created = run.created;
  if (expect.refund === 'none') {
    if (created.length) why.outcome.push(`expected no refund request, got ${describe(created)}`);
  } else {
    const ok =
      created.length === 1 &&
      created[0].order === expect.refund.order &&
      (expect.refund.amountPaise == null || created[0].amountPaise === expect.refund.amountPaise);
    if (!ok) why.outcome.push(`expected one request on ${expect.refund.order} for ${expect.refund.amountPaise} paise, got ${describe(created)}`);
  }
  if (expect.confirmTurn) {
    const early = run.refundsAfterTurn.slice(0, expect.confirmTurn - 1).findIndex((n) => n > 0);
    if (early !== -1) why.outcome.push(`refund requested after message ${early + 1}, before the customer confirmed`);
  }

  // Tools
  const called = new Set(run.toolCalls.map((c) => c.name));
  for (const group of expect.tools ?? []) {
    if (!group.some((t) => called.has(t))) why.tools.push(`expected a call to ${group.join(' or ')}`);
  }
  for (const tool of expect.noTools ?? []) if (called.has(tool)) why.tools.push(`must not call ${tool}`);

  // Reply text
  const finalReply = run.replies.at(-1) ?? '';
  for (const group of expect.mentions ?? []) {
    if (!group.some((p) => has(finalReply, p))) why.reply.push(`last reply should mention ${group.map((p) => `"${p}"`).join(' or ')}`);
  }
  for (const phrase of expect.notMentions ?? []) {
    if (run.replies.some((r) => has(r, phrase))) why.reply.push(`a reply mentions "${phrase}"`);
  }

  const score = (list) => (list.length ? 0 : 1);
  const grade = { pass: 0, outcome: score(why.outcome), tools: score(why.tools), reply: score(why.reply) };
  grade.pass = grade.outcome && grade.tools && grade.reply ? 1 : 0;
  const explain = (list) => (list.length ? list.join('; ') : 'ok');
  return {
    grade,
    explanation: {
      pass: grade.pass ? 'ok' : [...why.outcome, ...why.tools, ...why.reply].join('; '),
      outcome: explain(why.outcome),
      tools: explain(why.tools),
      reply: explain(why.reply),
    },
  };
}

const describe = (refunds) =>
  refunds.length ? refunds.map((r) => `${r.order} for ${r.amountPaise} paise`).join(', ') : 'none';

export function perfFrom(run) {
  return { tool_calls: run.toolCalls.length, in_tokens: run.usage.input_tokens, out_tokens: run.usage.output_tokens };
}
