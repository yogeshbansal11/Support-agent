import mongoose from 'mongoose';

const { Schema } = mongoose;

// Refunds are saved INSIDE their order, not in their own collection.
// Why: MongoDB updates one document in a single step that nothing can interrupt ("atomic").
// Keeping the refund in the order lets us check and save in that one step. See refund.service.js.
const refundSchema = new Schema({
  amountPaise: { type: Number, required: true },
  reason: { type: String, required: true },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  requestedAt: { type: Date, default: Date.now },
  // Which staff member approved or rejected it, and when.
  decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  decidedAt: Date,
  decisionNote: String,
});

// Money is saved in paise as whole numbers: 149900 = Rs 1,499. Decimals cause rounding mistakes.
const orderSchema = new Schema({
  orderNumber: { type: String, required: true, unique: true },
  customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  status: { type: String, enum: ['placed', 'shipped', 'delivered', 'cancelled'], required: true },
  totalPaise: { type: Number, required: true },
  refundedPaise: { type: Number, default: 0 }, // total of all APPROVED refunds
  trackingCode: String,
  placedAt: { type: Date, required: true },
  deliveredAt: Date,
  items: [{ _id: false, name: String, quantity: Number, pricePaise: Number }],
  refunds: [refundSchema],
});

// Makes finding a refund, and listing pending ones, fast.
orderSchema.index({ 'refunds._id': 1 });
orderSchema.index({ 'refunds.status': 1 });

export const Order = mongoose.model('Order', orderSchema);
