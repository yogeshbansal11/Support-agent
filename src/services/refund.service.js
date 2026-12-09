import { Order } from '../models/order.model.js';
import { AppError } from '../utils/app-error.js';
import { formatRefund, rupees } from '../utils/format.js';
import { getOrder } from './order.service.js';

/** Customers can ask for a refund up to this many days after delivery. */
const RETURN_WINDOW_DAYS = 7;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const alreadyPending = () =>
  new AppError(409, 'refund_already_pending', 'This order already has a refund waiting for approval');

/** How much of an order can still be refunded, in paise. */
export const refundablePaise = (order) => order.totalPaise - order.refundedPaise;

/** The last moment a refund can be asked for on a delivered order. */
export const refundDeadline = (order) => new Date(order.deliveredAt.getTime() + RETURN_WINDOW_DAYS * ONE_DAY_MS);

/**
 * The refund rules for one order, in one place. Returns null if the customer can ask for a refund,
 * or the error that explains why not. requestRefund() uses it, and the AI uses it to tell
 * customers what is possible before they ask.
 */
export function whyNotRefundable(order) {
  if (order.status !== 'delivered') {
    return new AppError(422, 'not_delivered', `This order is ${order.status}. Only delivered orders can be refunded`);
  }
  // Without a delivery date we can't check the 7 days, so we say no rather than guess.
  // (Date.now() - undefined is NaN, and NaN > anything is false: the order would always pass.)
  if (!order.deliveredAt) {
    return new AppError(422, 'delivery_date_unknown', 'We do not know when this order was delivered. Please contact support');
  }
  if (Date.now() > refundDeadline(order)) {
    return new AppError(422, 'return_window_closed', `Refunds are only possible within ${RETURN_WINDOW_DAYS} days of delivery`);
  }
  if (order.refunds.some((refund) => refund.status === 'pending')) return alreadyPending();
  if (refundablePaise(order) <= 0) {
    return new AppError(422, 'already_refunded', 'This order has already been fully refunded');
  }
  return null;
}

/**
 * Creates a refund REQUEST. No refund is given until a staff member approves it.
 * Customers use this, and the AI calls this same function, so it follows the same rules.
 */
export async function requestRefund(customerId, orderNumber, { amountPaise, reason }) {
  const order = await getOrder(customerId, orderNumber);

  // Step 1: check the rules, so we can tell the customer exactly what is wrong.
  const problem = whyNotRefundable(order);
  if (problem) throw problem;

  const refundable = refundablePaise(order);
  const amount = amountPaise ?? refundable; // no amount given = everything that is left
  if (amount > refundable) {
    throw new AppError(422, 'amount_too_high', `At most ${rupees(refundable)} can be refunded on this order`);
  }

  // Step 2: save it, but ONLY IF the order has not changed since step 1.
  // Imagine the customer double-clicks. Both requests can pass step 1 at the same moment, because
  // neither has saved yet. So we put the conditions in the update itself. MongoDB checks and saves
  // in one step, so the first request wins, and the second finds nothing to update.
  const updated = await Order.findOneAndUpdate(
    {
      _id: order._id,
      'refunds.status': { $ne: 'pending' }, // still no pending refund
      refundedPaise: order.refundedPaise, // and nothing was refunded in between
    },
    { $push: { refunds: { amountPaise: amount, reason } } },
    { returnDocument: 'after' },
  );
  if (!updated) {
    // Nothing matched. Look again to give the right reason: the customer (and later the AI) reads it.
    const now = await Order.findById(order._id);
    if (now?.refunds.some((refund) => refund.status === 'pending')) throw alreadyPending();
    throw new AppError(409, 'order_changed', 'This order changed while we were saving your request. Please try again');
  }

  const newRefund = updated.refunds[updated.refunds.length - 1];
  return formatRefund(newRefund, updated);
}

/** One customer's refunds, newest first. */
export async function listRefundsForCustomer(customerId) {
  const orders = await Order.find({ customer: customerId, 'refunds.0': { $exists: true } });
  return orders
    .flatMap((order) => order.refunds.map((refund) => formatRefund(refund, order)))
    .sort((a, b) => b.requestedAt - a.requestedAt);
}

/** What staff see: the oldest pending refunds first, with the customer's name. */
export async function listPendingRefunds() {
  const orders = await Order.find({ 'refunds.status': 'pending' }).populate('customer', 'name');
  return orders
    .flatMap((order) =>
      order.refunds
        .filter((refund) => refund.status === 'pending')
        // customer is null if that account was deleted. The refund still needs a decision.
        .map((refund) => ({
          ...formatRefund(refund, order),
          customerName: order.customer?.name ?? null,
          orderTotalPaise: order.totalPaise,
          orderRefundedPaise: order.refundedPaise,
        })),
    )
    .sort((a, b) => a.requestedAt - b.requestedAt);
}

/** Staff approve or reject a refund. decision is 'approved' or 'rejected'. */
export async function decideRefund(staffId, refundId, decision, note) {
  const order = await Order.findOne({ 'refunds._id': refundId });
  if (!order) throw new AppError(404, 'refund_not_found', 'No such refund');
  const amount = order.refunds.id(refundId).amountPaise;

  // Same idea as above: only update if the refund is STILL pending. If two staff members click at
  // the same moment, the second one finds nothing to update, so the money is counted only once.
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, refunds: { $elemMatch: { _id: refundId, status: 'pending' } } },
    {
      // The $ means "the refund that matched in the line above".
      $set: {
        'refunds.$.status': decision,
        'refunds.$.decidedBy': staffId,
        'refunds.$.decidedAt': new Date(),
        'refunds.$.decisionNote': note,
      },
      $inc: { refundedPaise: decision === 'approved' ? amount : 0 },
    },
    { returnDocument: 'after' },
  );
  if (!updated) throw new AppError(409, 'already_decided', 'This refund was already approved or rejected');

  return formatRefund(updated.refunds.id(refundId), updated);
}
