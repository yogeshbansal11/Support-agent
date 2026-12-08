// Turns database documents into the JSON we send. Only the fields listed here ever leave the
// server, so secrets like passwordHash can't leak by accident.

export const formatUser = (user) => ({
  id: user.id,
  email: user.email,
  name: user.name,
  role: user.role,
});

export const formatOrder = (order) => ({
  orderNumber: order.orderNumber,
  status: order.status,
  totalPaise: order.totalPaise,
  refundedPaise: order.refundedPaise,
  trackingCode: order.trackingCode ?? null,
  placedAt: order.placedAt,
  deliveredAt: order.deliveredAt ?? null,
  items: order.items,
});

export const formatRefund = (refund, order) => ({
  id: refund.id,
  orderNumber: order.orderNumber,
  amountPaise: refund.amountPaise,
  reason: refund.reason,
  status: refund.status,
  requestedAt: refund.requestedAt,
  decidedAt: refund.decidedAt ?? null,
  decisionNote: refund.decisionNote ?? null,
});
