import { User } from "./models/User.js";

// Mongo-backed manager account registry — every function here is now async.
// Previously an in-memory Map, wiped on every restart; see models/User.js.

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function createUser({ username, passwordHash = null, googleId = null, email = null, displayName = null }) {
  try {
    const user = await User.create({ username, passwordHash, googleId, email, displayName });
    return user.toObject();
  } catch (err) {
    if (err.code === 11000) throw new Error("Username already taken");
    throw err;
  }
}

// Exact, case-sensitive match on username — same semantics as the old Map's
// string key (unlike findUserByEmail below, which is case-insensitive).
export async function findUser(username) {
  if (!username) return null;
  return User.findOne({ username }).lean();
}

export async function findUserByGoogleId(googleId) {
  if (!googleId) return null;
  return User.findOne({ googleId }).lean();
}

// Matches against either the user's email field or their username — Google
// sign-in uses the email as the username, so this covers both that case and
// any local account whose email field happens to be set. Case-insensitive,
// same as the original in-memory implementation.
export async function findUserByEmail(email) {
  const normalized = (email || "").trim().toLowerCase();
  if (!normalized) return null;
  const pattern = new RegExp(`^${escapeRegex(normalized)}$`, "i");
  return User.findOne({ $or: [{ username: pattern }, { email: pattern }] }).lean();
}

// Persists linking a Google identity onto an existing local account found by
// email — a real update, not an in-memory mutation, since findUser/
// findUserByEmail return detached lean objects that writing to in process
// would silently never reach Mongo. displayName is only backfilled when the
// caller resolves it to a non-null value (i.e. the account didn't already
// have one) — see the /auth/google/callback route.
export async function linkGoogleAccount(username, { googleId, displayName }) {
  const update = { googleId };
  if (displayName !== undefined) update.displayName = displayName;
  return User.findOneAndUpdate({ username }, { $set: update }, { new: true }).lean();
}
