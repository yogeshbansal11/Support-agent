import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  // Saved in lowercase, because login lowercases what people type. Otherwise "Priya@..." could never log in.
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['customer', 'staff'], required: true },
});

export const User = mongoose.model('User', userSchema);
