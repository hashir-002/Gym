import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import client from '../node_modules/socket.io/client-dist/socket.io.js';
import { createSocketServer } from '../src/realtime/socket.js';
import userRoutes from '../src/routes/userRoutes/counselingRoutes.js';
import expertRoutes from '../src/routes/expertRoutes/counselingRoutes.js';
import exerciseRoutes from '../src/routes/userRoutes/exerciseRoutes.js';

test('private updates and two-way counseling over HTTP and Socket.IO', { timeout: 10000 }, async t => {
  process.env.JWT_SECRET = 'local-test-secret';
  const { User, Conversation, Message, WorkoutDay } = mongoose.models;
  const user = new User({ role: 'user' });
  const expert = new User({ role: 'expert' });
  const other = new User({ role: 'user' });
  const users = [user, expert, other];
  t.mock.method(User.collection, 'findOne', async q => users.find(u =>
    u._id.equals(q._id) && (!q.role || u.role === q.role))?.toObject());
  let conversation;
  t.mock.method(Conversation.collection, 'insertOne', async doc => {
    conversation = doc;
    return { insertedId: doc._id };
  });
  t.mock.method(Conversation.collection, 'findOne', async q => {
    if (!conversation) return null;
    const allowed = (q.$or || [q]).some(p =>
      user._id.equals(p.user_id) || expert._id.equals(p.expert_id));
    return allowed && conversation._id.equals(q._id) ? conversation : null;
  });
  t.mock.method(Conversation.collection, 'findOneAndUpdate', async (q, update) => {
    assert(expert._id.equals(q.expert_id));
    return Object.assign(conversation, update.$set);
  });
  for (const model of [Message, WorkoutDay]) {
    t.mock.method(model.collection, 'insertOne', async doc => ({ insertedId: doc._id }));
  }

  const app = express().use(express.json()).use('/user', userRoutes, exerciseRoutes).use('/expert', expertRoutes);
  const server = app.listen(0, '127.0.0.1');
  const io = createSocketServer(server);
  app.set('io', io);
  t.after(() => io.close());
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  const token = u => jwt.sign({ sub: u.id }, process.env.JWT_SECRET, { expiresIn: '1h' });
  function connect(auth) {
    const socket = client(url, { auth, transports: ['websocket'], reconnection: false, forceNew: true });
    t.after(() => socket.close());
    return socket;
  }
  const [error] = await once(connect({ token: 'bad' }), 'connect_error');
  assert.match(error.message, /token/i);
  const sockets = users.map(u => connect({ token: token(u) }));
  await Promise.all(sockets.map(s => once(s, 'socket:ready')));
  const [a, b, outsider] = sockets;
  const leaked = [];
  outsider.onAny(event => leaked.push(event));
  b.on('workout-day:created', () => leaked.push('workout'));

  async function write(path, body, actor = user, method = 'POST') {
    const res = await fetch(url + path, {
      method, body: JSON.stringify(body),
      headers: { Authorization: 'Bearer ' + token(actor), 'Content-Type': 'application/json' },
    });
    assert(res.ok, await res.text());
  }
  const workout = once(a, 'workout-day:created');
  await write('/user/create-workout-days', { name: 'Legs', weekday: 'monday' });
  assert.equal((await workout)[0].user_id, user.id);
  const request = once(b, 'conversation:requested');
  const first = once(b, 'message:new');
  await write('/user/request-conversation', { expert_id: expert.id, message: 'Hello' });
  const [{ _id: conversation_id }] = await request;
  assert.equal((await first)[0].message, 'Hello');
  const approval = once(a, 'conversation:approved');
  await write('/expert/approve-requests/' + conversation_id, {}, expert, 'PATCH');
  assert.equal((await approval)[0].status, 'approved');
  const payload = { conversation_id, message: 'Reply', sender: other.id };
  const denied = await outsider.timeout(2000).emitWithAck('message:send', payload);
  assert(denied.error);
  const reply = once(a, 'message:new');
  const ack = await b.timeout(2000).emitWithAck('message:send', payload);
  assert.equal(ack.message.sender, expert.id);
  assert.equal((await reply)[0]._id, ack.message._id);
  const received = once(b, 'message:new');
  await write('/user/send-message/' + conversation_id, { message: 'Thanks' });
  assert.equal((await received)[0].message, 'Thanks');
  assert.deepEqual(leaked, []);
});
