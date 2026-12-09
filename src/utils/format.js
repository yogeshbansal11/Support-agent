// Turns database documents into the JSON we send. Only the fields listed here ever leave the
// server, so secrets like passwordHash can't leak by accident.

/** 149900 paise -> "Rs 1,499". 50050 -> "Rs 500.50". */
export const rupees = (paise) =>
  `Rs ${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** A date as the customer sees it, in India time: "2026-12-07". */
export const indiaDate = (date) =>
  date ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(date) : null;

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
