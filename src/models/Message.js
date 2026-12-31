import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema({
  conversation_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation' },
  sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  message: String,
  sentAt: Date,
}, { timestamps: { createdAt: true, updatedAt: false } });

export default mongoose.model('Message', messageSchema, 'messages');
