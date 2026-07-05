const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { PGlite } = require("@electric-sql/pglite");

process.env.JWT_SECRET = "test-secret";
process.env.DATABASE_URL = "memory";

let db;
const sqlFn = async (strings, ...values) => {
  let text = "";
  strings.forEach((s, i) => { text += s + (i < values.length ? `$${i + 1}` : ""); });
  const res = await db.query(text, values);
  return res.rows;
};

const Module = require("node:module");
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "@neondatabase/serverless") return { neon: () => sqlFn };
  return origLoad.call(this, request, ...rest);
};

const { handler } = require("../netlify/functions/api");

const call = (method, urlPath, body, token) => handler({
  httpMethod: method,
  path: `/api/${urlPath}`,
  headers: token ? { authorization: `Bearer ${token}` } : {},
  body: body ? JSON.stringify(body) : null,
});

async function main() {
  db = new PGlite();
  await db.exec(fs.readFileSync(path.join(__dirname, "..", "schema.sql"), "utf8"));

  let res = await call("POST", "signup", { handle: "wanderer", password: "secret123" });
  assert.equal(res.statusCode, 200, "signup succeeds");
  const alice = JSON.parse(res.body).token;

  res = await call("POST", "signup", { handle: "wanderer", password: "secret123" });
  assert.equal(res.statusCode, 409, "duplicate handle rejected");

  res = await call("POST", "signup", { handle: "no", password: "secret123" });
  assert.equal(res.statusCode, 400, "short handle rejected");

  res = await call("POST", "login", { handle: "wanderer", password: "wrong" });
  assert.equal(res.statusCode, 401, "bad password rejected");

  res = await call("POST", "posts", { title: "On Silence", body: "*A short essay.*" });
  assert.equal(res.statusCode, 401, "publishing needs auth");

  res = await call("POST", "posts", { title: "On Silence", body: "*A short essay.*" }, alice);
  assert.equal(res.statusCode, 200, "authed publish works");
  const postId = JSON.parse(res.body).id;

  res = await call("GET", "posts");
  assert.equal(res.statusCode, 200);
  assert.equal(JSON.parse(res.body).length, 1, "feed lists the post");

  res = await call("GET", `posts/${postId}`);
  assert.equal(JSON.parse(res.body).title, "On Silence", "post reads back");

  res = await call("POST", "signup", { handle: "reader", password: "secret123" });
  const bob = JSON.parse(res.body).token;

  res = await call("PUT", `posts/${postId}`, { title: "Hijacked", body: "x" }, bob);
  assert.equal(res.statusCode, 403, "non-owner cannot edit");

  res = await call("PUT", `posts/${postId}`, { title: "On Silence, revised", body: "*Longer now.*" }, alice);
  assert.equal(res.statusCode, 200, "owner edits");

  res = await call("POST", `posts/${postId}/comments`, { body: "This moved me." }, bob);
  assert.equal(res.statusCode, 200, "comment added");

  res = await call("GET", `posts/${postId}`);
  assert.equal(JSON.parse(res.body).comments.length, 1, "comment shows on post");

  res = await call("GET", "users/wanderer");
  assert.equal(JSON.parse(res.body).posts.length, 1, "profile lists posts");

  res = await call("DELETE", `posts/${postId}`, null, bob);
  assert.equal(res.statusCode, 403, "non-owner cannot delete");

  res = await call("DELETE", `posts/${postId}`, null, alice);
  assert.equal(res.statusCode, 200, "owner deletes");

  res = await call("GET", "posts");
  assert.equal(JSON.parse(res.body).length, 0, "feed empty after delete");

  console.log("All API tests passed.");
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
