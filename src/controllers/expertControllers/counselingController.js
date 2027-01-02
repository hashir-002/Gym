import { inbox } from '../../realtime/chat.js';
import mongoose from 'mongoose';
import Conversation from '../../models/Conversation.js';
import Message from '../../models/Message.js';
import { notifyConversation, saveMessage } from '../../realtime/events.js';

export async function getConversations(req, res) {
  return res.json(await inbox(req.user._id, true));
}

export async function approveRequest(req, res) {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) {
    return res.status(400).json({ message: 'Invalid conversation ID.' });
  }
  const conversation = await Conversation.findOneAndUpdate(
    { _id: req.params.id, expert_id: req.user._id },
    { $set: { status: 'approved' } },
    { returnDocument: 'after', projection: { _id: 1, expert_id: 1, user_id: 1, status: 1, createdAt: 1 } }
  );
  if (!conversation) return res.status(404).json({ message: 'Conversation not found.' });
  notifyConversation(req.app.get('io'), conversation, 'conversation:approved', conversation);
  return res.json(conversation);
}

async function findConversation(req) {
  return mongoose.isObjectIdOrHexString(req.params.id) &&
    Conversation.findOne({ _id: req.params.id, expert_id: req.user._id });
}

export async function getMessages(req, res) {
  if (!await findConversation(req)) {
    return res.status(404).json({ message: 'Conversation not found.' });
  }
  const messages = await Message.find({ conversation_id: req.params.id }).sort({ sentAt: 1, _id: 1 });
  return res.json(messages);
}

export async function sendMessage(req, res) {
  const { message } = req.body || {};
  if (typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ message: 'Message cannot be empty.' });
  }
  const conversation = await findConversation(req);
  if (!conversation) {
    return res.status(404).json({ message: 'Conversation not found.' });
  }
  const record = await saveMessage(req.app.get('io'), conversation, req.user._id, message);
  return res.status(201).json(record);
}
