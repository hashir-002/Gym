import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import express from 'express';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import Subscription from '../src/models/Subscription.js';
import Recommender from '../src/models/Recommender.js';
import adminRoutes from '../src/routes/adminRoutes/allRoutes.js';

// Use only a fresh loopback replica set. Never connect to the application database.
async function startMongo(t) {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  socket.close();
  await once(socket, 'close');
  const dbpath = await mkdtemp(join(tmpdir(), 'gym-admin-test-'));
  const host = '127.0.0.1:' + port;
  const child = spawn(process.env.MONGOD_BINARY, [
    '--bind_ip', '127.0.0.1', '--port', String(port), '--dbpath', dbpath,
    '--replSet', 'gymtest', '--logpath', join(dbpath, 'mongo.log'),
  ], { windowsHide: true, stdio: 'ignore' });
  const client = new mongoose.mongo.MongoClient('mongodb://' + host, {
    directConnection: true, serverSelectionTimeoutMS: 10000,
  });
  t.after(async () => {
    await mongoose.disconnect();
    await client.close();
    if (child.exitCode === null && child.pid) {
      const exit = once(child, 'exit');
      child.kill();
      await exit;
    }
    await rm(dbpath, { recursive: true, maxRetries: 5 });
  });
  await once(child, 'spawn');
  await client.db('admin').command({
    replSetInitiate: { _id: 'gymtest', members: [{ _id: 0, host }] },
  });
  await mongoose.connect('mongodb://' + host + '/gymtest?replicaSet=gymtest');
  await Promise.all([User.init(), Subscription.init(), Recommender.init()]);
}

test('admin API with MongoDB transactions and unique indexes', {
  skip: !process.env.MONGOD_BINARY && 'Set MONGOD_BINARY to a local mongod executable',
  timeout: 60000,
}, async t => {
  await startMongo(t);
  process.env.JWT_SECRET = 'local-test';
  process.env.ADMIN_REGISTRATION_KEY = 'local-admin';
  process.env.RESEND_API_KEY = 'fake-key';
  process.env.RESEND_FROM_EMAIL = 'gym@example.org';
  const { default: authRoutes } = await import('../src/routes/authRoutes.js');
  const app = express().use(express.json(), authRoutes).use('/admin', adminRoutes);
  const events = [];
  app.set('io', { to: room => ({ emit: (event, data) => events.push({ room, event, data }) }) });
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const request = global.fetch;
  const headers = { 'Content-Type': 'application/json', 'X-Admin-Key': 'local-admin' };
  const call = (path, method = 'GET', body) => request('http://127.0.0.1:' + server.address().port + path,
    { method, headers, body: JSON.stringify(body) });
  const details = { name: 'Admin', email: 'admin@example.org', password: 'local-test' };
  const registration = await call('/register-admin', 'POST', details);
  assert.equal(registration.status, 201);
  const { user } = await registration.json();
  assert.equal(user.role, 'admin');
  delete headers['X-Admin-Key'];
  assert.equal((await call('/reset-password/' + user._id, 'PATCH', { password: 'changed' })).status, 403);
  const login = await call('/login', 'POST', details);
  assert.equal(login.status, 200);
  headers.Authorization = 'Bearer ' + (await login.json()).token;
  const member = await User.create({ role: 'user', email: 'member@example.org' });
  const users = await (await call('/admin/get-users')).json();
  assert.equal(users.length, 2);
  assert.ok(users.every(row => !('password' in row)));

  const approve = id => call('/admin/approve-subscription/' + id, 'PATCH');
  const orphan = await Subscription.create({ user_id: new mongoose.Types.ObjectId(), is_active: false });
  assert.equal((await approve(orphan.id)).status, 404);
  assert.equal((await Subscription.findById(orphan.id)).is_active, false);
  const subscription = await Subscription.create({ user_id: member._id, is_active: false });
  const failSave = t.mock.method(Subscription.prototype, 'save', async () => {
    throw new Error('Simulated subscription write failure');
  });
  const log = t.mock.method(console, 'error', () => {});
  const failed = await approve(subscription.id);
  log.mock.restore();
  failSave.mock.restore();
  assert.equal(failed.status, 500);
  assert.equal((await User.findById(member.id)).is_subscribed, undefined);
  assert.equal((await Subscription.findById(subscription.id)).is_active, false);
  assert.equal(events.length, 0);
  assert.equal((await approve(subscription.id)).status, 200);
  assert.equal((await Subscription.findById(subscription.id)).is_active, true);
  assert.equal((await User.findById(member.id)).is_subscribed, true);
  assert.equal(events.length, 1);
  assert.equal(events[0].room, 'user:' + member.id);
  assert.equal(events[0].event, 'profile:updated');
  assert.equal(events[0].data.password, undefined);

  const pending = { referral_code: null, mobile_number: '555-009', coins: 90, dues: 20 };
  const [a, b] = await Recommender.create([
    { ...pending, email: 'a@example.org' }, { ...pending, email: 'b@example.org' },
  ]);
  const sent = [];
  t.mock.method(global, 'fetch', async (url, options) => {
    sent.push({ url, ...options });
    return { ok: true };
  });
  const refer = id => call('/admin/approve-recommender/' + id, 'PATCH');
  const results = await Promise.all([refer(a.id), refer(a.id), refer(b.id)]);
  assert.deepEqual(results.map(r => r.status), [200, 200, 200]);
  const [first, second, third] = await Promise.all(results.map(r => r.json()));
  assert.match(first.referral_code, /^009\d{13}$/);
  assert.equal(first.referral_code, second.referral_code);
  assert.notEqual(first.referral_code, third.referral_code);
  assert.ok(first.referral_email_accepted_at);
  assert.equal(new Set(sent.map(s => s.headers['Idempotency-Key'])).size, 2);
  const count = sent.length;
  assert.equal((await refer(a.id)).status, 200);
  assert.equal(sent.length, count);
  await assert.rejects(Recommender.create({ referral_code: first.referral_code }), { code: 11000 });
  const paid = await (await call('/admin/pay-recommender/' + a.id, 'PATCH')).json();
  assert.equal(paid.coins, 0);
  assert.equal(paid.dues, 20);
  assert.equal((await Recommender.findById(b.id)).coins, 90);
});
