import { Order } from '../models/order.model.js';
import { AppError } from '../utils/app-error.js';

export async function listOrders(customerId) {
  return Order.find({ customer: customerId }).sort({ placedAt: -1 });
}

/**
 * Finds one order of one customer.
 *
 * The customer's id is part of the search, so it is impossible to get someone else's order.
 * This matters even more when the AI uses this function: a customer could trick the AI into
 * asking for another person's order, but customerId always comes from the login, not the AI.
 */
export async function getOrder(customerId, orderNumber) {
  const order = await Order.findOne({ orderNumber, customer: customerId });
  if (!order) throw new AppError(404, 'order_not_found', `You have no order ${orderNumber}`);
  return order;
}
