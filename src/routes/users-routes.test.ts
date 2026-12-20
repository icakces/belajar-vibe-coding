import { describe, expect, it, mock, beforeEach } from "bun:test";
import { Elysia } from "elysia";
import { session, users } from "../db/schema";

let mockFoundUsers: Array<{ id: number; password?: string }> = [];
let mockCurrentUsers: Array<{ id: number; name: string; email: string; createdAt: Date }> = [];
let insertedUsers: Array<{ name: string; email: string; password: string }> = [];
let insertedSessions: Array<{ token: string; userId: number }> = [];
let mockDeleteAffectedRows = 1;
let deleteCalls = 0;
let deletedTables: unknown[] = [];
let deleteWhereCalled = false;

mock.module("../db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => mockFoundUsers,
        }),
        innerJoin: () => ({
          where: () => ({
            limit: async () => mockCurrentUsers,
          }),
        }),
      }),
    }),
    insert: (table: unknown) => ({
      values: async (val: unknown) => {
        if (table === users) {
          insertedUsers.push(val as { name: string; email: string; password: string });
        } else if (table === session) {
          insertedSessions.push(val as { token: string; userId: number });
        }
        return [{ insertId: 1 }];
      },
    }),
    delete: (table: unknown) => ({
      where: async (condition: unknown) => {
        deleteCalls += 1;
        deletedTables.push(table);
        deleteWhereCalled = Boolean(condition);
        return [{ affectedRows: mockDeleteAffectedRows }];
      },
    }),
  },
}));

const { usersRoutes } = await import("./users-routes");

const testApp = new Elysia()
  .onError(({ code, set }) => {
    if (code === "VALIDATION") {
      set.status = 400;
      return { error: "Input tidak valid" };
    }
    set.status = 500;
    return { error: "Internal Server Error" };
  })
  .use(usersRoutes);

describe("POST /api/users", () => {
  beforeEach(() => {
    mockFoundUsers = [];
    insertedUsers = [];
    insertedSessions = [];
  });

  it("berhasil mendaftarkan user baru dan meng-hash password dengan bcrypt", async () => {
    const response = await testApp.handle(
      new Request("http://localhost/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Velo",
          email: "velo@email.com",
          password: "rahasia",
        }),
      }),
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ data: "OK" });
    expect(insertedUsers).toHaveLength(1);
    expect(insertedUsers[0].name).toBe("Velo");
    expect(insertedUsers[0].email).toBe("velo@email.com");
    expect(insertedUsers[0].password).toMatch(/^\$2[ab]\$/);
    expect(await Bun.password.verify("rahasia", insertedUsers[0].password)).toBe(true);
  });

  it("mengembalikan 409 jika email sudah terdaftar", async () => {
    mockFoundUsers = [{ id: 1 }];

    const response = await testApp.handle(
      new Request("http://localhost/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Velo",
          email: "velo@email.com",
          password: "rahasia",
        }),
      }),
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "email sudah terdaftar" });
    expect(insertedUsers).toHaveLength(0);
  });

  it("mengembalikan 400 jika input tidak valid", async () => {
    const response = await testApp.handle(
      new Request("http://localhost/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Velo",
          email: "bukan-email",
          password: "",
        }),
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Input tidak valid" });
  });
});

describe("POST /api/users/login", () => {
  beforeEach(() => {
    mockFoundUsers = [];
    insertedUsers = [];
    insertedSessions = [];
  });

  it("berhasil login dan menyimpan session token UUID", async () => {
    const hashedPassword = await Bun.password.hash("rahasia", {
      algorithm: "bcrypt",
      cost: 10,
    });
    mockFoundUsers = [{ id: 7, password: hashedPassword }];

    const response = await testApp.handle(
      new Request("http://localhost/api/users/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "VELO@email.com",
          password: "rahasia",
        }),
      }),
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: string };
    expect(body.data).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(insertedSessions).toHaveLength(1);
    expect(insertedSessions[0]).toEqual({
      token: body.data,
      userId: 7,
    });
  });

  it("mengembalikan 401 jika email tidak ditemukan", async () => {
    mockFoundUsers = [];

    const response = await testApp.handle(
      new Request("http://localhost/api/users/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "tidakada@email.com",
          password: "rahasia",
        }),
      }),
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "email atau password salah" });
    expect(insertedSessions).toHaveLength(0);
  });

  it("mengembalikan 401 jika password salah", async () => {
    const hashedPassword = await Bun.password.hash("rahasia", {
      algorithm: "bcrypt",
      cost: 10,
    });
    mockFoundUsers = [{ id: 7, password: hashedPassword }];

    const response = await testApp.handle(
      new Request("http://localhost/api/users/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "velo@email.com",
          password: "salah",
        }),
      }),
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "email atau password salah" });
    expect(insertedSessions).toHaveLength(0);
  });

  it("mengembalikan 400 jika input login tidak valid", async () => {
    const response = await testApp.handle(
      new Request("http://localhost/api/users/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "bukan-email",
          password: "",
        }),
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Input tidak valid" });
  });
});

describe("GET /api/users/current", () => {
  beforeEach(() => {
    mockCurrentUsers = [];
  });

  it("berhasil mengambil data user dengan Authorization: Bearer <token>", async () => {
    const createdAt = new Date("2026-12-20T12:00:00.000Z");
    mockCurrentUsers = [
      {
        id: 1,
        name: "Velo",
        email: "velo@email.com",
        createdAt,
      },
    ];

    const response = await testApp.handle(
      new Request("http://localhost/api/users/current", {
        method: "GET",
        headers: {
          Authorization: "Bearer 550e8400-e29b-41d4-a716-446655440000",
        },
      }),
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: Record<string, unknown> };
    expect(body).toEqual({
      data: {
        id: 1,
        name: "Velo",
        email: "velo@email.com",
        created_at: createdAt.toISOString(),
      },
    });
    expect(body.data.password).toBeUndefined();
  });

  it("tetap menerima prefix bearer huruf kecil", async () => {
    const createdAt = new Date("2026-12-20T12:00:00.000Z");
    mockCurrentUsers = [
      {
        id: 1,
        name: "Velo",
        email: "velo@email.com",
        createdAt,
      },
    ];

    const response = await testApp.handle(
      new Request("http://localhost/api/users/current", {
        method: "GET",
        headers: {
          authorization: "bearer 550e8400-e29b-41d4-a716-446655440000",
        },
      }),
    );

    expect(response.status).toBe(200);
  });

  it("mengembalikan 401 jika tanpa header Authorization", async () => {
    const response = await testApp.handle(
      new Request("http://localhost/api/users/current", {
        method: "GET",
      }),
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
  });

  it("mengembalikan 401 jika format header Authorization salah", async () => {
    const response = await testApp.handle(
      new Request("http://localhost/api/users/current", {
        method: "GET",
        headers: {
          Authorization: "Basic abc123",
        },
      }),
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
  });

  it("mengembalikan 401 jika token tidak ditemukan di tabel session", async () => {
    mockCurrentUsers = [];

    const response = await testApp.handle(
      new Request("http://localhost/api/users/current", {
        method: "GET",
        headers: {
          Authorization: "Bearer token-tidak-valid",
        },
      }),
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
  });
});

describe("DELETE /api/users/logout", () => {
  beforeEach(() => {
    mockDeleteAffectedRows = 1;
    deleteCalls = 0;
    deletedTables = [];
    deleteWhereCalled = false;
  });

  it("berhasil logout dengan Authorization: Bearer <token>", async () => {
    const response = await testApp.handle(
      new Request("http://localhost/api/users/logout", {
        method: "DELETE",
        headers: {
          Authorization: "Bearer 550e8400-e29b-41d4-a716-446655440000",
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: "OK" });
    expect(deleteCalls).toBe(1);
    expect(deletedTables).toEqual([session]);
    expect(deleteWhereCalled).toBe(true);
  });

  it("tetap menerima prefix bearer huruf kecil", async () => {
    const response = await testApp.handle(
      new Request("http://localhost/api/users/logout", {
        method: "DELETE",
        headers: {
          authorization: "bearer 550e8400-e29b-41d4-a716-446655440000",
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: "OK" });
    expect(deleteCalls).toBe(1);
  });

  it("mengembalikan 401 jika tanpa header Authorization", async () => {
    const response = await testApp.handle(
      new Request("http://localhost/api/users/logout", {
        method: "DELETE",
      }),
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
    expect(deleteCalls).toBe(0);
  });

  it("mengembalikan 401 jika format header Authorization salah", async () => {
    const response = await testApp.handle(
      new Request("http://localhost/api/users/logout", {
        method: "DELETE",
        headers: {
          Authorization: "Basic abc123",
        },
      }),
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
    expect(deleteCalls).toBe(0);
  });

  it("mengembalikan 401 jika token setelah Bearer hanya berisi spasi", async () => {
    const response = await testApp.handle(
      new Request("http://localhost/api/users/logout", {
        method: "DELETE",
        headers: {
          Authorization: "Bearer   ",
        },
      }),
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
    expect(deleteCalls).toBe(0);
  });

  it("mengembalikan 401 jika token mengandung spasi internal", async () => {
    const response = await testApp.handle(
      new Request("http://localhost/api/users/logout", {
        method: "DELETE",
        headers: {
          Authorization: "Bearer abc def",
        },
      }),
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
    expect(deleteCalls).toBe(0);
  });

  it("mengembalikan 401 jika token tidak ditemukan di tabel session", async () => {
    mockDeleteAffectedRows = 0;

    const response = await testApp.handle(
      new Request("http://localhost/api/users/logout", {
        method: "DELETE",
        headers: {
          Authorization: "Bearer token-tidak-valid",
        },
      }),
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
    expect(deleteCalls).toBe(1);
  });
});
