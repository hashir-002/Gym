import mongoose from 'mongoose';

const nutritionTargetSchema = new mongoose.Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  target_calories: Number,
  protein: Number,
  carbs: Number,
  fats: Number,
}, { timestamps: { createdAt: true, updatedAt: false } });

export default mongoose.model('NutritionTarget', nutritionTargetSchema, 'NutritionTargets');
