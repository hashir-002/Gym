import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import Subscription from '../src/models/Subscription.js';
import Recommender from '../src/models/Recommender.js';
import admin from '../src/routes/adminRoutes/allRoutes.js';

test('admin access, subscription approval, payout and referral email retries', async t => {
  for (const key of ['JWT_SECRET', 'ADMIN_REGISTRATION_KEY', 'RESEND_API_KEY', 'RESEND_FROM_EMAIL']) {
    const previous = process.env[key];
    process.env[key] = 'test';
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  const auth = await import('../src/routes/authRoutes.js');
  const app = express();
  app.use(express.json(), auth.default);
  app.use('/admin', admin);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise(resolve => server.once('listening', resolve));
  const request = global.fetch;
  const id = '123456789012345678901234';
  let user;
  t.mock.method(User, 'create', async data => user = { ...data, _id: id });
  t.mock.method(User, 'findById', () => ({ select: () => user }));
  const headers = { 'Content-Type': 'application/json' };
  const call = (path, method = 'GET', body) => request('http://127.0.0.1:' + server.address().port + path,
    { method, headers, body: JSON.stringify(body) });
  const register = () => call('/register-admin', 'POST', { name: 'Admin', email: 'a@example.org', password: 'test' });
  assert.equal((await register()).status, 403);
  headers['X-Admin-Key'] = 'test';
  const { token } = await (await register()).json();
  assert.equal(user.role, 'admin');
  delete headers['X-Admin-Key'];
  assert.equal((await call('/admin/get-users')).status, 401);
  headers.Authorization = 'Bearer ' + token;
  user.role = 'user';
  assert.equal((await call('/admin/get-users')).status, 403);
  user.role = 'admin';
  t.mock.method(User, 'find', () => ({ select: fields => {
    assert.match(fields, /-password/);
    return [];
  } }));
  t.mock.method(Subscription, 'find', async () => []);
  t.mock.method(Recommender, 'find', async () => []);
  for (const name of ['users', 'subscriptions', 'recommenders']) {
    assert.deepEqual(await (await call('/admin/get-' + name)).json(), []);
  }
  const patch = action => call('/admin/' + action + '/' + id, 'PATCH');
  for (const action of ['approve-subscription', 'pay-recommender', 'approve-recommender']) {
    assert.equal((await call('/admin/' + action + '/bad-id', 'PATCH')).status, 400);
  }
  t.mock.method(mongoose.connection, 'transaction', fn => fn({}));
  t.mock.method(Subscription, 'findById', () => ({ session: () => ({ user_id: id, save: async () => {} }) }));
  t.mock.method(User, 'findByIdAndUpdate', async (key, update) => Object.assign(user, update.$set));
  assert.equal((await (await patch('approve-subscription')).json()).is_active, true);
  assert.equal(user.is_subscribed, true);
  const record = { _id: id, mobile_number: '123-045', email: 'r@example.org', coins: 20 };
  t.mock.method(Recommender, 'findById', async () => record);
  t.mock.method(Recommender, 'findByIdAndUpdate', async (key, update) => Object.assign(record, update.$set));
  let collision;
  t.mock.method(Recommender, 'findOneAndUpdate', async (filter, update) => {
    if (!collision) {
      collision = update.$set.referral_code;
      throw Object.assign(new Error('duplicate'), { code: 11000, keyPattern: { referral_code: 1 } });
    }
    return Object.assign(record, update.$set);
  });
  assert.equal((await (await patch('pay-recommender')).json()).coins, 0);
  const emails = [];
  t.mock.method(global, 'fetch', async (url, options) => {
    emails.push(JSON.parse(options.body));
    return { ok: emails.length > 1 };
  });
  record.mobile_number = '12';
  assert.equal((await patch('approve-recommender')).status, 422);
  record.mobile_number = '123-045';
  delete process.env.RESEND_API_KEY;
  assert.equal((await patch('approve-recommender')).status, 503);
  assert.equal(record.is_approved, undefined);
  assert.equal(emails.length, 0);
  process.env.RESEND_API_KEY = 'test';
  assert.equal((await patch('approve-recommender')).status, 502);
  assert.equal(record.is_approved, true);
  assert.notEqual(record.referral_code, collision);
  assert.match(record.referral_code, /^045\d{13}$/);
  assert.equal((await patch('approve-recommender')).status, 200);
  assert.deepEqual(emails[0], emails[1]);
  assert.ok(emails[1].text.includes(record.referral_code));
  assert.deepEqual(emails[1].to, [record.email]);
  assert.equal((await patch('approve-recommender')).status, 200);
  assert.equal(emails.length, 2);
});
