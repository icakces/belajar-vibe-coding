import { Elysia } from "elysia";
import { healthRoute } from "./routes/health";
import { usersRoutes } from "./routes/users-routes";

const port = Number(process.env.PORT ?? 3000);

const app = new Elysia()
  .onError(({ code, error, set }) => {
    if (code === "NOT_FOUND") {
      set.status = 404;
      return { error: "Not Found" };
    }
    if (code === "VALIDATION") {
      set.status = 400;
      return { error: "Input tidak valid" };
    }
    set.status = 500;
    return {
      error: error instanceof Error ? error.message : "Internal Server Error",
    };
  })
  .get("/", () => ({ message: "ElysiaJS + Drizzle + MySQL API" }))
  .use(healthRoute)
  .use(usersRoutes)
  .listen(port);

console.log(`Server running at http://${app.server?.hostname}:${app.server?.port}`);

export type App = typeof app;
