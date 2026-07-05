# Theletters

A minimal publishing platform for essays, poetry, and long-form writing. Sign up with just a handle and a password, publish in Markdown, and read other people's work.

## Features

- Handle + password accounts — no email, no personal data
- Write, edit, and delete posts with Markdown formatting
- Comments on every post
- A public feed of recent writing
- Individual post pages and per-author profiles

## Stack

- Static frontend (HTML, CSS, vanilla JS) served by Netlify
- API as a single Netlify Function
- Postgres database on Neon
- Passwords hashed with bcrypt, sessions via JWT

## Setup

1. **Database.** Create a free Postgres database at [neon.tech](https://neon.tech) and copy its connection string. Run the contents of `schema.sql` once (Neon's SQL editor works).

2. **Environment.** Copy `.env.example` to `.env` and fill in:
   - `DATABASE_URL` — the Neon connection string
   - `JWT_SECRET` — any long random string

3. **Install and run locally.**
   ```
   npm install
   npm run dev
   ```
   This starts the site with functions at `http://localhost:8888`.

## Deploy to Netlify

1. Push this repository to GitHub.
2. In Netlify, choose **Add new site → Import an existing project** and pick the repo.
3. Leave the build command empty; the publish directory (`public`) and functions directory are read from `netlify.toml`.
4. Under **Site settings → Environment variables**, add `DATABASE_URL` and `JWT_SECRET`.
5. Deploy.

## Structure

```
public/            static frontend
  index.html
  style.css
  app.js
netlify/functions/
  api.js           all API routes
schema.sql         database tables
netlify.toml       build and routing config
```
