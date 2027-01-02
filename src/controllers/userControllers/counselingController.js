import mongoose from 'mongoose';
import Conversation from '../../models/Conversation.js';
import Message from '../../models/Message.js';
import { inbox, requestChat } from '../../realtime/chat.js';
import { saveMessage } from '../../realtime/events.js';
import User from '../../models/User.js';

export async function getExperts(req, res) {
  const experts = await User.find({ role: 'expert' }).select('_id name role image_url').lean();
  return res.json(experts);
}

export async function requestConversation(req, res) {
  const {expert_id, message, client_id} = req.body || {};
  const result = await requestChat(req.app.get('io'), req.user._id, expert_id, message, client_id);
  if (result.error) return res.status(result.status).json({ message: result.error });
  return res.status(201).json(result);
}

async function findConversation(req) {
  return mongoose.isObjectIdOrHexString(req.params.id) &&
    Conversation.findOne({ _id: req.params.id, user_id: req.user._id });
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

export async function getMessages(req, res) {
  if (!await findConversation(req)) {
    return res.status(404).json({ message: 'Conversation not found.' });
  }
  const messages = await Message.find({ conversation_id: req.params.id }).sort({ sentAt: 1, _id: 1 });
  return res.json(messages);
}

export async function getConversations(req, res) {
  return res.json(await inbox(req.user._id, false));
}
