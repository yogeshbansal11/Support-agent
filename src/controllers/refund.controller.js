import * as refundService from '../services/refund.service.js';

// ----- Customer -----

export async function requestRefund(req, res) {
  const refund = await refundService.requestRefund(req.user.id, req.params.orderNumber, req.body);
  res.status(201).json({ refund });
}

export async function listMyRefunds(req, res) {
  const refunds = await refundService.listRefundsForCustomer(req.user.id);
  res.json({ refunds });
}

// ----- Staff -----

export async function listPendingRefunds(req, res) {
  const refunds = await refundService.listPendingRefunds();
  res.json({ refunds });
}

export async function approveRefund(req, res) {
  const refund = await refundService.decideRefund(req.user.id, req.params.id, 'approved', req.body.note);
  res.json({ refund });
}

export async function rejectRefund(req, res) {
  const refund = await refundService.decideRefund(req.user.id, req.params.id, 'rejected', req.body.note);
  res.json({ refund });
}
