// The tools the AI can use. Each one calls the same service functions as the website.
//
// The most important rule: the customer's id NEVER comes from the AI. runTool() receives it from
// the login, and every tool passes it to the service. So even if a customer tricks the AI into
// asking for order A1004, the search is "order A1004 of THIS customer", and nothing is found.
import { z } from 'zod';
import * as orderService from '../services/order.service.js';
import * as refundService from '../services/refund.service.js';
import { AppError } from '../utils/app-error.js';
import { indiaDate, rupees } from '../utils/format.js';

const orderNumber = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .transform((s) => s.toUpperCase());

// What valid input looks like for each tool. The AI's input is checked against these before a tool
// runs: a tool never runs on input that doesn't match.
const inputSchemas = {
  list_my_orders: z.object({}).strict(),
  get_order: z.object({ order_number: orderNumber }).strict(),
  list_my_refunds: z.object({}).strict(),
  request_refund: z
    .object({
      order_number: orderNumber,
      reason: z.string().trim().min(3).max(500),
      // Rupees, not paise: the AI is less likely to be off by 100x. Whole paise only.
      amount_rupees: z
        .number()
        .positive()
        .max(10_000_000)
        .refine((r) => Math.abs(Math.round(r * 100) - r * 100) < 1e-6, 'must have at most 2 decimals')
        .optional(),
    })
    .strict(),
};

/** What the AI sees: name, when to use each tool, and its input (Gemini "function declarations"). */
export const TOOL_DEFINITIONS = [
  {
    name: 'list_my_orders',
    description:
      "Lists all of this customer's orders, newest first: status, total, dates, tracking code, items, and whether a refund can be asked for. Call this when the customer asks about their orders without giving an order number, or when you need to find out which order they mean.",
  },
  {
    name: 'get_order',
    description:
      "Gets one of this customer's orders by its order number (like A1001): status, total, dates, tracking code, items, its refund requests, and whether a refund can be asked for and up to how much. Call this whenever the customer mentions a specific order number.",
    parametersJsonSchema: {
      type: 'object',
      properties: { order_number: { type: 'string', description: 'The order number, like A1001' } },
      required: ['order_number'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_my_refunds',
    description:
      "Lists this customer's refund requests on all their orders, newest first, with status (pending, approved or rejected) and any note from our team. Call this when the customer asks what happened to a refund.",
  },
  {
    name: 'request_refund',
    description:
      "Sends a refund request for one of this customer's delivered orders to our support team, who approve or reject it. It does not refund any money by itself. Only call this after the customer has said yes, in this conversation, to the order number, the amount and the reason.",
    parametersJsonSchema: {
      type: 'object',
      properties: {
        order_number: { type: 'string', description: 'The order number, like A1001' },
        reason: { type: 'string', description: "What went wrong, in a sentence, based on the customer's words" },
        amount_rupees: {
          type: 'number',
          description:
            'How much to refund, in rupees (for example 500 or 249.50). Leave it out to ask for everything that can still be refunded on the order.',
        },
      },
      required: ['order_number', 'reason'],
      additionalProperties: false,
    },
  },
];

// ----- What the tools return -----

function refundOutlook(order) {
  const problem = refundService.whyNotRefundable(order);
  if (problem) return { can_ask: false, why_not: problem.message };
  const left = refundService.refundablePaise(order);
  return {
    can_ask: true,
    up_to: rupees(left),
    up_to_paise: left,
    ask_by: indiaDate(refundService.refundDeadline(order)),
  };
}

function orderForAi(order) {
  return {
    order_number: order.orderNumber,
    status: order.status,
    total: rupees(order.totalPaise),
    total_paise: order.totalPaise,
    refunded_so_far: rupees(order.refundedPaise),
    tracking_code: order.trackingCode ?? null,
    placed_on: indiaDate(order.placedAt),
    delivered_on: indiaDate(order.deliveredAt),
    items: order.items.map((item) => ({ name: item.name, quantity: item.quantity, price_each: rupees(item.pricePaise) })),
    refund: refundOutlook(order),
    refund_requests: order.refunds.map((refund) => refundForAi(refund, order)),
  };
}

function refundForAi(refund, order) {
  return {
    order_number: order.orderNumber,
    amount: rupees(refund.amountPaise),
    status: refund.status,
    reason: refund.reason,
    requested_on: indiaDate(refund.requestedAt),
    decided_on: indiaDate(refund.decidedAt),
    note_from_our_team: refund.decisionNote ?? null,
  };
}

const run = {
  async list_my_orders(customerId) {
    const orders = await orderService.listOrders(customerId);
    return { orders: orders.map(orderForAi) };
  },

  async get_order(customerId, { order_number }) {
    return { order: orderForAi(await orderService.getOrder(customerId, order_number)) };
  },

  async list_my_refunds(customerId) {
    const refunds = await refundService.listRefundsForCustomer(customerId);
    return {
      refunds: refunds.map((r) => ({
        order_number: r.orderNumber,
        amount: rupees(r.amountPaise),
        status: r.status,
        reason: r.reason,
        requested_on: indiaDate(r.requestedAt),
        decided_on: indiaDate(r.decidedAt),
        note_from_our_team: r.decisionNote,
      })),
    };
  },

  async request_refund(customerId, { order_number, reason, amount_rupees }) {
    const amountPaise = amount_rupees === undefined ? undefined : Math.round(amount_rupees * 100);
    const refund = await refundService.requestRefund(customerId, order_number, { amountPaise, reason });
    return {
      refund_request: {
        order_number: refund.orderNumber,
        amount: rupees(refund.amountPaise),
        status: refund.status,
        message: 'Sent to our team. It is waiting for a person to approve it. No money has been refunded yet.',
      },
    };
  },
};

/**
 * Runs one tool call from the AI for the logged-in customer.
 * Returns { response, isError }: response is what the AI reads back, as { output } or { error }.
 * Expected problems (bad input, order not found, refund not allowed) go back to the AI as an error it can
 * explain to the customer. Anything else is a bug, and is thrown.
 */
export async function runTool(name, input, customerId) {
  const schema = inputSchemas[name];
  if (!schema) return errorResult('unknown_tool', `There is no tool called ${name}`);

  // A tool without inputs may be called with no arguments at all.
  const parsed = schema.safeParse(input ?? {});
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ');
    return errorResult('invalid_input', `${problems}. Input received: ${JSON.stringify(input)}`);
  }

  try {
    return { response: { output: await run[name](customerId, parsed.data) }, isError: false };
  } catch (err) {
    if (err instanceof AppError) return errorResult(err.code, err.message);
    throw err;
  }
}

const errorResult = (code, message) => ({ response: { error: { code, message } }, isError: true });
