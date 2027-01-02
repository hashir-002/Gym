import mongoose from 'mongoose';
import User from '../models/User.js';
import Conversation from '../models/Conversation.js';
import Message from '../models/Message.js';
import { saveMessage } from './events.js';

const publicFields = '_id name image_url role';
const position = msg => msg ? msg.sentAt.toISOString() + '/' + msg._id : '';

// Fetch only the newest message per sender, not every thread's history.
export async function inbox(userId, expert) {
  const owner = expert ? 'expert_id' : 'user_id';
  const other = expert ? 'user_id' : 'expert_id';
  const rows = await Conversation.find({ [owner]: userId }).sort({createdAt:-1}).lean();
  if (!rows.length) return [];
  const [people, messages] = await Promise.all([
    User.find({ _id: { $in: rows.map(row => row[other]) } }).select(publicFields).lean(),
    Message.aggregate([
      { $match: { conversation_id: { $in: rows.map(row => row._id) } } },
      { $sort: { conversation_id: 1, sender: 1, sentAt: -1, _id: -1 } },
      { $group: { _id: { thread: '$conversation_id', sender: '$sender' }, last: { $first: '$$ROOT' } } },
    ]),
  ]);
  const peers = new Map(people.map(person => [String(person._id), person]));
  const latest = new Map(messages.map(({last}) => [last.conversation_id + '/' + last.sender, last]));
  return rows.map(row => {
    const key = row._id + '/';
    const incoming = latest.get(key + row[other]);
    const outgoing = latest.get(key + userId);
    return {
      _id: row._id, user_id: row.user_id, expert_id: row.expert_id,
      status: row.status, createdAt: row.createdAt, peer: peers.get(String(row[other])),
      last_message: position(incoming) > position(outgoing) ? incoming : outgoing,
      last_incoming: position(incoming),
      read_through: (expert ? row.expert_read_through : row.user_read_through) || '',
    };
  });
}

export async function requestChat(io, userId, expertId, text, clientId) {
  if (!mongoose.isObjectIdOrHexString(expertId) || typeof text !== 'string' || !text.trim()) {
    return { error: 'Provide an expert and a message.', status: 400 };
  }
  const [member, expert] = await Promise.all([
    User.findOne({ _id: userId, role: 'user' }).select(publicFields).lean(),
    User.findOne({ _id: expertId, role: 'expert' }).select(publicFields).lean(),
  ]);
  if (!member || !expert) return { error: 'Account not found.', status: 404 };
  const pair = { user_id: userId, expert_id: expert._id };
  // Reuse pre-existing conversations. The sparse key also handles two devices
  // starting a new chat together without indexing duplicate legacy pairs.
  let conversation = await Conversation.findOne(pair).sort({ createdAt: -1, _id: -1 });
  let created = false;
  if (!conversation) {
    const pair_key = userId + '/' + expert._id;
    try {
      conversation = await Conversation.create({ ...pair, pair_key });
      created = true;
    } catch (error) {
      if (error.code !== 11000) throw error;
      conversation = await Conversation.findOne({ ...pair, pair_key });
      if (!conversation) throw error;
    }
  }
  const summary = {
    _id: conversation._id, ...pair, status: conversation.status, createdAt: conversation.createdAt,
  };
  let record;
  try {
    record = await saveMessage(io, conversation, userId, text, clientId, () => {
      if (!created) return;
      io?.to('user:' + userId).emit('conversation:requested', { ...summary, peer: expert });
      io?.to('user:' + expert._id).emit('conversation:requested', { ...summary, peer: member });
    });
  } catch (error) {
    if (created && !await Message.exists({conversation_id: conversation._id})) await conversation.deleteOne();
    throw error;
  }
  return { conversation: { ...summary, peer: expert }, message: record };
}

export async function readChat(io, userId, role, data) {
  const { conversation_id, message_id } = data || {};
  if (!mongoose.isObjectIdOrHexString(conversation_id) || !mongoose.isObjectIdOrHexString(message_id)) {
    return {error: 'Invalid message.'};
  }
  const expert = role === 'expert';
  const owner = expert ? 'expert_id' : 'user_id';
  const key = expert ? 'expert_read_through' : 'user_read_through';
  const filter = { _id: conversation_id, [owner]: userId };
  const thread = await Conversation.findOne(filter);
  if (!thread) return {error:'Conversation not found.'};
  const incoming = await Message.findOne({
    _id: message_id, conversation_id, sender: expert ? thread.user_id : thread.expert_id,
  });
  if (!incoming) return {error:'Incoming message not found.'};
  // The client can acknowledge a specific incoming message, never future messages.
  const updated = await Conversation.findOneAndUpdate(filter,
    { $max: { [key]: position(incoming) } }, { returnDocument: 'after' });
  if (!updated) return {error:'Conversation not found.'};
  const receipt = { conversation_id, read_through: updated[key] };
  io.to('user:' + userId).emit('conversation:read', receipt);
  return receipt;
}
