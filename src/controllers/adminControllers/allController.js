import mongoose from 'mongoose';
import Exercise from '../../models/Exercise.js';
import User from '../../models/User.js';
import Subscription from '../../models/Subscription.js';
import Recommender from '../../models/Recommender.js';

export async function getUsers(req, res) {
  res.json(await User.find().select('-password -__v'));
}

export async function approveExpert(req, res) {
  const expert = await User.findOneAndUpdate(
    { _id: req.params.id, role: 'expert' },
    { $set: { is_approved: true } },
    { returnDocument: 'after', projection: { password: 0, __v: 0 } },
  );
  if (!expert) return res.status(404).json({ message: 'Expert not found.' });
  res.json(expert);
}

export async function getExercises(req, res) {
  res.json(await Exercise.find().sort({ createdAt: -1 }).lean());
}

export async function createExercise(req, res) {
  const { name, category, image_url } = req.body || {};
  if (typeof name !== 'string' || !name.trim() ||
      !Exercise.schema.path('category').enumValues.includes(category) ||
      typeof image_url !== 'string' || !image_url.startsWith('https://res.cloudinary.com/dspzxvbki/image/upload/')) {
    return res.status(400).json({ message: 'Provide an exercise name, category and uploaded image.' });
  }
  const exercise = await Exercise.create({ name: name.trim(), category, image_url });
  res.status(201).json(exercise);
}

export async function getSubscriptions(req, res) {
  res.json(await Subscription.find());
}

export async function getRecommenders(req, res) {
  res.json(await Recommender.find());
}

export async function approveSubscription(req, res) {
  const { subscription, user } = await mongoose.connection.transaction(async session => {
    const subscription = await Subscription.findById(req.params.id).session(session);
    if (!subscription?.user_id) return { subscription };
    const user = await User.findByIdAndUpdate(subscription.user_id,
      { $set: { is_subscribed: true } },
      { session, returnDocument: 'after', projection: { password: 0, __v: 0 } });
    if (user && !subscription.is_active) {
      const code = subscription.referal_coupon?.trim();
      if (code) {
        await Recommender.updateOne(
          { referral_code: code },
          { $inc: { coins: 19 } },
          { session },
        );
      }
      subscription.is_active = true;
      await subscription.save({ session });
    }
    return { subscription, user };
  });
  if (!subscription) return res.status(404).json({ message: 'Subscription not found.' });
  if (!user) return res.status(404).json({ message: 'Subscription user not found.' });

  req.app.get('io')?.to(`user:${user._id}`).emit('profile:updated', user);
  res.json(subscription);
}

export async function payRecommender(req, res) {
  const record = await Recommender.findByIdAndUpdate(req.params.id,
    { $set: { coins: 0 } }, { returnDocument: 'after' });
  if (!record) return res.status(404).json({ message: 'Recommender not found.' });
  res.json(record);
}

async function assignCode(record, suffix) {
  if (record.is_approved && record.referral_code) return record;
  const timestamp = Date.now();
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      const updated = await Recommender.findOneAndUpdate(
        {
          _id: record._id,
          mobile_number: record.mobile_number,
          email: record.email,
          referral_code: record.referral_code ?? null,
          is_approved: record.is_approved ?? null,
        },
        {
          $set: { is_approved: true, referral_code: suffix + (timestamp + attempt) },
          $unset: { referral_email_accepted_at: 1 },
        },
        { returnDocument: 'after' },
      );
      // Another approval may have committed while this request was in flight.
      return updated || await Recommender.findOne({
        _id: record._id, email: record.email, mobile_number: record.mobile_number, is_approved: true,
      });
    } catch (error) {
      if (error.code !== 11000 || !error.keyPattern?.referral_code) throw error;
    }
  }
  return null;
}

export async function approveRecommender(req, res) {
  const record = await Recommender.findById(req.params.id);
  if (!record) return res.status(404).json({ message: 'Recommender not found.' });
  if (record.is_approved && record.referral_code && record.referral_email_accepted_at) {
    return res.json(record);
  }
  const suffix = record.mobile_number?.replace(/\D/g, '').slice(-3);
  if (suffix?.length !== 3 || !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(record.email || '')) {
    return res.status(422).json({ message: 'Valid mobile number and email required.' });
  }
  const { RESEND_API_KEY, RESEND_FROM_EMAIL } = process.env;
  if (!RESEND_API_KEY || !RESEND_FROM_EMAIL) {
    return res.status(503).json({ message: 'Email service is not configured.' });
  }
  const approved = await assignCode(record, suffix);
  if (!approved?.referral_code) return res.status(409).json({ message: 'Retry approval.' });
  if (approved.referral_email_accepted_at) return res.json(approved);

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + RESEND_API_KEY,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'approval/' + approved._id + '/' + approved.referral_code,
      },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        from: RESEND_FROM_EMAIL,
        to: [approved.email],
        subject: 'Your recommender account is approved',
        text: 'Your account has been approved. Your referral code is ' + approved.referral_code + '.',
      }),
    });
    if (!response.ok) throw new Error('Email rejected');
  } catch {
    return res.status(502).json({ message: 'Approval saved. Retry approval to send the same code.' });
  }
  const saved = await Recommender.findOneAndUpdate(
    { _id: approved._id, referral_code: approved.referral_code, email: approved.email, is_approved: true },
    { $set: { referral_email_accepted_at: new Date() } },
    { returnDocument: 'after' },
  );
  if (!saved) return res.status(409).json({ message: 'Recommender changed during email submission.' });
  res.json(saved);
}
