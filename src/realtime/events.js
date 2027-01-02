import Message from '../models/Message.js';

export function notifyUser(req, event, data) {
  req.app.get('io')?.to(`user:${req.user._id}`).emit(event, data);
}

export function notifyConversation(io, conversation, event, data) {
  io?.to([`user:${conversation.user_id}`, `user:${conversation.expert_id}`]).emit(event, data);
}

export async function saveMessage(io, conversation, sender, message, clientId, beforeEmit) {
  const identity = { conversation_id: conversation._id, sender };
  if (typeof clientId === 'string' && clientId.length && clientId.length <= 100) {
    identity.client_id = clientId;
  }
  let record;
  try {
    record = await Message.create({ ...identity, message: message.trim(), sentAt: new Date() });
  } catch (error) {
    if (error.code !== 11000 || !identity.client_id) throw error;
    const previous = await Message.findOne(identity);
    if (!previous) throw error;
    // A concurrent retry may have saved the first message before the caller
    // that created the conversation. Only the creator announces the request.
    beforeEmit?.();
    return previous;
  }
  beforeEmit?.();
  notifyConversation(io, conversation, 'message:new', record);
  return record;
}
