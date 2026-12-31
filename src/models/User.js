import mongoose from 'mongoose';
import bcrypt from 'bcrypt';

const userSchema = new mongoose.Schema({
  name: String,
  email: { type: String, unique: true, trim: true, lowercase: true },
  password: String,
  role: { type: String, enum: ['user', 'expert', 'admin'] },
  age: { type: Number, validate: Number.isInteger },
  gender: String,
  height: Number,
  weight: Number,
  goal: { type: String, enum: ['muscle gain', 'fat loss', 'strength'] },
  targetWeight: Number,
  is_subscribed: Boolean,
  is_approved: Boolean,
  image_url: String,
}, { timestamps: { createdAt: true, updatedAt: false } });

userSchema.pre('save', async function () {
  if (this.isModified('password') && this.password != null) {
    this.password = await bcrypt.hash(this.password, 12);
  }
});

userSchema.pre('insertMany', async function (users) {
  for (const user of users) {
    if (user.password != null) user.password = await bcrypt.hash(user.password, 12);
  }
});

userSchema.pre(['updateOne', 'findOneAndUpdate', 'updateMany', 'replaceOne', 'findOneAndReplace'], async function () {
  const update = this.getUpdate();
  for (const fields of [update, update?.$set, update?.$setOnInsert]) {
    if (fields?.password != null) {
      fields.password = await bcrypt.hash(fields.password, 12);
    }
  }
});

export default mongoose.model('User', userSchema, 'users');
