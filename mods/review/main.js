// Review: a side panel for reading diffs. Closed it takes no room: the GitHub icon
// in the pill-tabs mod opens it (see asked()). It has four tabs: PRs (GitHub, through gh), Local (not committed), Branch (since the main branch)
// and Files (the tree). Files start folded; mark an open one seen and the next one opens. Click a
// line to leave a note; the notes go together to the tab's agent.
// Keys while it has the keyboard: j/k file, Enter open/fold, Space seen, 1-4 tabs, e editor,
// w wide, r read again, Ctrl+F or / find (Enter next, Shift+Enter previous), Esc back to the terminal, q close.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, v_virtual_list, VirtualListScrollHandle, InputState, Input, Editor, EditorState } from "gpui-base";
import { spaces, panes, agents, focused, layout, run, hc, theme, settings, window, readTextFile, nextCommand, checking, notify, exec, shared } from "herdr";
import * as git from "./git.js";
import { ROW, HUNK, FILE, NOTE_ROW, diffItems, findRows, noteKey, buildTree, treeRows, marksOf, checksOf, ago, notesMessage, extOf } from "./model.js";

const NODE = "review", WIDE = 900, NORMAL = 520;
const TABS = [["prs", "PRs"], ["local", "Local"], ["branch", "Branch"], ["files", "Files"]];
const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", toml: "yaml", jsonc: "json", svelte: "html", vue: "html" };
const alpha = (color, hex) => color.slice(0, 7) + hex;   // theme colors may carry alpha already
const icon = (name, size, color) => svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none().text_color(color);
const base = (path) => path.split("/").pop();
const kept = (name, other) => { try { return JSON.parse(localStorage.getItem(name)) ?? other; } catch { return other; } };
const keep = (name, value) => { if (!checking()) localStorage.setItem(name, JSON.stringify(value)); };

function node(at = layout(), id = NODE) {
  if (at?.id === id) return at;
  for (const c of at?.children ?? []) { const found = node(c, id); if (found) return found; }
  return null;
}

function place() {
  const space = spaces().find(s => s.active), f = focused();
  const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder || null, on: space?.machine ?? null };
}

const prPage = (p) => `pr:${p.repository.nameWithOwner}#${p.number}`;

export default class Review extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.scroll = VirtualListScrollHandle.new();
    this.fileScroll = VirtualListScrollHandle.new();
    this.tab = TABS[0][0]; this.account = {}; this.pr = null; this.sheet = 0; this.cols = 60; this.width = 0;
    this.seen = new Set(kept("seen", []));
    this.notes = new Map();
    this.note = InputState.new({ placeholder: "Note for the agent…" });
    this.note.on("submit", (_e, cx) => this.saveNote(cx));
    this.filter = InputState.new({ placeholder: "Filter files" });
    this.filter.on("change", (_e, cx) => { this.rowsOf = null; cx.notify(); });
    this.needle = InputState.new({ placeholder: "Find" });
    this.needle.on("change", (_e, cx) => this.search(cx));
    this.needle.on("submit", (e, cx) => this.step(e?.shift ? -1 : 1, cx));
    this.prFilter = InputState.new({ placeholder: "Filter by title, repo, author or number" });
    this.prFilter.on("change", (_e, cx) => { this.fillPrs(cx); cx.notify(); });
    for (const input of [this.note, this.filter, this.needle, this.prFilter]) {
      input.on("focus", () => { this.typing = true; });
      input.on("blur", () => { this.typing = false; });
    }
    this.reset();
    // The code view keeps Ctrl+F for itself; a binding of ours that names it too comes first.
    try { cx.bind_keys(["Review", "Review > Input", "Review > Editor"].map(context => ({ keystroke: "ctrl-f", action: "review_find", context }))); } catch {}
    if (checking()) return;
    this.follow(cx);
    cx.timer.every(1000, (cx) => this.tick(cx));
    cx.spawn(async (cx) => { for (;;) { const c = await nextCommand(); this.command(c, cx); cx.notify();
      // The prefix popup gives the keyboard back to the terminal as it closes: take it after that.
      await cx.sleep(80); if (!this.folded) this.handle.focus(); } });
  }

  // ---- Which repo ----
  reset() {
    this.repo = null; this.repos = null; this.picking = false; this.error = null;
    this.data = {}; this.file = null; this.code?.release(); this.code = null; this.folders = new Set();
    this.composing = null; this.finding = false; this.hits = []; this.hitAt = 0; this.rowsOf = null; this.stamp = null;
  }

  follow(cx) {
    const at = place(), key = JSON.stringify(at);
    if (key === this.at) return;
    this.at = key;
    cx.spawn(async (cx) => {
      let top = null;
      if (at.cwd) { try { top = await git.topOf(at); } catch {} }
      if (this.at !== key) return;
      const root = top ?? kept("repos", {})[key];
      // Another folder of the same repo: keep the page and the reading position.
      if (root && this.repo?.root === root && this.repo.on === at.on) return;
      // Not while a note is being written; the next tick asks again.
      if (this.composing) { this.at = null; return; }
      this.reset();
      this.cwd = at;
      if (root) this.choose(root, at.on, cx); else if (at.cwd) this.listRepos(at.cwd, cx);
      cx.notify();
    });
  }

  listRepos(folder, cx) {
    const key = this.at, on = this.cwd?.on ?? null;
    this.picking = true; this.repos = null; this.folder = folder;
    cx.spawn(async (cx) => {
      let repos = [];
      try { repos = await git.reposIn(folder, on); } catch (e) { this.error = String(e.message ?? e); }
      if (this.at === key && this.folder === folder) this.repos = repos;
      cx.notify();
    });
    cx.notify();
  }

  choose(root, on, cx, byHand = false) {
    if (byHand) {
      keep("repos", { ...kept("repos", {}), [this.at]: root });
      this.reset();
    }
    this.repo = { root, on, name: base(root) };
    if (this.tab !== "prs") this.scroll.scroll_to_item(0, "top");
    const repo = this.repo;
    git.slugOf(repo).then(slug => { repo.slug = slug; }, () => {});
    this.load("local", cx);
    if (this.tab !== "local" && this.tab !== "prs") this.load(this.tab, cx);
    cx.notify();
  }

  // ---- Reading ----
  get page() { return this.tab === "prs" && this.pr ? prPage(this.pr) : this.tab; }
  // PRs belong to the GitHub account and stay as the tab changes; the other pages belong to the repo.
  pages(page) { return page.startsWith("pr") ? this.account : this.data; }
  get now() { return this.pages(this.page)[this.page]; }
  get choosing() { return this.tab !== "prs" && (this.picking || !this.repo); }

  load(page, cx, quiet = false) {
    const repo = this.repo, pages = this.pages(page), account = pages === this.account, pr = this.pr;
    if (!repo && !account) return;
    const had = pages[page];
    if (had?.loading) return;
    const entry = pages[page] = { ...had, loading: true, quiet };
    cx.spawn(async (cx) => {
      let got;
      try {
        if (page === "local") {
          const stamp = await git.localStamp(repo);
          got = quiet && stamp === this.stamp && had?.files ? {} : await git.local(repo);
          if (this.repo === repo) this.stamp = stamp;
        } else if (page === "branch") got = await git.branch(repo);
        else if (page === "files") { const paths = await git.tree(repo); got = { paths }; }
        else if (page === "prs") got = { list: await git.prs(this.prWant, had?.list ? null : (list) => { if (pages[page] === entry) { entry.list = list; cx.notify(); } }) };
        else got = await git.pr(pr);
        got.error = null;
      } catch (e) { got = { error: String(e.message ?? e) }; }
      if ((!account && this.repo !== repo) || pages[page] !== entry) return;
      const next = pages[page] = { ...entry, ...got, loading: false, at: Date.now() };
      if (got.files) {
        if (!next.open) { next.open = new Set(); next.cursor = 0; }   // every file starts folded
        // Files come and go: stay on the same one.
        const was = (had?.files ?? []).at(next.cursor)?.path, at = got.files.findIndex(f => f.path === was);
        next.cursor = at >= 0 ? at : Math.min(next.cursor, Math.max(0, got.files.length - 1));
        if (page === "local") repo.branch = got.branch;
      }
      if (got.list) { if (got.list.page !== "all") this.sheet = Math.min(this.sheet, Math.max(0, Math.ceil(got.list.total / git.PAGE) - 1)); this.fillPrs(cx); }
      this.rowsOf = null;
      if (this.finding && got.files && page === this.page) this.search(cx, false);
      cx.notify();
    });
  }

  tick(cx) {
    this.follow(cx);
    if (window()?.active === false || window()?.visible === false) return;
    const open = !this.folded, now = Date.now();
    const due = (page, ms) => { const d = this.pages(page)[page]; if (d && !d.loading && now - d.at > ms) this.load(page, cx, true); };
    if (!open) return;   // closed, nothing shows: read again on opening
    due("local", this.tab === "local" ? 3000 : 6000);
    if (this.tab === "branch") due("branch", 8000);
    if (this.tab === "files" && !this.file) due("files", 15000);
    if (!this.now) this.load(this.page, cx);   // opened with the app, so no click loaded it
    if (this.tab === "prs" && !this.pr) due("prs", 120000);
  }

  go(tab, cx) {
    if (tab === "prs" && this.tab === "prs") this.pr = null;
    this.tab = tab; this.composing = null; this.finding = false; if (this.repo) this.picking = false;
    if (!this.now) this.load(this.page, cx);
    this.scroll.scroll_to_item(0, "top");
    cx.notify();
  }

  openPr(p, cx) { this.pr = p; this.finding = false; this.about = false; if (!this.now?.files) this.load(this.page, cx); this.scroll.scroll_to_item(0, "top"); cx.notify(); }

  // A page of the PR list is read when it is first shown; a filter needs them all.
  get prWant() { return this.prFilter.value().trim() ? "all" : this.sheet; }
  fillPrs(cx) {
    const list = this.account.prs?.list, want = this.prWant;
    if (!list?.plan || list.pages[want] || list.busy === want) return;
    list.busy = want; list.error = null;
    cx.spawn(async (cx) => {
      try { list.pages[want] = await git.others(list, want); } catch (e) { if (list.busy === want) list.error = String(e.message ?? e); }
      if (list.busy === want) list.busy = null;
      cx.notify();
    });
  }
  turn(by, cx) {
    const last = Math.ceil((this.account.prs?.list?.total ?? 0) / git.PAGE) - 1, to = Math.max(0, Math.min(last, this.sheet + by));
    if (to === this.sheet || this.prWant === "all") return;
    this.sheet = to; this.fillPrs(cx); cx.notify();
  }

  // ---- Folding the panel ----
  get folded() { const n = node(); return !n || Boolean(n.hidden); }
  close(cx) { run("layout.hide", { id: NODE }); this.leave(); cx.notify(); }
  // Commands only reach a shown panel. To open it, the icon and the prefix keys show the block and
  // leave the tab they want in `review.ask`.
  asked(cx) {
    const ask = shared("review.ask");
    if (!ask || ask.at === this.askAt || this.folded) return;
    this.askAt = ask.at;
    if (Date.now() - ask.at > 3000) return;   // an old one, from before a restart
    if ((node()?.size?.px ?? NORMAL) < 320) run("layout.resize", { id: NODE, px: NORMAL });
    // The prefix popup gives the keyboard back to the terminal as it closes: take it after that.
    cx.timer.after(80, (cx) => { if (ask.tab) { this.pr = null; this.go(ask.tab, cx); } this.handle.focus(); cx.notify(); });
  }
  widen(cx) { const now = node()?.size?.px ?? NORMAL; run("layout.resize", { id: NODE, px: now < 700 ? WIDE : NORMAL }); cx.notify(); }
  leave() { const pane = focused()?.pane; if (pane) run("pane.focus", { pane }); }

  command(c, cx) {
    if (c === "focus") return this.handle.focus();
    if (c === "toggle") return this.close(cx);
    const key = { next: "j", prev: "k", seen: "v", open: "o", wide: "w" }[c];
    if (key) return this.act(key, cx);
    if (TABS.some(([id]) => id === c)) { this.pr = null; this.go(c, cx); this.handle.focus(); }
  }

  // ---- Files in a diff ----
  seenKey(f, repo = this.tab === "prs" ? this.pr?.repository.name : this.repo?.name) { return `${repo}/${f.path}/${f.hash}`; }
  isSeen(f) { return this.seen.has(this.seenKey(f)); }
  get diff() { const d = this.now; return d?.files ? d : null; }

  toggleSeen(i, cx) {
    const d = this.diff, f = d?.files[i];
    if (!f) return;
    const key = this.seenKey(f);
    if (this.seen.has(key)) { this.seen.delete(key); d.open.add(f.path); d.cursor = i; }
    else {
      this.seen.add(key);
      const reading = d.open.delete(f.path);
      // While reading, the next one still to see opens by itself; from a folded file it stays folded.
      const n = d.files.length;
      for (let k = 1; k < n; k++) { const j = (i + k) % n; if (!this.isSeen(d.files[j])) { if (reading && !d.files[j].generated) d.open.add(d.files[j].path); d.cursor = j; break; } }
    }
    keep("seen", [...this.seen].slice(-3000));
    this.rowsOf = null; this.reveal(cx);
  }
  toggleOpen(i, cx) {
    const d = this.diff, f = d?.files[i];
    if (!f) return;
    if (d.open.has(f.path)) d.open.delete(f.path); else d.open.add(f.path);
    d.cursor = i; this.rowsOf = null; this.reveal(cx, true);
  }
  move(by, cx) {
    const d = this.diff;
    if (d?.files.length) { d.cursor = Math.max(0, Math.min(d.files.length - 1, d.cursor + by)); this.reveal(cx); }
  }
  // Puts the current file's header at the top; `gently`: only if it's above the view.
  reveal(cx, gently = false) {
    const d = this.diff, { items, tops } = this.rows();
    const at = items.findIndex(i => i.type === "file" && i.fi === d.cursor);
    if (at >= 0 && (!gently || tops[at] < this.top())) this.scroll.scroll_to_item(at, "top");
    cx.timer.after(40, (cx) => cx.notify());
    cx.notify();
  }
  top() { try { return this.scroll.offset().y; } catch { return 0; } }

  rows() {
    const d = this.diff;
    if (this.rowsOf === d && this.rowsCols === this.cols && this.built) return this.built;
    const { items, sizes } = diffItems(d.files, d.open, this.cols, { get: k => this.notes.get(this.noteAt(k)) }, Math.max(20, Math.floor(this.cols * 1.05)));
    const tops = []; let y = 0;
    for (const s of sizes) { tops.push(y); y += s; }
    this.rowsOf = d; this.rowsCols = this.cols;
    return this.built = { items, sizes, tops };
  }

  // ---- Find ----
  openFind(cx) {
    if (this.tab === "files" && !this.file) return this.filter.focus();
    if (this.tab === "prs" && !this.pr) return this.prFilter.focus();
    if (!this.code && !this.diff) return;
    this.finding = true; this.composing = null;
    this.search(cx, false);
    cx.timer.after(30, () => { if (this.finding) this.needle.focus(); });
  }
  closeFind(cx) { this.finding = false; this.rowsOf = null; this.handle.focus(); cx.notify(); }
  search(cx, jump = true) {
    const q = this.needle.value().toLowerCase(), hits = [], MAX = 5000;
    if (this.tab === "files") {
      this.found = findRows(this.text, q, extOf(this.file), this.colsNow());
      hits.push(...this.found.hits.slice(0, MAX));
    } else if (q && this.diff) {
      this.diff.files.forEach((f, fi) => f.lines.forEach((l, li) => { if (l.k !== "@" && hits.length < MAX && l.text.toLowerCase().includes(q)) hits.push({ fi, li }); }));
    }
    this.hits = hits;
    this.hitAt = jump ? 0 : Math.min(this.hitAt, Math.max(0, hits.length - 1));
    if (jump && hits.length) this.showHit(cx);
    cx.notify();
  }
  step(by, cx) {
    if (!this.hits.length) return;
    this.hitAt = (this.hitAt + by + this.hits.length) % this.hits.length;
    this.showHit(cx); cx.notify();
  }
  showHit(cx) {
    const hit = this.hits[this.hitAt], d = this.diff;
    if (hit.start !== undefined) {
      this.code?.set_selected_range({ start: hit.start, end: hit.end });   // where the code view stands after Esc
      return this.fileScroll.scroll_to_item(hit.li, "center");
    }
    d.open.add(d.files[hit.fi].path); d.cursor = hit.fi; this.rowsOf = null;
    const at = this.rows().items.findIndex(i => i.type === "line" && i.fi === hit.fi && i.li === hit.li);
    if (at >= 0) this.scroll.scroll_to_item(at, "center");
    cx.timer.after(40, (cx) => cx.notify());
  }
  // The code view draws no selection without the keyboard, so finding shows rows of our own.
  findView(t) {
    const { items, sizes } = this.found, { font, size } = this.type();
    return div().flex_1().min_h(0).relative()
      .child(v_virtual_list("review-found", items.length, sizes, (i) => items[i]?.key ?? "end",
        (range) => items.slice(range.start, range.end).map(it => this.row(t, it, null, font, size))).track_scroll(this.fileScroll).size_full())
      .child(Scrollbar.vertical("review-found").viewport_from_layout().absolute().inset_0());
  }
  findBar(t) {
    const n = this.hits.length, q = this.needle.value();
    return h_flex().id("review-find").flex_none().mx(10).mb(8).h(30).pl(9).pr(3).gap(6).items_center().rounded(7).bg(t.hover).border_1().border_color(t.accent)
      .child(icon("search", 13, t.dim)).child(Input.new(this.needle).flex_1().min_w(0).h_full().text_size(12.5).text_color(t.foreground))
      .when(Boolean(q), el => el.child(div().flex_none().text_size(11.5).text_color(n ? t.muted : t.ansi1).child(n ? `${this.hitAt + 1}/${n}` : "No match")))
      .child(this.button(t, "find-prev", "chevron-left", "Previous (Shift+Enter)", cx => this.step(-1, cx)))
      .child(this.button(t, "find-next", "chevron-right", "Next (Enter)", cx => this.step(1, cx)))
      .child(this.button(t, "find-close", "x", "Close (Esc)", cx => this.closeFind(cx)));
  }

  // ---- Notes ----
  // Each belongs to its repo and page, so a PR's notes don't show on the local diff.
  noteAt(key) { return `${this.tab === "prs" ? "" : this.repo.root}\0${this.page}\0${key}`; }
  compose(fi, li, cx) {
    const f = this.diff.files[fi], line = f.lines[li], key = this.noteAt(noteKey(f.path, line));
    const repo = this.repo, where = this.tab === "prs" ? `${this.pr.repository.nameWithOwner} PR #${this.pr.number} (branch ${this.pr.headRefName}, ${this.pr.url})`
      : `${repo.name} (${repo.branch || "detached HEAD"}, ${this.tab === "branch" ? `compared with ${this.diff.base}` : "not committed"}) in ${repo.root}`;
    this.composing = { key, where, path: f.path, line: line.n, k: line.k, code: line.text };
    this.finding = false;
    this.note.set_value(this.notes.get(key)?.text ?? "");
    // The field is drawn on the next frame and takes the keyboard only then.
    cx.timer.after(30, () => { if (this.composing?.key === key) this.note.focus(); });
    cx.notify();
  }
  saveNote(cx) {
    const c = this.composing, text = this.note.value().trim();
    if (!c) return;
    if (text) this.notes.set(c.key, { ...c, text }); else this.notes.delete(c.key);
    this.composing = null; this.rowsOf = null; this.handle.focus(); cx.notify();
  }
  target() {
    const space = spaces().find(s => s.active), tab = space?.tabs.find(t => t.active)?.id, f = focused();
    const here = agents().filter(a => a.tab === tab);
    return here.find(a => a.pane === f?.pane) ?? here[0] ?? null;
  }
  sendNotes(cx) {
    const to = this.target();
    if (!to || !this.notes.size || this.sending) return;
    const groups = new Map();
    for (const n of this.notes.values()) groups.set(n.where, [...groups.get(n.where) ?? [], n]);
    const text = [...groups].map(([where, notes]) => notesMessage(where, notes)).join("\n\n"), sent = [...this.notes.keys()];
    this.sending = true;
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["send", to.address, text]);
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
        for (const key of sent) this.notes.delete(key);
        this.rowsOf = null;
        notify({ title: "Notes sent", body: to.program?.name ?? to.address, level: "success" });
      } catch (e) { notify({ title: "Notes not sent", body: String(e.message ?? e), level: "error" }); }
      this.sending = false; cx.notify();
    });
    cx.notify();
  }

  // ---- A file ----
  show(path, cx) {
    this.code?.release(); this.code = null; this.text = ""; this.finding = false; this.file = path; this.fileError = null;
    cx.notify();
    if (!path) return;
    const repo = this.repo;
    cx.spawn(async (cx) => {
      let text = null;
      try { text = await readTextFile(`${repo.root}/${path}`, { on: repo.on }); } catch {}
      if (this.file !== path || this.repo !== repo) return;
      if (text === null || text.includes("\0")) this.fileError = "No text preview (binary, over 1 MB or gone)";
      else {
        const t = theme(), ext = extOf(path);
        this.text = text.slice(0, 400000);
        this.code = EditorState.new({ language: LANG[ext] ?? ext, readonly: true, value: this.text,
          syntax: { keyword: t.ansi5, string: t.ansi3, comment: t.dim, function: t.ansi2, type: t.ansi6, number: t.ansi4, constant: t.ansi4 } });
      }
      cx.notify();
    });
  }
  edit(path) {
    if (!path) return;
    if (this.tab === "prs" && this.repo?.slug?.toLowerCase() !== this.pr.repository.nameWithOwner.toLowerCase())
      return notify({ title: "Can't open this file here", body: `This tab is not in a clone of ${this.pr.repository.nameWithOwner}` });
    if (!this.repo) return;
    run("terminal.open", { argv: ["sh", "-c", 'exec ${VISUAL:-${EDITOR:-nvim}} "$1"', "edit", path], folder: this.repo.root, place: "tab" });
  }

  onKey(e, cx) {
    const k = e.key, m = e.modifiers ?? {};
    if (k === "escape") {
      if (this.composing) { this.composing = null; this.handle.focus(); }
      else if (this.finding) this.closeFind(cx);
      else if (this.typing) this.handle.focus();
      else if (this.tab === "files" && this.file) this.show(null, cx);
      else if (this.tab === "prs" && this.pr) this.go("prs", cx);
      else this.leave();
    } else if (k === "f" && m.control && !m.alt && !m.shift && !this.folded) this.openFind(cx);
    else if (this.typing || this.composing || m.control || m.alt || m.platform || this.folded) return;
    else if (!this.act(k, cx)) return;
    cx.stop_propagation(); cx.notify();
  }
  act(k, cx) {
    if (k >= "1" && k <= "4") { this.pr = null; this.go(TABS[k - 1][0], cx); }
    else if (k === "q") this.close(cx);
    else if (k === "w") this.widen(cx);
    else if (k === "r") { this.load(this.page, cx); }
    else if (k === "/") this.openFind(cx);
    else if (this.tab === "prs" && !this.pr && (k === "left" || k === "right")) this.turn(k === "left" ? -1 : 1, cx);
    else if (k === "e") this.edit(this.tab === "files" ? this.file : this.diff?.files[this.diff.cursor]?.path);
    else if (this.diff && (k === "j" || k === "down")) this.move(1, cx);
    else if (this.diff && (k === "k" || k === "up")) this.move(-1, cx);
    else if (this.diff && (k === "enter" || k === "o")) this.toggleOpen(this.diff.cursor, cx);
    else if (this.diff && (k === "space" || k === "v")) this.toggleSeen(this.diff.cursor, cx);
    else return false;
    return true;
  }

  // ---- Drawing ----
  button(t, id, glyph, label, act, on = false) {
    return h_flex().id(id).size(24).flex_none().items_center().justify_center().rounded(6).cursor_pointer()
      .when(on, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).tooltip(label).accessibility_label(label)
      .on_click((_e, cx) => act(cx)).child(icon(glyph, 14, t.muted));
  }
  counts(t, add, del, size = 11.5) {
    return h_flex().gap(5).flex_none().text_size(size)
      .when(add > 0, el => el.child(div().text_color(t.ansi2).child(`+${add}`)))
      .when(del > 0, el => el.child(div().text_color(t.ansi1).child(`−${del}`)));
  }
  empty(t, title, hint, glyph = "circle-check") {
    return v_flex().flex_1().items_center().justify_center().gap(8).px(24)
      .child(icon(glyph, 22, t.dim)).child(div().text_color(t.muted).child(title))
      .when(Boolean(hint), el => el.child(div().text_size(12).text_color(t.dim).text_center().child(hint)));
  }

  // The floating tabs may cover the left of this strip, so only the buttons live in it.
  strip(t) {
    const d = this.now;
    return h_flex().h(40).flex_none().px(8).gap(2).items_center().justify_end()
      .when(Boolean((d?.loading && !d.quiet) || (d?.list?.busy ?? null) !== null), el => el.child(svg("mods/workspace-chrome/spinner.svg").size(13).flex_none().mr(5).text_color(t.accent).spin(900)))
      .child(this.button(t, "review-wide", "square", "Wide or normal (w)", cx => this.widen(cx)))
      .child(this.button(t, "review-fold", "panel-right", "Close (q)", cx => this.close(cx)));
  }

  head(t) {
    const r = this.repo, pr = this.tab === "prs", d = this.choosing ? null : this.diff, all = d?.files.length ?? 0;
    const seen = all ? d.files.filter(f => this.isSeen(f)).length : 0, sum = (k) => d.files.reduce((a, f) => a + f[k], 0);
    const since = this.tab === "branch" && d ? `${d.ahead} commit${d.ahead === 1 ? "" : "s"} since ${d.base}${d.behind ? `, ${d.behind} behind` : ""}` : "";
    return h_flex().h(34).flex_none().pl(6).pr(12).gap(8).items_center()
      .child(pr ? h_flex().h(26).min_w(0).px(7).gap(6).items_center().child(icon("layers", 14, t.accent))
        .child(div().min_w(0).truncate().font_semibold().child(this.pr?.repository.nameWithOwner ?? "Open pull requests"))
        : h_flex().id("review-repo").h(26).min_w(0).px(7).gap(6).items_center().rounded(6).cursor_pointer().hover(s => s.bg(t.hover)).tooltip(r ? `${r.root}\nClick: other repos here` : "Choose a repo")
        .on_click((_e, cx) => {
          if (this.picking && r) { this.picking = false; cx.notify(); return; }
          const top = place().cwd ?? this.cwd?.cwd ?? "", under = r && (top === r.root || top.startsWith(r.root + "/"));
          this.listRepos(under || !top ? r?.root.split("/").slice(0, -1).join("/") || "/" : top, cx);
        })
        .child(icon("git-branch", 14, t.accent)).child(div().flex_none().font_semibold().child(r?.name ?? "Choose a repo"))
        .when(Boolean(r?.branch), el => el.child(div().min_w(0).truncate().text_size(12).text_color(t.dim).child(r.branch)))
        .child(icon("chevron-down", 12, t.dim)))
      .child(div().flex_1())
      .when(all > 0, el => el
        .child(div().id("review-seen").flex_none().text_size(12).text_color(seen === all ? t.ansi2 : t.muted).when(Boolean(since), el => el.tooltip(since))
          .child(`${since && this.width > 480 ? `${d.ahead} commit${d.ahead === 1 ? "" : "s"} · ` : ""}${seen === all ? "all seen" : `${seen}/${all} seen`}`))
        .child(this.counts(t, sum("add"), sum("del"), 12)));
  }

  tabs(t) {
    const n = this.data.local?.files?.length ?? 0;
    return h_flex().h(28).flex_none().mx(10).p(2).gap(2).rounded(8).bg(t.hover).children(TABS.map(([id, label]) => {
      const on = this.tab === id;
      return h_flex().id(`review-tab-${id}`).flex_1().h_full().gap(5).items_center().justify_center().rounded(6).cursor_pointer().text_size(12.5)
        .when(on, el => el.bg(t.selected).font_medium()).text_color(on ? t.foreground : t.muted).when(!on, el => el.hover(s => s.text_color(t.foreground)))
        .on_click((_e, cx) => { if (id !== "prs" || this.tab === "prs") this.pr = null; this.go(id, cx); }).child(label)
        .when(id === "local" && n > 0, el => el.child(div().text_size(11).text_color(t.accent).child(String(n))));
    }));
  }

  repoList(t) {
    const list = this.repos;
    if (!list) return this.empty(t, "Looking for repos…", this.folder, "folder");
    if (!list.length) return this.empty(t, "No git repo here", this.folder, "folder");
    return v_flex().id("review-repos").flex_1().min_h(0).overflow_y_scroll().p(8).gap(2)
      .child(div().px(8).py(4).text_size(11.5).text_color(t.dim).truncate().child(`Repos in ${this.folder}`))
      .children(list.map((r) => h_flex().id(`repo-${r.root}`).h(40).flex_none().px(8).gap(9).items_center().rounded(7).cursor_pointer()
        .when(r.root === this.repo?.root, el => el.bg(t.selected)).hover(s => s.bg(t.hover))
        .on_click((_e, cx) => this.choose(r.root, this.cwd?.on ?? null, cx, true))
        .child(icon("folder", 15, r.dirty ? t.accent : t.dim))
        .child(v_flex().flex_1().min_w(0).child(div().truncate().child(r.name)).child(div().truncate().text_size(11).text_color(t.dim).child(r.branch)))
        .when(r.dirty > 0, el => el.child(div().flex_none().px(6).rounded(8).bg(alpha(t.accent, "26")).text_size(11).text_color(t.accent).child(`${r.dirty} changed`)))
        .when(r.at > 0, el => el.child(div().flex_none().w(28).text_right().text_size(11).text_color(t.dim).child(ago(new Date(r.at * 1000).toISOString()))))));
  }

  prList(t) {
    const d = this.now;
    if (!d?.list) return d?.error ? this.empty(t, "GitHub didn't answer", d.error, "x") : this.empty(t, "Asking GitHub…", null, "layers");
    const words = this.prFilter.value().trim().toLowerCase().split(/\s+/).filter(Boolean);
    const fits = (p) => { const s = `${p.title} ${p.repository.nameWithOwner} #${p.number} ${p.author?.login ?? ""} ${p.headRefName}`.toLowerCase(); return words.every(w => s.includes(w)); };
    const { yours, pages, plan, total = 0, more = 0 } = d.list, want = this.prWant, page = pages[want], error = d.list.error ?? d.error;
    // The page before stays, dimmed, until the next one is here.
    if (page) d.list.last = page;
    const rest = (page ?? d.list.last ?? []).filter(fits), mine = yours.filter(fits), rows = [];
    if (mine.length) rows.push({ label: "Yours", n: mine.length }, ...mine.map(p => ({ p })));
    if (rest.length || !plan || (total && !page)) rows.push({ label: "Repos you worked on lately", n: want === "all" ? (page ? rest.length : "…") : plan ? total : "…" }, ...rest.map(p => ({ p, dim: !page })));
    const last = Math.ceil(total / git.PAGE) - 1;
    return v_flex().flex_1().min_h(0)
      .child(h_flex().flex_none().mx(10).mb(6).h(28).px(9).gap(7).items_center().rounded(7).bg(t.hover)
        .child(icon("search", 13, t.dim)).child(Input.new(this.prFilter).flex_1().h_full().text_size(12.5).text_color(t.foreground)))
      .when(Boolean(error), el => el.child(div().flex_none().px(16).pb(6).truncate().text_size(11.5).text_color(t.ansi1).child(`GitHub didn't answer (r tries again): ${error}`)))
      .child(!rows.length ? this.empty(t, words.length ? "No pull request matches" : "No open pull requests", words.length ? null : "None ask for your review, and none are open in the repos you worked on in the last 30 days")
        : div().flex_1().min_h(0).relative()
          .child(v_virtual_list("review-prs", rows.length, rows.map(r => r.p ? 52 : 30), (i) => rows[i]?.p?.url ?? `h:${rows[i]?.label}`,
            (range) => rows.slice(range.start, range.end).map(r => r.p ? this.prRow(t, r.p).opacity(r.dim ? 0.45 : 1) : h_flex().w_full().h(30).px(16).gap(6).items_end().pb(5).text_size(11.5).text_color(t.dim).child(r.label).child(div().text_color(t.accent).child(String(r.n))))).size_full()
            .on_item_click((key, cx) => { const p = rows.find(r => r.p?.url === key)?.p; this.handle.focus(); if (p) this.openPr(p, cx); }))
          .child(Scrollbar.vertical("review-prs").viewport_from_layout().absolute().inset_0()))
      .when(want !== "all" && last > 0, el => el.child(h_flex().flex_none().h(34).pl(16).pr(8).gap(2).items_center().border_t(1).border_color(t.border).text_size(11.5).text_color(t.dim)
        .child(div().flex_1().min_w(0).truncate().child(`${this.sheet * git.PAGE + 1}–${Math.min(total, (this.sheet + 1) * git.PAGE)} of ${total}${more ? ` (${more} older ones not listed)` : ""}`))
        .child(this.button(t, "prs-prev", "chevron-left", "Previous page (←)", cx => this.turn(-1, cx)).opacity(this.sheet > 0 ? 1 : 0.35))
        .child(div().flex_none().child(`${this.sheet + 1}/${last + 1}`))
        .child(this.button(t, "prs-next", "chevron-right", "Next page (→)", cx => this.turn(1, cx)).opacity(this.sheet < last ? 1 : 0.35))));
  }
  prRow(t, p) {
    const review = { APPROVED: ["approved", t.ansi2], CHANGES_REQUESTED: ["changes asked", t.blocked], REVIEW_REQUIRED: ["to review", t.accent] };
    const checks = checksOf((p.commits?.nodes ?? []).map(n => n.commit.statusCheckRollup).filter(Boolean)), state = p.asked ? ["asks for your review", t.blocked] : p.isDraft ? ["draft", t.dim] : review[p.reviewDecision];
    const here = this.repo?.slug === p.repository.nameWithOwner && this.repo.branch === p.headRefName;
    return v_flex().w_full().h(52).px(16).gap(3).justify_center().cursor_pointer().hover(s => s.bg(t.hover)).when(here, el => el.bg(alpha(t.accent, "14")))
      .child(h_flex().gap(7).items_center()
        .child(div().size(8).flex_none().rounded(4).bg(checks === "ok" ? t.ansi2 : checks === "fail" ? t.ansi1 : checks ? t.blocked : t.hover))
        .child(div().flex_1().min_w(0).truncate().child(p.title)).child(this.counts(t, p.additions, p.deletions)))
      .child(h_flex().pl(15).gap(7).items_center().text_size(11.5).text_color(t.dim)
        .child(div().min_w(0).truncate().text_color(t.muted).child(p.repository.name)).child(div().flex_none().child(`#${p.number}`))
        .child(div().flex_1().min_w(0).truncate().child(p.author?.login ?? ""))
        .when(Boolean(state), el => el.child(div().flex_none().text_color(state?.[1] ?? t.dim).child(state?.[0] ?? "")))
        .child(div().flex_none().child(ago(p.updatedAt))));
  }

  prHead(t) {
    const p = this.pr, about = this.now?.about;
    return v_flex().flex_none().px(10).pt(4).pb(10).gap(6)
      .child(h_flex().gap(4).items_center()
        .child(this.button(t, "pr-back", "chevron-left", "All pull requests (Esc)", cx => this.go("prs", cx)))
        .child(div().flex_1().min_w(0).truncate().font_medium().child(p.title))
        .when(Boolean(about), el => el.child(this.button(t, "pr-about", "file-text", "Description", cx => { this.about = !this.about; cx.notify(); }, this.about)))
        .child(div().id("pr-web").flex_none().h(24).px(8).flex().items_center().rounded(6).text_size(12).text_color(t.muted).cursor_pointer().hover(s => s.bg(t.hover)).tooltip("Open on GitHub")
          .on_click(() => exec(window()?.platform === "macos" ? "open" : "xdg-open", [p.url]).catch(() => {})).child("GitHub")))
      .child(h_flex().pl(6).gap(7).text_size(11.5).text_color(t.dim).child(`#${p.number}`).child(p.author?.login ?? "").child(div().min_w(0).truncate().child(`${p.headRefName} → ${p.baseRefName}`)))
      .when(this.about && Boolean(about), el => el.child(div().id("pr-text").max_h(220).overflow_y_scroll().p(10).rounded(8).bg(t.hover).text_size(12).text_color(t.muted).child(about)));
  }

  fileRow(t, f, i, d) {
    const seen = this.isSeen(f), open = d.open.has(f.path), at = d.cursor === i, name = base(f.path), dir = f.path.slice(0, -name.length);
    const mark = { A: t.ansi2, D: t.ansi1, R: t.ansi4, M: t.blocked }[f.status];
    return h_flex().w_full().h(FILE).flex_none().pl(8).pr(12).gap(8).items_center().cursor_pointer().hover(s => s.bg(t.hover))
      .bg(at ? t.selected : open ? t.hover : "#00000000")
      .child(h_flex().size(16).flex_none().items_center().justify_center().rounded(5).border_1().border_color(seen ? t.ansi2 : t.dim).bg(seen ? t.ansi2 : "#00000000")
        .when(seen, el => el.child(icon("check", 11, alpha(t.popover, "ff")))))
      .child(icon(open ? "chevron-down" : "chevron-right", 12, t.dim))
      .child(div().w(10).flex_none().text_size(11.5).font_semibold().text_color(mark).child(f.status))
      .child(h_flex().flex_1().min_w(0).opacity(seen ? 0.5 : 1).child(div().flex_none().max_w(320).truncate().font_medium().child(name))
        .child(div().min_w(0).truncate().ml(7).text_size(11.5).text_color(t.dim).child(f.from ? `from ${f.from}` : dir.replace(/\/$/, ""))))
      .when(f.generated || f.binary, el => el.child(div().flex_none().text_size(11).text_color(t.dim).child(f.generated ? "generated" : "binary")))
      .child(this.counts(t, f.add, f.del));
  }

  row(t, it, d, font, size) {
    if (it.type === "file") return this.fileRow(t, it.f, it.fi, d);
    if (it.type === "gap") return div().w_full().h(8);
    if (it.type === "message") return h_flex().w_full().h(HUNK).pl(56).items_center().text_size(11.5).text_color(t.dim).child(it.text);
    if (it.type === "hunk") return h_flex().w_full().h(HUNK).pl(56).pr(10).gap(8).items_center().text_size(11.5).text_color(t.dim)
      .child(div().flex_none().child(`line ${it.line.at}`)).child(div().flex_1().min_w(0).truncate().child(it.line.text.trim()));
    if (it.type === "note") return h_flex().w_full().pl(50).pr(10).py(4).child(v_flex().flex_1().min_w(0).px(9).py(3).rounded(7).bg(alpha(t.accent, "26")).border_l(2).border_color(t.accent)
      .text_size(12).children(it.rows.map(r => div().h(NOTE_ROW).truncate().child(r || " "))));
    const { line, ext } = it, add = line.k === "+", del = line.k === "-", tint = add ? t.ansi2 : del ? t.ansi1 : null;
    const hit = this.finding ? this.hits[this.hitAt] : null, on = Boolean(hit) && hit.fi === it.fi && hit.li === it.li, glow = it.find ? t.accent : tint;
    const ink = { c: t.ansi8, s: t.ansi3, n: t.ansi4, k: t.ansi5, f: t.ansi2, t: t.ansi6, "": t.foreground };
    return h_flex().w_full().items_start().cursor_pointer().when(Boolean(tint), el => el.bg(alpha(tint, "1c"))).when(on, el => el.bg(alpha(t.accent, "59"))).hover(s => s.bg(tint ? alpha(tint, "30") : t.hover))
      .font_family(font).text_size(size)
      .child(h_flex().w(50).h(ROW).flex_none().pr(6).items_center().justify_end().text_size(size - 1.5).text_color(tint ? alpha(tint, "cc") : t.dim).child(String(line.n)))
      .child(v_flex().flex_1().min_w(0).pl(6).overflow_hidden().children(line.rows.map(parts => h_flex().h(ROW).items_center().opacity(tint || it.find ? 1 : 0.82)
        .children(parts.map(([text, c, hot]) => div().flex_none().whitespace_nowrap().text_color(ink[c]).when(hot && Boolean(glow), el => el.bg(alpha(glow, it.find && on ? "b0" : "55"))).child(text))))));
  }

  type() { const s = settings(); return { size: Math.round(s.font_size * 0.75 * 2) / 2, font: s.font_family ?? "JetBrains Mono" }; }
  colsNow() { return Math.max(24, Math.floor((this.width - 50 - 6 - 14) / (this.type().size * 0.602))); }

  diffView(t) {
    const d = this.now;
    if (d?.error && !d.files) return this.empty(t, "Couldn't read this diff", d.error, "x");
    if (!d?.files) return this.empty(t, "Reading the diff…", null, "git-compare");
    const branch = this.tab === "branch";
    if (!d.files.length) return branch ? this.empty(t, `Nothing new since ${d.base}`, d.behind ? `${d.behind} commits behind it` : null)
      : this.empty(t, "All clean", "Nothing to commit");
    const seen = d.files.filter(f => this.isSeen(f)).length, all = d.files.length;
    const track = Math.max(0, this.width - 24), done = seen === all;
    const { font, size } = this.type(), cols = this.colsNow();
    if (cols !== this.cols) this.cols = cols;
    const { items, sizes, tops } = this.rows();
    const page = this.page;
    // The file being read stays named at the top while its own header is out of view.
    const y = this.top(); let first = 0, hi = tops.length - 1;
    while (first < hi) { const mid = (first + hi + 1) >> 1; if (tops[mid] <= y + 1) first = mid; else hi = mid - 1; }
    const sticky = y > 0 && items[first] && items[first].type !== "file" && items[first].type !== "gap" ? items[first].fi : null;
    return v_flex().flex_1().min_h(0)
      .when(d.more > 0, el => el.child(div().flex_none().px(13).pb(6).text_size(11.5).text_color(t.blocked).child(`${d.more} more files not shown`)))
      .child(div().flex_none().mx(12).mb(6).h(3).rounded(2).bg(t.hover).child(div().h(3).rounded(2).bg(done ? t.ansi2 : t.accent).w(track * seen / all).transition("width", 260)))
      .child(div().flex_1().min_h(0).relative().id("review-diff-box")
        .on_mouse_down("left", (e) => { this.pressX = e.local_position?.x ?? 999; })
        .on_scroll_wheel((_e, cx) => { cx.timer.after(30, (cx) => cx.notify()); })
        .child(v_virtual_list(`review-diff-${page}`, items.length, sizes, (i) => items[i]?.key ?? "end",
          (range) => items.slice(range.start, range.end).map(it => this.row(t, it, d, font, size)))
          .track_scroll(this.scroll).size_full()
          .on_item_click((key, cx) => {
            const [kind, fi, li] = key.split("\0");
            this.handle.focus();
            if (kind === "f") { if (this.pressX < 30 * (this.scale ?? 1)) this.toggleSeen(+fi, cx); else this.toggleOpen(+fi, cx); }
            else if (kind === "l" || kind === "n") this.compose(+fi, +li, cx);
          }))
        .when(sticky !== null && sticky !== undefined, el => el.child(div().id("review-sticky").absolute().top(0).left(0).right(0).bg(alpha(t.popover, "ff"))
          // On the press, and stopped there: the line under this row must not get the click.
          .on_mouse_down("left", (e, cx) => {
            cx.stop_propagation(); this.handle.focus();
            if ((e.local_position?.x ?? 999) < 30 * this.scale) return this.toggleSeen(sticky, cx);
            d.cursor = sticky; this.reveal(cx);
          }).child(this.fileRow(t, d.files[sticky], sticky, d))))
        .child(Scrollbar.vertical(`review-diff-${page}`).viewport_from_layout().absolute().inset_0()));
  }

  files(t) {
    const d = this.data.files;
    if (this.file) return v_flex().flex_1().min_h(0)
      .child(h_flex().flex_none().h(34).px(10).gap(4).items_center()
        .child(this.button(t, "file-back", "chevron-left", "Back to the tree (Esc)", cx => this.show(null, cx)))
        .child(div().flex_none().font_medium().child(base(this.file))).child(div().flex_1().min_w(0).truncate().ml(4).text_size(11.5).text_color(t.dim).child(this.file.split("/").slice(0, -1).join("/")))
        .child(this.button(t, "file-edit", "square-pen", "Open in your editor (e)", () => this.edit(this.file))))
      .child(this.finding && this.found?.items.length < 10000 ? this.findView(t) : this.code ? Editor.new(this.code).font_family(settings().font_family ?? "JetBrains Mono").text_size(settings().font_size * 0.75).flex_1().min_h(0)
        : this.empty(t, this.fileError ?? "Reading…", null, "file-text"));
    if (d?.error) return this.empty(t, "Couldn't list the files", d.error, "x");
    if (!d?.paths) return this.empty(t, "Listing files…", null, "files");
    const q = this.filter.value().trim().toLowerCase(), words = q.split(/\s+/).filter(Boolean);
    if (d.treeOf !== d.paths) { d.treeOf = d.paths; d.tree = buildTree(d.paths); }
    const marks = marksOf(this.data.local?.files ?? []);
    const rows = q ? d.paths.filter(p => { const l = p.toLowerCase(); return words.every(w => l.includes(w)); }).slice(0, 500).map(p => ({ path: p, name: p, depth: 0, dir: false, mark: marks.files.get(p) }))
      : treeRows(d.tree, this.folders, marks).slice(0, 9999);
    const color = { A: t.ansi2, D: t.ansi1, R: t.ansi4, M: t.blocked };
    return v_flex().flex_1().min_h(0)
      .child(h_flex().flex_none().mx(10).my(8).h(28).px(9).gap(7).items_center().rounded(7).bg(t.hover)
        .child(icon("search", 13, t.dim)).child(Input.new(this.filter).flex_1().h_full().text_size(12.5).text_color(t.foreground)))
      .child(div().flex_1().min_h(0).relative()
        .child(v_virtual_list("review-tree", rows.length, 26, (i) => (rows[i]?.dir ? "d" : "f") + rows[i]?.path, (range) => rows.slice(range.start, range.end).map(r =>
          h_flex().w_full().h(26).pl(12 + r.depth * 16).pr(12).gap(7).items_center().cursor_pointer().hover(s => s.bg(t.hover))
            .child(r.dir ? icon(r.open ? "chevron-down" : "chevron-right", 12, t.dim) : div().w(12).flex_none())
            .child(icon(r.dir ? "folder" : "file-text", 14, r.dir ? t.accent : t.dim))
            .child(div().flex_1().min_w(0).truncate().text_color(!r.dir && r.mark ? color[r.mark] : t.foreground).child(r.name))
            .when(r.dir && r.mark, el => el.child(div().size(6).flex_none().rounded(3).bg(t.blocked)))
            .when(!r.dir && Boolean(r.mark), el => el.child(div().flex_none().text_size(11).text_color(color[r.mark]).child(r.mark))))).size_full()
          .on_item_click((key, cx) => {
            const path = key.slice(1);
            this.handle.focus();
            if (key[0] === "f") this.show(path, cx);
            else { if (this.folders.has(path)) this.folders.delete(path); else this.folders.add(path); cx.notify(); }
          }))
        .child(Scrollbar.vertical("review-tree").viewport_from_layout().absolute().inset_0())
        .when(!rows.length, el => el.child(div().absolute().top(10).left(16).text_size(12).text_color(t.dim).child("No file matches"))));
  }

  foot(t) {
    const c = this.composing;
    if (c) return v_flex().flex_none().p(10).gap(6).border_t(1).border_color(t.border)
      .child(h_flex().gap(8).text_size(11.5).text_color(t.dim).child(div().flex_none().text_color(t.accent).child(`${base(c.path)}:${c.line}`)).child(div().flex_1().min_w(0).truncate().child(c.code.trim())).child(div().flex_none().child("Enter saves · Esc")))
      .child(h_flex().id("note-field").h(32).px(10).items_center().rounded(8).bg(t.hover).border_1().border_color(t.accent).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(Input.new(this.note).flex_1().h_full().text_size(13).text_color(t.foreground)));
    if (!this.notes.size) return null;
    const to = this.target(), n = this.notes.size;
    return h_flex().flex_none().h(46).px(12).gap(8).items_center().border_t(1).border_color(t.border)
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.muted).child(`${n} note${n === 1 ? "" : "s"}`))
      .child(div().id("notes-clear").px(9).h(26).flex().items_center().rounded(7).text_size(12).text_color(t.muted).cursor_pointer().hover(s => s.bg(t.hover)).on_click((_e, cx) => { this.notes.clear(); this.rowsOf = null; cx.notify(); }).child("Discard"))
      .child(div().id("notes-send").px(11).h(26).flex().items_center().rounded(7).text_size(12).font_medium().bg(to ? t.accent : t.hover).text_color(to ? t.accent_foreground : t.dim).when(Boolean(to), el => el.cursor_pointer())
        .tooltip(to ? `Sends them to ${to.program?.name ?? to.address} in this tab` : "Open a tab with an agent").on_click((_e, cx) => this.sendNotes(cx)).child(this.sending ? "Sending…" : to ? `Send to ${to.program?.name ?? "agent"}` : "No agent in this tab"));
  }

  render(cx) {
    const t = theme(), folded = this.folded;
    this.scale = settings().zoom;
    this.asked(cx);
    const body = folded ? null : this.choosing ? this.repoList(t)
      : this.tab === "files" ? this.files(t) : this.tab === "prs" && !this.pr ? this.prList(t) : this.diffView(t);
    const foot = folded ? null : this.foot(t);
    return v_flex().id("review").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .track_focus(this.handle).key_context("Review").on_action("review_find", (_e, cx) => { if (!this.folded) this.openFind(cx); })
      .on_key_down((e, cx) => this.onKey(e, cx))
      .on_size_change(({ width }, cx) => { const w = width / settings().zoom; if (Math.abs(w - this.width) > 0.5) { this.width = w; cx.notify(); } })
      // Code needs a calm ground: open, the panel is nearly solid, in the code view's own color.
      .bg(alpha(t.background, "f5")).rounded(14)
      .when(!folded, el => el.child(this.strip(t)).child(this.tabs(t)).child(this.head(t))
        .when(this.tab === "prs" && Boolean(this.pr), el => el.child(this.prHead(t))).when(this.finding && !this.choosing, el => el.child(this.findBar(t))).child(body).when(Boolean(foot), el => el.child(foot)));
  }
}
