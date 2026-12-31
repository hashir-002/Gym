import Message from '../models/Message.js';

export function notifyUser(req, event, data) {
  req.app.get('io')?.to(`user:${req.user._id}`).emit(event, data);
}

export function notifyConversation(io, conversation, event, data) {
  io?.to([`user:${conversation.user_id}`, `user:${conversation.expert_id}`]).emit(event, data);
}

export async function saveMessage(io, conversation, sender, message) {
  const record = await Message.create({
    conversation_id: conversation._id,
    sender,
    message: message.trim(),
    sentAt: new Date(),
  });
  notifyConversation(io, conversation, 'message:new', record);
  return record;
}
