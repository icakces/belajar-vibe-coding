import { describe, expect, it, mock, beforeEach } from "bun:test";
import { Elysia } from "elysia";

let mockExistingUsers: Array<{ id: number }> = [];
let insertedValues: Array<{ name: string; email: string; password: string }> = [];

mock.module("../db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => mockExistingUsers,
        }),
      }),
    }),
    insert: () => ({
      values: async (val: { name: string; email: string; password: string }) => {
        insertedValues.push(val);
        return [{ insertId: 1 }];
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
    mockExistingUsers = [];
    insertedValues = [];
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
    expect(insertedValues).toHaveLength(1);
    expect(insertedValues[0].name).toBe("Velo");
    expect(insertedValues[0].email).toBe("velo@email.com");
    expect(insertedValues[0].password).toMatch(/^\$2[ab]\$/);
    expect(await Bun.password.verify("rahasia", insertedValues[0].password)).toBe(true);
  });

  it("mengembalikan 409 jika email sudah terdaftar", async () => {
    mockExistingUsers = [{ id: 1 }];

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
    expect(insertedValues).toHaveLength(0);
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
