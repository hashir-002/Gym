import mongoose from 'mongoose';

const subscriptionSchema = new mongoose.Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  plan: String,
  amount: Number,
  referal_coupon: String,
  transaction_reference_number: String,
  start_date: Date,
  end_date: Date,
  is_active: Boolean,
}, { timestamps: { createdAt: true, updatedAt: false } });

export default mongoose.model('Subscription', subscriptionSchema, 'subscription');
