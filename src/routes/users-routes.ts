import { Elysia, t } from "elysia";
import {
  EmailAlreadyExistsError,
  getCurrentUser,
  InvalidCredentialsError,
  loginUser,
  logoutUser,
  registerUser,
  UnauthorizedError,
} from "../services/users-services";

function extractBearerToken(authorizationHeader?: string): string | null {
  if (!authorizationHeader) {
    return null;
  }
  const match = authorizationHeader.trim().match(/^Bearer\s+(\S+)$/i);
  return match?.[1] ?? null;
}

async function withBearerAuth<T>(
  authorizationHeader: string | undefined,
  set: { status?: number | string },
  action: (token: string) => Promise<{ status: number; body: T }>,
): Promise<{ error: string } | T> {
  const token = extractBearerToken(authorizationHeader);
  if (!token) {
    set.status = 401;
    return { error: "Unauthorized" };
  }

  try {
    const result = await action(token);
    set.status = result.status;
    return result.body;
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      set.status = 401;
      return { error: error.message };
    }
    throw error;
  }
}

export const usersRoutes = new Elysia({ prefix: "/api/users" })
  .post(
    "/",
    async ({ body, set }) => {
      try {
        await registerUser(body);
        set.status = 201;
        return { data: "OK" };
      } catch (error) {
        if (error instanceof EmailAlreadyExistsError) {
          set.status = 409;
          return { error: error.message };
        }
        throw error;
      }
    },
    {
      body: t.Object({
        name: t.String({ minLength: 1, maxLength: 255 }),
        email: t.String({ format: "email", maxLength: 255 }),
        password: t.String({ minLength: 1 }),
      }),
    },
  )
  .post(
    "/login",
    async ({ body, set }) => {
      try {
        const token = await loginUser(body);
        set.status = 200;
        return { data: token };
      } catch (error) {
        if (error instanceof InvalidCredentialsError) {
          set.status = 401;
          return { error: error.message };
        }
        throw error;
      }
    },
    {
      body: t.Object({
        email: t.String({ format: "email", maxLength: 255 }),
        password: t.String({ minLength: 1 }),
      }),
    },
  )
  .get("/current", ({ headers, set }) =>
    withBearerAuth(headers.authorization, set, async (token) => {
      const user = await getCurrentUser(token);
      return { status: 200, body: { data: user } };
    }),
  )
  .delete("/logout", ({ headers, set }) =>
    withBearerAuth(headers.authorization, set, async (token) => {
      await logoutUser(token);
      return { status: 200, body: { data: "OK" } };
    }),
  );
