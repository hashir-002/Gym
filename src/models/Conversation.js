import mongoose from 'mongoose';

const conversationSchema = new mongoose.Schema({
  status: { type: String, enum: ['requested', 'approved'], default: 'requested' },
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  expert_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: { createdAt: true, updatedAt: false } });

export default mongoose.model('Conversation', conversationSchema, 'conversations');
