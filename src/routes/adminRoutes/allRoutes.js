import { Router } from 'express';
import mongoose from 'mongoose';
import authenticate from '../../middleware/authenticate.js';
import {
  getUsers, approveExpert, getExercises, createExercise, getSubscriptions, approveSubscription,
  getRecommenders, payRecommender, approveRecommender,
} from '../../controllers/adminControllers/allController.js';

const router = Router();
router.use(authenticate, (req, res, next) => {
  if (req.user.role !== 'admin') return res.status(403).json({ message: 'Admin access required.' });
  next();
});
router.param('id', (req, res, next, id) => {
  if (!mongoose.isObjectIdOrHexString(id)) return res.status(400).json({ message: 'Invalid ID.' });
  next();
});

router.get('/get-users', getUsers);
router.patch('/approve-expert/:id', approveExpert);
router.get('/get-exercises', getExercises);
router.post('/create-exercise', createExercise);
router.get('/get-subscriptions', getSubscriptions);
router.patch('/approve-subscription/:id', approveSubscription);
router.get('/get-recommenders', getRecommenders);
router.patch('/pay-recommender/:id', payRecommender);
router.patch('/approve-recommender/:id', approveRecommender);

router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error('Admin request failed', req.method, req.path, error.name, error.code);
  res.status(500).json({ message: 'Unable to complete admin request.' });
});

export default router;
