import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Conversation from '../models/Conversation.js';
import { readChat, requestChat } from './chat.js';
import { saveMessage } from './events.js';

function allowedOrigins() {
  const configuredOrigins = process.env.CORS_ORIGIN
    ?.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return configuredOrigins?.length ? configuredOrigins : '*';
}

export function createSocketServer(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins(),
      methods: ['GET', 'POST'],
    },
  });

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token ||
      socket.handshake.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
    try {
      const { sub, exp } = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
      if (!mongoose.isObjectIdOrHexString(sub) || !exp) return next(new Error('Invalid token.'));
      const user = await User.findById(sub).select('role');
      if (!user) return next(new Error('User not found.'));
      socket.data = { userId: user._id, role: user.role, expires: exp * 1000 };
    } catch {
      return next(new Error('Invalid or expired token.'));
    }
    next();
  });

  io.on('connection', (socket) => {
    const { userId, role, expires } = socket.data;
    socket.join(`user:${userId}`);
    let timer;
    function checkExpiry() {
      const remaining = expires - Date.now();
      if (remaining <= 0) return socket.disconnect(true);
      timer = setTimeout(checkExpiry, Math.min(remaining, 2147483647));
    }
    checkExpiry();
    socket.on('disconnect', () => clearTimeout(timer));

    socket.on('message:send', async (data, ack) => {
      const reply = typeof ack === 'function' ? ack : result => {
        if (result.error) socket.emit('message:error', result);
      };
      const { conversation_id, message, expert_id, client_id } = data || {};
      if (!conversation_id && role === 'user') {
        try {
          return reply(await requestChat(io, userId, expert_id, message, client_id));
        } catch {
          return reply({ error: 'Unable to start conversation.' });
        }
      }
      if (!mongoose.isObjectIdOrHexString(conversation_id) || typeof message !== 'string' || !message.trim()) {
        return reply({ error: 'Provide a conversation ID and message.' });
      }
      try {
        const participants = [{ user_id: userId }];
        if (role === 'expert') participants.push({ expert_id: userId });
        const conversation = await Conversation.findOne({ _id: conversation_id, $or: participants });
        if (!conversation) return reply({ error: 'Conversation not found.' });
        const record = await saveMessage(io, conversation, userId, message, client_id);
        reply({ message: record });
      } catch {
        reply({ error: 'Unable to send message.' });
      }
    });

    socket.on('conversation:read', async (data, ack) => {
      if (typeof ack !== 'function') return;
      try {
        ack(await readChat(io, userId, role, data));
      } catch {
        ack({ error: 'Unable to mark conversation read.' });
      }
    });

    socket.emit('socket:ready', {
      socket_id: socket.id,
      connected_at: new Date().toISOString(),
    });
  });

  return io;
}
