import NutritionTarget from '../../models/NutritionTarget.js';
import { notifyUser } from '../../realtime/events.js';
import NutritionDailyLog from '../../models/NutritionDailyLog.js';

const targetFields = ['target_calories', 'protein', 'carbs', 'fats'];
const logFields = ['log_date', 'actual_calories', 'actual_protein', 'actual_carbs', 'actual_fats'];

function validFields(body, allowed, partial = false) {
  const fields = Object.keys(body || {});
  if (!fields.length || (!partial && fields.length !== allowed.length)) return false;
  return fields.every(field => allowed.includes(field) && body[field] != null &&
    (typeof body[field] === 'number' || (typeof body[field] === 'string' && body[field].trim())));
}

export async function getNutritionalTargets(req, res) {
  const targets = await NutritionTarget.find({ user_id: req.user._id });
  return res.json(targets);
}

export async function setNutritionalTargets(req, res) {
  if (!validFields(req.body, targetFields)) {
    return res.status(400).json({ message: 'Provide target_calories, protein, carbs and fats.' });
  }
  const target = await NutritionTarget.create({ ...req.body, user_id: req.user._id });
  notifyUser(req, 'nutrition-target:created', target);
  return res.status(201).json(target);
}

export async function updateNutritionalTarget(req, res) {
  if (!validFields(req.body, targetFields, true)) {
    return res.status(400).json({ message: 'Provide one or more nutrition target fields.' });
  }
  const target = await NutritionTarget.findOneAndUpdate(
    { _id: req.params.id, user_id: req.user._id },
    { $set: req.body },
    { returnDocument: 'after', runValidators: true }
  );
  if (!target) return res.status(404).json({ message: 'Nutrition target not found.' });
  notifyUser(req, 'nutrition-target:updated', target);
  return res.json(target);
}

export async function deleteNutritionalTarget(req, res) {
  const target = await NutritionTarget.findOneAndDelete({ _id: req.params.id, user_id: req.user._id });
  if (!target) return res.status(404).json({ message: 'Nutrition target not found.' });
  notifyUser(req, 'nutrition-target:deleted', { _id: target._id });
  return res.json({ message: 'Nutrition target deleted.' });
}

export async function getNutritionDailyLogs(req, res) {
  const logs = await NutritionDailyLog.find({ user_id: req.user._id });
  return res.json(logs);
}

export async function createNutritionalLog(req, res) {
  if (!validFields(req.body, logFields)) {
    return res.status(400).json({ message: 'Provide log_date, actual_calories, actual_protein, actual_carbs and actual_fats.' });
  }
  const log = await NutritionDailyLog.create({ ...req.body, user_id: req.user._id });
  notifyUser(req, 'nutrition-log:created', log);
  return res.status(201).json(log);
}

// Increment the newest log for the selected India calendar day in one write.
export async function addMeal(req, res) {
  const { log_date, ...nutrients } = req.body || {};
  const keys = logFields.slice(1);
  if (typeof log_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(log_date) ||
      !validFields(nutrients, keys) || keys.some(key => !Number.isFinite(nutrients[key]) || nutrients[key] < 0)) {
    return res.status(400).json({ message: 'Provide a calendar date and four non-negative meal totals.' });
  }
  const date = new Date(log_date + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== log_date) {
    return res.status(400).json({ message: 'Invalid meal date.' });
  }
  const start = new Date(log_date + 'T00:00:00+05:30');
  const end = new Date(start.getTime() + 86400000);
  const log = await NutritionDailyLog.findOneAndUpdate(
    { user_id: req.user._id, log_date: { $gte: start, $lt: end } },
    { $inc: nutrients, $setOnInsert: { log_date: date } },
    { sort: { createdAt: -1, _id: -1 }, upsert: true, returnDocument: 'after' }
  );
  notifyUser(req, 'nutrition-log:updated', log);
  return res.json(log);
}

export async function updateNutritionLog(req, res) {
  if (!validFields(req.body, logFields, true)) {
    return res.status(400).json({ message: 'Provide one or more nutrition log fields.' });
  }
  const log = await NutritionDailyLog.findOneAndUpdate(
    { _id: req.params.id, user_id: req.user._id },
    { $set: req.body },
    { returnDocument: 'after', runValidators: true }
  );
  if (!log) return res.status(404).json({ message: 'Nutrition log not found.' });
  notifyUser(req, 'nutrition-log:updated', log);
  return res.json(log);
}

export async function deleteNutritionLog(req, res) {
  const log = await NutritionDailyLog.findOneAndDelete({ _id: req.params.id, user_id: req.user._id });
  if (!log) return res.status(404).json({ message: 'Nutrition log not found.' });
  notifyUser(req, 'nutrition-log:deleted', { _id: log._id });
  return res.json({ message: 'Nutrition log deleted.' });
}

export function dietError(error, req, res, next) {
  if (error.name === 'CastError' || error.name === 'ValidationError') {
    return res.status(400).json({ message: 'Invalid ID, date or nutritional value.' });
  }
  next(error);
}
