import { notifyUser } from '../../realtime/events.js';
import WorkoutDay from '../../models/WorkoutDay.js';
import WorkoutExercise from '../../models/WorkoutExercise.js';
import Exercise from '../../models/Exercise.js';
import NutritionTarget from '../../models/NutritionTarget.js';

export function getProfile(req, res) {
  return res.json(req.user);
}

export async function updateProfile(req, res) {
  const allowed = ['name', 'email', 'password', 'age', 'gender', 'height', 'weight', 'goal', 'targetWeight', 'image_url'];
  const fields = Object.keys(req.body || {});
  if (!fields.length || fields.some(field => !allowed.includes(field))) {
    return res.status(400).json({ message: 'Provide editable profile fields only.' });
  }

  const { name, email, password } = req.body;
  if (name !== undefined && (typeof name !== 'string' || !name.trim())) {
    return res.status(400).json({ message: 'Name cannot be empty.' });
  }
  if (email !== undefined && (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(email.trim()))) {
    return res.status(400).json({ message: 'Invalid email.' });
  }
  if (password !== undefined && (typeof password !== 'string' || !password.trim() || Buffer.byteLength(password) > 72)) {
    return res.status(400).json({ message: 'Provide a non-empty password up to 72 bytes.' });
  }

  try {
    req.user.set(req.body);
    await req.user.save();
    const profile = req.user.toObject();
    delete profile.password;
    notifyUser(req, 'profile:updated', profile);
    if (password !== undefined) notifyUser(req, 'password:changed', { _id: profile._id });
    return res.json(profile);
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'Email already registered.' });
    if (error.name === 'ValidationError') return res.status(400).json({ message: error.message });
    throw error;
  }
}

export async function getOverview(req, res) {
  const user_id = req.user._id;
  const now = new Date();
  const weekday = now.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'Asia/Kolkata' }).toLowerCase();
  const [workoutDay, nutritionTargets] = await Promise.all([
    WorkoutDay.findOne({ user_id, weekday }),
    NutritionTarget.findOne({ user_id }).sort({ createdAt: -1 }),
  ]);

  let exercises = [];
  if (workoutDay) {
    const today = now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });
    const start = new Date(today + 'T00:00:00+05:30');
    const end = new Date(start.getTime() + 86400000);
    exercises = await WorkoutExercise.find({
      user_id,
      wourkoutDay_id: workoutDay._id,
      $or: [{ workout_date: null }, { workout_date: { $gte: start, $lt: end } }],
    }).select('exercise_id target_set target_reps target_weight')
      .populate('exercise_id', 'name category image_url', Exercise);
  }

  return res.json({ weekday, workoutDay, exercises, nutritionTargets });
}
