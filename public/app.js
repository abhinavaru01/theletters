const app = document.getElementById("app");
const nav = document.getElementById("nav");

const store = {
  get token() { return localStorage.getItem("token"); },
  get handle() { return localStorage.getItem("handle"); },
  set({ token, handle }) { localStorage.setItem("token", token); localStorage.setItem("handle", handle); },
  clear() { localStorage.removeItem("token"); localStorage.removeItem("handle"); },
};

async function api(path, options = {}) {
  const headers = { "content-type": "application/json" };
  if (store.token) headers.authorization = `Bearer ${store.token}`;
  const res = await fetch(`/api/${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed.");
  return data;
}

const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const render = (md) => DOMPurify.sanitize(marked.parse(md, { breaks: true }));
const when = (iso) => new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
const go = (hash) => { location.hash = hash; };
const excerpt = (md) => {
  const text = md.replace(/[#>*_`~\-]/g, "").replace(/\s+/g, " ").trim();
  return text.length > 160 ? `${text.slice(0, 160)}…` : text;
};

function renderNav() {
  if (store.token) {
    nav.innerHTML = `
      <a href="#/write" class="btn">Write</a>
      <a href="#/u/${esc(store.handle)}">${esc(store.handle)}</a>
      <button id="logout">Sign out</button>`;
    document.getElementById("logout").onclick = () => { store.clear(); renderNav(); go("#/"); };
  } else {
    nav.innerHTML = `<a href="#/signin">Sign in</a>`;
  }
}

async function feed() {
  app.innerHTML = `<p class="lead">A quiet place for essays, poetry, and long-form writing.</p><div id="list"></div>`;
  try {
    const posts = await api("posts");
    const list = document.getElementById("list");
    if (!posts.length) { list.innerHTML = `<p class="empty">Nothing here yet. Be the first to write.</p>`; return; }
    list.innerHTML = posts.map((p) => `
      <div class="feed-item">
        <h2><a href="#/p/${p.id}">${esc(p.title)}</a></h2>
        <p class="excerpt">${esc(excerpt(p.excerpt))}</p>
        <div class="meta"><a href="#/u/${esc(p.handle)}">${esc(p.handle)}</a> · ${when(p.created_at)} · ${p.comment_count} ${p.comment_count === 1 ? "comment" : "comments"}</div>
      </div>`).join("");
  } catch (e) {
    app.innerHTML = `<p class="notice">${esc(e.message)}</p>`;
  }
}

async function post(id) {
  app.innerHTML = `<p class="empty">Loading…</p>`;
  try {
    const p = await api(`posts/${id}`);
    const mine = store.handle === p.handle;
    app.innerHTML = `
      <article>
        <h1 class="post-title">${esc(p.title)}</h1>
        <div class="meta"><a href="#/u/${esc(p.handle)}">${esc(p.handle)}</a> · ${when(p.created_at)}${p.updated_at !== p.created_at ? " · edited" : ""}</div>
        <div class="post-body">${render(p.body)}</div>
        ${mine ? `<div class="owner-actions"><a class="btn ghost" href="#/edit/${p.id}">Edit</a><button class="btn danger" id="del">Delete</button></div>` : ""}
      </article>
      <h3 class="section-title">Comments</h3>
      <div id="comments"></div>
      ${store.token ? `
        <form id="comment-form" style="margin-top:20px">
          <textarea name="body" rows="3" placeholder="Leave a comment" required></textarea>
          <div><button class="btn" type="submit">Comment</button></div>
        </form>` : `<p class="hint"><a href="#/signin">Sign in</a> to comment.</p>`}`;

    const comments = document.getElementById("comments");
    comments.innerHTML = p.comments.length
      ? p.comments.map((c) => `
        <div class="comment">
          <div class="meta"><a href="#/u/${esc(c.handle)}">${esc(c.handle)}</a> · ${when(c.created_at)}</div>
          <div class="body">${esc(c.body)}</div>
        </div>`).join("")
      : `<p class="empty">No comments yet.</p>`;

    if (mine) document.getElementById("del").onclick = async () => {
      if (!confirm("Delete this post?")) return;
      await api(`posts/${p.id}`, { method: "DELETE" });
      go("#/");
    };

    const form = document.getElementById("comment-form");
    if (form) form.onsubmit = async (e) => {
      e.preventDefault();
      const body = form.body.value.trim();
      const btn = form.querySelector("button");
      if (!body || btn.disabled) return;
      btn.disabled = true;
      try { await api(`posts/${p.id}/comments`, { method: "POST", body: JSON.stringify({ body }) }); post(id); }
      catch (err) { alert(err.message); btn.disabled = false; }
    };
  } catch (e) {
    app.innerHTML = `<p class="notice">${esc(e.message)}</p>`;
  }
}

function editor(existing) {
  if (!store.token) return go("#/signin");
  const title = existing ? existing.title : "";
  const body = existing ? existing.body : "";
  app.innerHTML = `
    <form id="editor">
      <input class="editor-title" name="title" placeholder="Title" value="${esc(title)}" maxlength="200" required />
      <textarea class="editor-body" name="body" placeholder="Write here. Markdown is welcome." required>${esc(body)}</textarea>
      <p class="hint">Supports Markdown — <code>*italic*</code>, <code>**bold**</code>, <code>&gt; quotes</code>, headings and lists.</p>
      <div class="row"><button class="btn" type="submit">${existing ? "Save changes" : "Publish"}</button><span id="err" class="notice"></span></div>
    </form>`;
  const form = document.getElementById("editor");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button");
    if (btn.disabled) return;
    btn.disabled = true;
    const payload = JSON.stringify({ title: form.title.value.trim(), body: form.body.value.trim() });
    try {
      const res = existing
        ? await api(`posts/${existing.id}`, { method: "PUT", body: payload })
        : await api("posts", { method: "POST", body: payload });
      go(`#/p/${res.id}`);
    } catch (err) { document.getElementById("err").textContent = err.message; btn.disabled = false; }
  };
}

async function editPost(id) {
  try { editor(await api(`posts/${id}`)); }
  catch (e) { app.innerHTML = `<p class="notice">${esc(e.message)}</p>`; }
}

async function profile(handle) {
  app.innerHTML = `<p class="empty">Loading…</p>`;
  try {
    const u = await api(`users/${handle}`);
    app.innerHTML = `
      <h1>${esc(u.handle)}</h1>
      <p class="lead">Joined ${when(u.created_at)} · ${u.posts.length} ${u.posts.length === 1 ? "post" : "posts"}</p>
      <div>${u.posts.length ? u.posts.map((p) => `
        <div class="feed-item">
          <h2><a href="#/p/${p.id}">${esc(p.title)}</a></h2>
          <div class="meta">${when(p.created_at)}</div>
        </div>`).join("") : `<p class="empty">No posts yet.</p>`}</div>`;
  } catch (e) {
    app.innerHTML = `<p class="notice">${esc(e.message)}</p>`;
  }
}

function authView(mode) {
  const signup = mode === "signup";
  app.innerHTML = `
    <h1>${signup ? "Create an account" : "Sign in"}</h1>
    <p class="lead">No email, no names. Just a handle and a password.</p>
    <form id="auth">
      <div><label>Handle</label><input name="handle" autocomplete="off" maxlength="32" required /></div>
      <div><label>Password</label><input name="password" type="password" minlength="6" required /></div>
      <div class="row"><button class="btn" type="submit">${signup ? "Create account" : "Sign in"}</button><span id="err" class="notice"></span></div>
    </form>
    <p class="hint" style="margin-top:20px">${signup
      ? `Already have one? <a href="#/signin">Sign in</a>`
      : `New here? <a href="#/signup">Create an account</a>`}</p>`;
  const form = document.getElementById("auth");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button");
    if (btn.disabled) return;
    btn.disabled = true;
    const payload = JSON.stringify({ handle: form.handle.value.trim(), password: form.password.value });
    try {
      const res = await api(signup ? "signup" : "login", { method: "POST", body: payload });
      store.set(res);
      renderNav();
      go("#/");
    } catch (err) { document.getElementById("err").textContent = err.message; btn.disabled = false; }
  };
}

function route() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  window.scrollTo(0, 0);
  if (!parts.length) return feed();
  const [head, arg] = parts;
  if (head === "p" && arg) return post(arg);
  if (head === "u" && arg) return profile(arg);
  if (head === "write") return editor();
  if (head === "edit" && arg) return editPost(arg);
  if (head === "signin") return authView("login");
  if (head === "signup") return authView("signup");
  feed();
}

window.addEventListener("hashchange", route);
renderNav();
route();
