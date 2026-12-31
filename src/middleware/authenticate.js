import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';

export function requireExpert(req, res, next) {
  if (req.user.role !== 'expert') return res.status(403).json({ message: 'Expert access required.' });
  next();
}

export default async function authenticate(req, res, next) {
  const token = req.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return res.status(401).json({ message: 'Bearer token required.' });

  let id;
  try {
    id = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] }).sub;
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token.' });
  }

  if (!mongoose.isObjectIdOrHexString(id)) {
    return res.status(401).json({ message: 'Invalid user ID.' });
  }
  req.user = await User.findById(id).select('-password -__v');
  if (!req.user) return res.status(401).json({ message: 'User not found.' });
  next();
}
