import mongoose from 'mongoose';

const nutritionDailyLogSchema = new mongoose.Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  log_date: Date,
  actual_calories: Number,
  actual_protein: Number,
  actual_carbs: Number,
  actual_fats: Number,
}, { timestamps: { createdAt: true, updatedAt: false } });

export default mongoose.model('NutritionDailyLog', nutritionDailyLogSchema, 'NutritionDailyLogs');
