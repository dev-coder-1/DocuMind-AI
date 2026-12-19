
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

import {
  findUserByEmail,
  createUser,
} from "../repositories/user.repository.js";

// REGISTER USER
export const registerUser = async ({ email, password }) => {
  if (!email || !password) {
    throw Object.assign(
      new Error("Email and password are required"),
      { statusCode: 400 }
    );
  }

  const normalizedEmail = email.trim().toLowerCase();

  if (password.length < 8) {
    throw Object.assign(
      new Error("Password must contain at least 8 characters"),
      { statusCode: 400 }
    );
  }

  const existingUser = await findUserByEmail(normalizedEmail);

  if (existingUser) {
    throw Object.assign(
      new Error("Email is already registered"),
      { statusCode: 409 }
    );
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const user = await createUser({
    email: normalizedEmail,
    passwordHash,
  });

  const token = jwt.sign(
    { sub: user.id },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "15m" }
  );

  return { user, token };
};


// LOGIN USER
export const loginUser = async ({ email, password }) => {
  // 1. Validate input
  if (!email || !password) {
    throw Object.assign(
      new Error("Email and password are required"),
      { statusCode: 400 }
    );
  }

  // 2. Normalize email
  const normalizedEmail = email.trim().toLowerCase();

  // 3. Find user in PostgreSQL
  const user = await findUserByEmail(normalizedEmail);

  if (!user) {
    throw Object.assign(
      new Error("Invalid email or password"),
      { statusCode: 401 }
    );
  }

  // 4. Compare entered password with stored bcrypt hash
  const isPasswordValid = await bcrypt.compare(
    password,
    user.passwordHash
  );

  if (!isPasswordValid) {
    throw Object.assign(
      new Error("Invalid email or password"),
      { statusCode: 401 }
    );
  }

  // 5. Generate JWT using actual database user ID
  const token = jwt.sign(
    { sub: user.id },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "15m" }
  );

  // 6. Never return passwordHash
  return {
    user: {
      id: user.id,
      email: user.email,
      createdAt: user.createdAt,
    },
    token,
  };
};
