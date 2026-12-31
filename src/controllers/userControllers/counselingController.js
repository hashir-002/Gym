import mongoose from 'mongoose';
import Conversation from '../../models/Conversation.js';
import Message from '../../models/Message.js';
import { notifyConversation, saveMessage } from '../../realtime/events.js';
import User from '../../models/User.js';

export async function getExperts(req, res) {
  const experts = await User.find({ role: 'expert' }).select('_id name role image_url').lean();
  return res.json(experts);
}

export async function requestConversation(req, res) {
  const { expert_id, message } = req.body || {};
  if (!mongoose.isObjectIdOrHexString(expert_id) || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ message: 'Provide a valid expert ID and message.' });
  }
  if (!await User.exists({ _id: expert_id, role: 'expert' })) {
    return res.status(404).json({ message: 'Expert not found.' });
  }

  const conversation = await Conversation.create({ user_id: req.user._id, expert_id });
  let firstMessage;
  try {
    firstMessage = await Message.create({
      conversation_id: conversation._id,
      sender: req.user._id,
      message: message.trim(),
      sentAt: new Date(),
    });
  } catch (error) {
    await conversation.deleteOne();
    throw error;
  }
  const io = req.app.get('io');
  notifyConversation(io, conversation, 'conversation:requested', conversation);
  notifyConversation(io, conversation, 'message:new', firstMessage);
  return res.status(201).json({ conversation, message: firstMessage });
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
  const conversations = await Conversation.find({ user_id: req.user._id }).sort({ createdAt: -1 });
  return res.json(conversations);
}
