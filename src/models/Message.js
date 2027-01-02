import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema({
  conversation_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation' },
  sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  client_id: String,
  message: String,
  sentAt: Date,
}, { timestamps: { createdAt: true, updatedAt: false } });

messageSchema.index({ conversation_id: 1, sender: 1, sentAt: -1, _id: -1 });
messageSchema.index({ conversation_id: 1, sender: 1, client_id: 1 }, {
  unique: true, partialFilterExpression: { client_id: { $type: 'string' } },
});

export default mongoose.model('Message', messageSchema, 'messages');
