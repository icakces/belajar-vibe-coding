import { eq } from "drizzle-orm";
import { db } from "../db";
import { session, users } from "../db/schema";

export interface RegisterUserInput {
  name: string;
  email: string;
  password: string;
}

export class EmailAlreadyExistsError extends Error {
  constructor(message = "email sudah terdaftar") {
    super(message);
    this.name = "EmailAlreadyExistsError";
  }
}

function isDuplicateEntryError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const err = error as { code?: string; errno?: number; cause?: unknown };
  if (err.code === "ER_DUP_ENTRY" || err.errno === 1062) {
    return true;
  }

  if (err.cause && typeof err.cause === "object") {
    const cause = err.cause as { code?: string; errno?: number };
    return cause.code === "ER_DUP_ENTRY" || cause.errno === 1062;
  }

  return false;
}

/**
 * Mendaftarkan user baru setelah memastikan email belum terdaftar
 * dan melakukan hashing password menggunakan bcrypt.
 */
export async function registerUser(input: RegisterUserInput): Promise<{ ok: true }> {
  const normalizedName = input.name.trim();
  const normalizedEmail = input.email.trim().toLowerCase();

  const existingUser = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (existingUser.length > 0) {
    throw new EmailAlreadyExistsError();
  }

  const hashedPassword = await Bun.password.hash(input.password, {
    algorithm: "bcrypt",
    cost: 10,
  });

  try {
    await db.insert(users).values({
      name: normalizedName,
      email: normalizedEmail,
      password: hashedPassword,
    });
  } catch (error) {
    if (isDuplicateEntryError(error)) {
      throw new EmailAlreadyExistsError();
    }
    throw error;
  }

  return { ok: true };
}

export interface LoginUserInput {
  email: string;
  password: string;
}

export class InvalidCredentialsError extends Error {
  constructor(message = "email atau password salah") {
    super(message);
    this.name = "InvalidCredentialsError";
  }
}

/**
 * Memverifikasi kredensial user dan membuat session baru dengan token UUID.
 */
export async function loginUser(input: LoginUserInput): Promise<string> {
  const normalizedEmail = input.email.trim().toLowerCase();

  const foundUsers = await db
    .select({ id: users.id, password: users.password })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (foundUsers.length === 0) {
    throw new InvalidCredentialsError();
  }

  const user = foundUsers[0];
  const isPasswordValid = await Bun.password.verify(input.password, user.password);

  if (!isPasswordValid) {
    throw new InvalidCredentialsError();
  }

  const token = crypto.randomUUID();

  await db.insert(session).values({
    token,
    userId: user.id,
  });

  return token;
}

export class UnauthorizedError extends Error {
  constructor(message = "Unauthorized") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export interface CurrentUser {
  id: number;
  name: string;
  email: string;
  created_at: Date;
}

/**
 * Mengambil data user yang sedang login berdasarkan session token.
 */
export async function getCurrentUser(token: string): Promise<CurrentUser> {
  const normalizedToken = token.trim();

  if (!normalizedToken) {
    throw new UnauthorizedError();
  }

  const found = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      createdAt: users.createdAt,
    })
    .from(session)
    .innerJoin(users, eq(session.userId, users.id))
    .where(eq(session.token, normalizedToken))
    .limit(1);

  if (found.length === 0) {
    throw new UnauthorizedError();
  }

  const user = found[0];
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    created_at: user.createdAt,
  };
}

/**
 * Menghapus session berdasarkan token untuk logout user.
 */
export async function logoutUser(token: string): Promise<{ ok: true }> {
  const normalizedToken = token.trim();

  if (!normalizedToken) {
    throw new UnauthorizedError();
  }

  const [result] = await db
    .delete(session)
    .where(eq(session.token, normalizedToken));

  if (!result || result.affectedRows === 0) {
    throw new UnauthorizedError();
  }

  return { ok: true };
}
