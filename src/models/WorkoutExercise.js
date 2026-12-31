import mongoose from 'mongoose';

const workoutExerciseSchema = new mongoose.Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  wourkoutDay_id: { type: mongoose.Schema.Types.ObjectId, ref: 'WorkoutDay' },
  workout_date: Date,
  exercise_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Exercise' },
  target_set: { type: Number, validate: Number.isInteger },
  target_reps: { type: Number, validate: Number.isInteger },
  target_weight: Number,
  actual_sets: { type: Number, default: null, validate: value => value == null || Number.isInteger(value) },
  actual_reps: { type: Number, default: null, validate: value => value == null || Number.isInteger(value) },
  actual_weight: { type: Number, default: null },
}, { timestamps: { createdAt: true, updatedAt: false } });

export default mongoose.model('WorkoutExercise', workoutExerciseSchema, 'workoutExercises');
