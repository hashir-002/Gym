import mongoose from 'mongoose';

export const maxSets = 100;
const count = { type: Number, max: maxSets, validate: Number.isInteger };
const perSet = { type: [Number], castNonArrays: false, default: null };

const workoutExerciseSchema = new mongoose.Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  wourkoutDay_id: { type: mongoose.Schema.Types.ObjectId, ref: 'WorkoutDay' },
  workout_date: Date,
  exercise_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Exercise' },
  target_set: { ...count, min: 1, required: true },
  target_reps: { type: Number, min: 1, required: true, validate: Number.isSafeInteger },
  target_weight: { ...perSet, required: true },
  actual_sets: { ...count, min: 0, default: null, validate: n => n == null || Number.isInteger(n) },
  actual_reps: { ...perSet },
  actual_weight: { ...perSet },
}, { timestamps: { createdAt: true, updatedAt: false } });

const counts = {
  target_weight: 'target_set',
  actual_reps: 'actual_sets',
  actual_weight: 'actual_sets',
};

// Older records and app versions used a single value for all sets.
export function expandSets(values, existing = {}) {
  for (const [key, field] of Object.entries(counts)) {
    const n = values[field] === undefined ? existing[field] : values[field];
    if (Number.isFinite(values[key]) && values[key] >= 0 && Number.isInteger(n) && n >= 0 && n <= maxSets) {
      values[key] = Array(n).fill(values[key]);
    }
  }
}

workoutExerciseSchema.pre('init', function (raw) {
  const legacy = Object.keys(counts).filter(key => typeof raw[key] === 'number');
  expandSets(raw);
  this.$locals.legacySets = legacy.filter(key => Array.isArray(raw[key]));
});

// Save legacy fields as arrays on the next edit, without writing during reads.
workoutExerciseSchema.pre('save', function () {
  for (const key of this.$locals.legacySets ?? []) this.markModified(key);
});

workoutExerciseSchema.pre('validate', function () {
  // Validate the full document so changing a count alone cannot leave old arrays behind.
  for (const [key, field] of Object.entries(counts)) {
    const n = this[field];
    const values = this[key];
    if (n == null && values == null) continue;
    if (!Array.isArray(values) || values.length !== n) {
      this.invalidate(key, key + ' must have one entry per set in ' + field + '.');
    } else if (values.some(v => !Number.isFinite(v) || v < 0 ||
      (key === 'actual_reps' && !Number.isSafeInteger(v)))) {
      this.invalidate(key, 'Use non-negative weights and whole, non-negative reps.');
    }
  }
});

export default mongoose.model('WorkoutExercise', workoutExerciseSchema, 'workoutExercises');
