import mongoose from 'mongoose';
import { notifyUser } from '../../realtime/events.js';
import WorkoutDay from '../../models/WorkoutDay.js';
import WorkoutExercise, { expandSets } from '../../models/WorkoutExercise.js';
import Exercise from '../../models/Exercise.js';

export async function createWorkoutDay(req, res) {
  const { name, weekday } = req.body || {};
  const day = await WorkoutDay.create({ user_id: req.user._id, name, weekday });
  notifyUser(req, 'workout-day:created', day);
  return res.status(201).json(day);
}

export async function updateWorkoutDay(req, res) {
  const day = await WorkoutDay.findOne({ _id: req.params.id, user_id: req.user._id });
  if (!day) return res.status(404).json({ message: 'Workout day not found.' });

  const { name, weekday } = req.body || {};
  if (name === undefined && weekday === undefined) {
    return res.status(400).json({ message: 'Provide name or weekday.' });
  }
  if (name !== undefined) day.name = name;
  if (weekday !== undefined) day.weekday = weekday;
  await day.save();
  notifyUser(req, 'workout-day:updated', day);
  return res.json(day);
}

export async function deleteWorkoutDay(req, res) {
  const day = await WorkoutDay.findOneAndDelete({ _id: req.params.id, user_id: req.user._id });
  if (!day) return res.status(404).json({ message: 'Workout day not found.' });
  notifyUser(req, 'workout-day:deleted', { _id: day._id });
  return res.json({ message: 'Workout day deleted.' });
}

export async function getWorkoutDays(req, res) {
  const days = await WorkoutDay.find({ user_id: req.user._id });
  return res.json(days);
}

export async function getExercises(req, res) {
  const exercises = await Exercise.find().select('name category image_url').sort({ name: 1 }).lean();
  return res.json(exercises);
}

export async function getWorkoutExercises(req, res) {
  const exercises = await WorkoutExercise.find({ user_id: req.user._id })
    .populate('user_id', '-password -__v')
    .populate({ path: 'wourkoutDay_id', match: { user_id: req.user._id } })
    .populate('exercise_id');
  return res.json(exercises);
}

const targetFields = ['wourkoutDay_id', 'workout_date', 'exercise_id', 'target_set', 'target_reps', 'target_weight'];

function setFields(body, existing) {
  const values = { ...body };
  for (const key of ['target_set', 'target_reps', 'actual_sets']) {
    if (values[key] !== undefined && !(key === 'actual_sets' && values[key] === null) &&
        !Number.isSafeInteger(values[key])) return null;
  }
  expandSets(values, existing);
  for (const key of ['target_weight', 'actual_reps', 'actual_weight']) {
    const list = values[key];
    if (list === undefined || (key !== 'target_weight' && list === null)) continue;
    if (!Array.isArray(list) || list.some(v => !Number.isFinite(v) || v < 0)) return null;
  }
  return values;
}

async function checkReferences(body, user_id) {
  const { wourkoutDay_id, exercise_id } = body;
  if (wourkoutDay_id !== undefined && (!mongoose.isObjectIdOrHexString(wourkoutDay_id) ||
      !await WorkoutDay.exists({ _id: wourkoutDay_id, user_id }))) {
    return 'Workout day not found.';
  }
  if (exercise_id !== undefined && (!mongoose.isObjectIdOrHexString(exercise_id) ||
      !await Exercise.exists({ _id: exercise_id }))) {
    return 'Exercise not found.';
  }
}

export async function createWorkoutExercise(req, res) {
  const body = req.body || {};
  if (targetFields.some(field => body[field] == null || body[field] === '')) {
    return res.status(400).json({ message: 'Provide workout day, date, exercise and all targets.' });
  }
  const values = setFields(body);
  if (!values) return res.status(400).json({ message: 'Use whole sets and reps, and a numeric weight for each set.' });
  const error = await checkReferences(body, req.user._id);
  if (error) return res.status(404).json({ message: error });

  const workout = new WorkoutExercise({ user_id: req.user._id });
  for (const field of targetFields) workout[field] = values[field];
  await workout.save();
  notifyUser(req, 'workout-exercise:created', workout);
  return res.status(201).json(workout);
}

export async function updateExercise(req, res) {
  const workout = await WorkoutExercise.findOne({ _id: req.params.id, user_id: req.user._id });
  if (!workout) return res.status(404).json({ message: 'Workout exercise not found.' });

  const allowed = [...targetFields, 'actual_sets', 'actual_reps', 'actual_weight'];
  const fields = Object.keys(req.body || {});
  if (!fields.length || fields.some(field => !allowed.includes(field))) {
    return res.status(400).json({ message: 'Provide editable workout exercise fields only.' });
  }
  const error = await checkReferences(req.body, req.user._id);
  if (error) return res.status(404).json({ message: error });

  const values = setFields(req.body, workout);
  if (!values) return res.status(400).json({ message: 'Use whole sets and reps, and numeric values for each set.' });
  workout.set(values);
  await workout.save();
  notifyUser(req, 'workout-exercise:updated', workout);
  return res.json(workout);
}

export async function deleteExercise(req, res) {
  const workout = await WorkoutExercise.findOneAndDelete({ _id: req.params.id, user_id: req.user._id });
  if (!workout) return res.status(404).json({ message: 'Workout exercise not found.' });
  notifyUser(req, 'workout-exercise:deleted', { _id: workout._id });
  return res.json({ message: 'Workout exercise deleted.' });
}

export function workoutError(error, req, res, next) {
  if (error.code === 11000) {
    return res.status(409).json({ message: 'Workout already exists.' });
  }
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return res.status(400).json({ message: error.message });
  }
  next(error);
}
