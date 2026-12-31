import mongoose from 'mongoose';

const recommenderSchema = new mongoose.Schema({
  mobile_number: String,
  upi_id: String,
  referral_code: String,
  referral_email_accepted_at: Date,
  is_approved: Boolean,
  dues: Number,
  coins: { type: Number, validate: Number.isInteger },
  email: String,
}, { timestamps: { createdAt: true, updatedAt: false } });

// Pending records can have an absent, null or empty code.
recommenderSchema.index({ referral_code: 1 }, {
  name: 'unique_assigned_referral_code',
  unique: true,
  partialFilterExpression: { referral_code: { $gt: '' } },
});

export default mongoose.model('Recommender', recommenderSchema, 'recommenders');
