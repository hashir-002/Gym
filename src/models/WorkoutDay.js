import mongoose from 'mongoose';

const workoutDaySchema = new mongoose.Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  name: { type: String, required: true, trim: true },
  weekday: { type: String, required: true, trim: true, lowercase: true, enum: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] },
}, { timestamps: { createdAt: true, updatedAt: false } });

workoutDaySchema.index({ user_id: 1, weekday: 1 }, { unique: true });

export default mongoose.model('WorkoutDay', workoutDaySchema, 'wourkoutDays');
