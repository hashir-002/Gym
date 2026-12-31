import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';

const secret = process.env.JWT_SECRET;
if (!secret) throw new Error('JWT_SECRET is required');

function authResponse(user) {
  const { _id, name, email, role } = user;
  const token = jwt.sign({ sub: String(_id), role }, secret, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
  return { token, user: { _id, name, email, role } };
}

function validPassword(password) {
  return typeof password === 'string' && password.trim() && Buffer.byteLength(password) <= 72;
}

function hasAdminKey(req) {
  return process.env.ADMIN_REGISTRATION_KEY &&
    req.get('X-Admin-Key') === process.env.ADMIN_REGISTRATION_KEY;
}

function register(role) {
  return async (req, res) => {
    if (role === 'admin' && !hasAdminKey(req)) {
      return res.status(403).json({ message: 'Admin key required.' });
    }
    const { name, email, password } = req.body || {};
    if (typeof name !== 'string' || !name.trim() ||
        typeof email !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(email.trim()) ||
        !validPassword(password)) {
      return res.status(400).json({ message: 'Provide a name, valid email and password (up to 72 bytes).' });
    }

    try {
      const user = await User.create({ name: name.trim(), email, password, role });
      return res.status(201).json(authResponse(user));
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({ message: 'Email already registered.' });
      }
      throw error;
    }
  };
}

export const registerUser = register('user');
export const registerExpert = register('expert');
export const registerAdmin = register('admin');

export async function login(req, res) {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || !email.trim() || !validPassword(password)) {
    return res.status(400).json({ message: 'Provide email and password.' });
  }

  const user = await User.findOne({ email: email.trim().toLowerCase() });
  if (!user?.password || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ message: 'Invalid email or password.' });
  }
  return res.json(authResponse(user));
}

// Local prototype only. An ID alone does not prove account ownership.
export async function resetPassword(req, res) {
  const { id } = req.params;
  const { password } = req.body || {};
  if (!mongoose.isObjectIdOrHexString(id) || !validPassword(password)) {
    return res.status(400).json({ message: 'Provide a valid user ID and password (up to 72 bytes).' });
  }

  const user = await User.findById(id);
  if (!user) return res.status(404).json({ message: 'User not found.' });

  if (user.role === 'admin' && !hasAdminKey(req)) {
    return res.status(403).json({ message: 'Admin key required.' });
  }
  user.password = password;
  await user.save();
  req.app.get('io')?.to(`user:${user._id}`).emit('password:changed', { _id: user._id });
  return res.json({ message: 'Password updated.' });
}
