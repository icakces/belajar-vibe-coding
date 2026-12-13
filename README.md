# Belajar Vibe Coding — ElysiaJS + Drizzle + MySQL

Backend project menggunakan **Bun**, **ElysiaJS**, **Drizzle ORM**, dan **MySQL**.

## Prasyarat
- [Bun](https://bun.sh)
- MySQL server

## Setup
1. Install dependency:
   ```bash
   bun install
   ```
2. Salin `.env.example` menjadi `.env` dan sesuaikan `DATABASE_URL` serta `PORT`:
   ```bash
   cp .env.example .env
   ```
3. Generate dan jalankan migrasi database (pastikan MySQL sudah berjalan):
   ```bash
   bun run db:generate
   bun run db:migrate
   ```

## Menjalankan Server
- Mode development (watch):
  ```bash
  bun run dev
  ```
- Mode production:
  ```bash
  bun run start
  ```

## Endpoint
- `GET /` — Info dasar API
- `GET /health` — Cek status server dan koneksi MySQL
