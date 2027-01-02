import mongoose from 'mongoose';

const exerciseSchema = new mongoose.Schema({
  name: String,
  category: { type: String, enum: ['chest', 'back', 'biceps', 'triceps', 'abs', 'cardio', 'shoulders', 'legs', 'forearms', 'traps', 'glutes'] },
  image_url: String,
}, { timestamps: { createdAt: true, updatedAt: false } });

export default mongoose.model('Exercise', exerciseSchema, 'exercises');
