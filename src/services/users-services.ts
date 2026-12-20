import { eq } from "drizzle-orm";
import { db } from "../db";
import { users } from "../db/schema";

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
