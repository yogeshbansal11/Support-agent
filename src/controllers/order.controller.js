import * as orderService from '../services/order.service.js';
import { formatOrder } from '../utils/format.js';

export async function listOrders(req, res) {
  const orders = await orderService.listOrders(req.user.id);
  res.json({ orders: orders.map(formatOrder) });
}

export async function getOrder(req, res) {
  const order = await orderService.getOrder(req.user.id, req.params.orderNumber);
  res.json({ order: formatOrder(order) });
}
