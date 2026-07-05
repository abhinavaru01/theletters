const { neon } = require("@neondatabase/serverless");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const sql = neon(process.env.DATABASE_URL);
const SECRET = process.env.JWT_SECRET;

const json = (statusCode, body) => ({
  statusCode,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

const auth = (event) => {
  const header = event.headers.authorization || event.headers.Authorization || "";
  const token = header.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  try {
    return jwt.verify(token, SECRET);
  } catch {
    return null;
  }
};

const clean = (value, max) => {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
};

exports.handler = async (event) => {
  try {
    const segments = event.path.replace(/^\/(api|\.netlify\/functions\/api)\/?/, "").split("/").filter(Boolean);
    const method = event.httpMethod;
    const data = event.body ? JSON.parse(event.body) : {};

    if (method === "POST" && segments[0] === "signup") {
      const handle = clean(data.handle, 32);
      const password = clean(data.password, 200);
      if (!/^[a-zA-Z0-9_]{3,32}$/.test(handle)) return json(400, { error: "Handle must be 3-32 letters, numbers or underscores." });
      if (password.length < 6) return json(400, { error: "Password must be at least 6 characters." });
      const existing = await sql`select id from users where handle = ${handle}`;
      if (existing.length) return json(409, { error: "That handle is taken." });
      const hash = await bcrypt.hash(password, 10);
      const rows = await sql`insert into users (handle, password_hash) values (${handle}, ${hash}) returning id, handle`;
      const user = rows[0];
      const token = jwt.sign({ id: user.id, handle: user.handle }, SECRET, { expiresIn: "30d" });
      return json(200, { token, handle: user.handle });
    }

    if (method === "POST" && segments[0] === "login") {
      const handle = clean(data.handle, 32);
      const password = clean(data.password, 200);
      const rows = await sql`select id, handle, password_hash from users where handle = ${handle}`;
      if (!rows.length || !(await bcrypt.compare(password, rows[0].password_hash))) return json(401, { error: "Invalid handle or password." });
      const user = rows[0];
      const token = jwt.sign({ id: user.id, handle: user.handle }, SECRET, { expiresIn: "30d" });
      return json(200, { token, handle: user.handle });
    }

    if (segments[0] === "posts") {
      if (method === "GET" && !segments[1]) {
        const rows = await sql`
          select p.id, p.title, left(p.body, 300) as excerpt, p.created_at, u.handle,
            (select count(*) from comments c where c.post_id = p.id) as comment_count
          from posts p join users u on u.id = p.user_id
          order by p.created_at desc limit 50`;
        return json(200, rows);
      }

      if (method === "POST" && !segments[1]) {
        const user = auth(event);
        if (!user) return json(401, { error: "Sign in to publish." });
        const title = clean(data.title, 200);
        const body = clean(data.body, 40000);
        if (!title || !body) return json(400, { error: "Title and body are required." });
        const rows = await sql`insert into posts (user_id, title, body) values (${user.id}, ${title}, ${body}) returning id`;
        return json(200, { id: rows[0].id });
      }

      const id = Number(segments[1]);
      if (!Number.isInteger(id)) return json(404, { error: "Not found." });

      if (method === "GET") {
        const rows = await sql`
          select p.id, p.title, p.body, p.created_at, p.updated_at, p.user_id, u.handle
          from posts p join users u on u.id = p.user_id where p.id = ${id}`;
        if (!rows.length) return json(404, { error: "Not found." });
        const comments = await sql`
          select c.id, c.body, c.created_at, u.handle
          from comments c join users u on u.id = c.user_id
          where c.post_id = ${id} order by c.created_at`;
        return json(200, { ...rows[0], comments });
      }

      if (method === "PUT") {
        const user = auth(event);
        if (!user) return json(401, { error: "Sign in to edit." });
        const owner = await sql`select user_id from posts where id = ${id}`;
        if (!owner.length) return json(404, { error: "Not found." });
        if (owner[0].user_id !== user.id) return json(403, { error: "Not your post." });
        const title = clean(data.title, 200);
        const body = clean(data.body, 40000);
        if (!title || !body) return json(400, { error: "Title and body are required." });
        await sql`update posts set title = ${title}, body = ${body}, updated_at = now() where id = ${id}`;
        return json(200, { id });
      }

      if (method === "DELETE") {
        const user = auth(event);
        if (!user) return json(401, { error: "Sign in to delete." });
        const owner = await sql`select user_id from posts where id = ${id}`;
        if (!owner.length) return json(404, { error: "Not found." });
        if (owner[0].user_id !== user.id) return json(403, { error: "Not your post." });
        await sql`delete from posts where id = ${id}`;
        return json(200, { ok: true });
      }

      if (method === "POST" && segments[2] === "comments") {
        const user = auth(event);
        if (!user) return json(401, { error: "Sign in to comment." });
        const body = clean(data.body, 4000);
        if (!body) return json(400, { error: "Comment cannot be empty." });
        const rows = await sql`insert into comments (post_id, user_id, body) values (${id}, ${user.id}, ${body}) returning id`;
        return json(200, { id: rows[0].id });
      }
    }

    if (method === "GET" && segments[0] === "users" && segments[1]) {
      const handle = clean(segments[1], 32);
      const users = await sql`select id, handle, created_at from users where handle = ${handle}`;
      if (!users.length) return json(404, { error: "Not found." });
      const posts = await sql`
        select id, title, created_at from posts where user_id = ${users[0].id} order by created_at desc`;
      return json(200, { handle: users[0].handle, created_at: users[0].created_at, posts });
    }

    return json(404, { error: "Not found." });
  } catch (err) {
    return json(500, { error: "Something went wrong." });
  }
};
