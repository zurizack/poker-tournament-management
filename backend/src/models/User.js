import mongoose from "mongoose";

// Manager accounts — previously an in-memory Map (see userStore.js's prior
// header comment), wiped on every restart/redeploy while every tournament
// they owned stayed intact in Mongo. Moved here so accounts survive restarts
// like everything else does.
const userSchema = new mongoose.Schema(
  {
    // Case-sensitive exact key, same as the old Map's string key — a unique
    // index enforces it under concurrent signups instead of only the
    // check-then-create race in index.js's signup route.
    username: { type: String, required: true, unique: true },
    passwordHash: { type: String, default: null },
    // sparse: most local accounts never set this; only Google-linked ones do,
    // and a plain unique index would otherwise reject a second null value.
    googleId: { type: String, default: null, index: true, sparse: true },
    email: { type: String, default: null },
    displayName: { type: String, default: null },
  },
  { timestamps: true },
);

export const User = mongoose.model("User", userSchema);
