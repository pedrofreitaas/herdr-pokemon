// Plain data behind the review panel: no gpui and no herdr here, so node can test it.

export const ROW = 20, HUNK = 24, FILE = 34, GAP = 8, NOTE_ROW = 18, NOTE_PAD = 14;
const MAX_LINES = 2500;      // per file; the rest is named, not drawn
const MAX_ITEMS = 9000;      // Herdr's virtual list takes 10000
const GENERATED = /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|Cargo\.lock|poetry\.lock|uv\.lock|go\.sum|composer\.lock)$|\.(min\.(js|css)|map|snap|pyc)$|(^|\/)(dist|__pycache__|vendor|node_modules|__generated__)\//;

export function hash(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36) + text.length.toString(36);
}

// Git quotes odd paths C-style, with bytes in octal.
function unquote(path) {
  if (!path.startsWith('"')) return path;
  const bytes = [], s = path.slice(1, path.endsWith('"') ? -1 : undefined), esc = { n: 10, t: 9, r: 13, a: 7, b: 8, f: 12, v: 11 };
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== "\\") { for (const b of utf8(s[i])) bytes.push(b); continue; }
    const oct = /^[0-7]{3}/.exec(s.slice(i + 1));
    if (oct) { bytes.push(parseInt(oct[0], 8)); i += 3; }
    else { i++; bytes.push(esc[s[i]] ?? s.charCodeAt(i)); }
  }
  try { return decodeURIComponent(bytes.map(b => "%" + b.toString(16).padStart(2, "0")).join("")); }
  catch { return s; }
}
const utf8 = (c) => { const e = encodeURIComponent(c); return e[0] === "%" ? e.slice(1).split("%").map(x => parseInt(x, 16)) : [c.charCodeAt(0)]; };
const side = (line) => { const p = unquote(line.slice(4).replace(/\t$/, "")); return p === "/dev/null" ? null : p.replace(/^[ab]\//, ""); };

/** A unified git patch as files with numbered lines: k is "@", "+", "-", " " or "\\". */
export function parsePatch(text) {
  const files = [];
  let file = null, old = 0, next = 0, leftOld = 0, leftNew = 0, start = 0;
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  const finish = (end) => { if (file) { file.hash = hash(lines.slice(start, end).join("\n")); file.generated = GENERATED.test(file.path); } };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (leftOld > 0 || leftNew > 0) {
      const k = line[0] ?? " ";
      if (k === "\\") continue;
      const row = { k, text: line.slice(1).replace(/\r$/, "") };
      if (k === "-") { row.n = old++; leftOld--; file.del++; }
      else if (k === "+") { row.n = next++; leftNew--; file.add++; }
      else { row.k = " "; row.n = next++; old++; leftOld--; leftNew--; }
      if (file.lines.length < MAX_LINES) file.lines.push(row); else file.cut = true;
      continue;
    }
    if (line.startsWith("diff --git ")) {
      finish(i);
      start = i;
      const half = /^diff --git a\/(.*) b\/\1$/.exec(line);
      const quoted = /"?b\/(.*?)"?$/.exec(line);
      file = { path: half?.[1] ?? quoted?.[1] ?? line.slice(11), from: null, status: "M", add: 0, del: 0, binary: false, cut: false, lines: [] };
      files.push(file);
    } else if (!file) continue;
    else if (line.startsWith("new file")) file.status = "A";
    else if (line.startsWith("deleted file")) file.status = "D";
    else if (line.startsWith("rename from ")) { file.status = "R"; file.from = unquote(line.slice(12)); }
    else if (line.startsWith("rename to ")) file.path = unquote(line.slice(10));
    else if (line.startsWith("Binary files ") || line === "GIT binary patch") file.binary = true;
    else if (line.startsWith("--- ")) { const p = side(line); if (p && file.status !== "R") file.path = p; }
    else if (line.startsWith("+++ ")) { const p = side(line); if (p) file.path = p; }
    else {
      const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/.exec(line);
      if (!m) continue;
      old = +m[1]; next = +m[3]; leftOld = +(m[2] ?? 1); leftNew = +(m[4] ?? 1);
      if (file.lines.length < MAX_LINES) file.lines.push({ k: "@", text: m[5], at: +m[3] || +m[1] });
    }
  }
  finish(lines.length);
  for (const f of files) { pairWords(f.lines); longSpans(f.lines, extOf(f.path)); }
  return files;
}

// A removed run right before an added run: mark the part of each line that changed.
function pairWords(lines) {
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].k !== "-") continue;
    let mid = i; while (lines[mid]?.k === "-") mid++;
    let end = mid; while (lines[end]?.k === "+") end++;
    for (let a = i, b = mid; a < mid && b < end; a++, b++) {
      const x = lines[a].text, y = lines[b].text, short = Math.min(x.length, y.length);
      let p = 0; while (p < short && x[p] === y[p]) p++;
      let s = 0; while (s < short - p && x[x.length - 1 - s] === y[y.length - 1 - s]) s++;
      // Mostly different lines read better plain than as one big highlight.
      const same = x.slice(0, p).trim().length + s;
      if (p + s === 0 || same < Math.max(x.trim().length, y.trim().length) * 0.35) continue;
      if (x.length - s > p) lines[a].hot = [p, x.length - s];
      if (y.length - s > p) lines[b].hot = [p, y.length - s];
    }
    i = end - 1;
  }
}

// Lines inside a comment or a Python text that goes over several lines: `all` is their color.
function longSpans(lines, ext) {
  const py = ext === "py";
  if (!py && !/^([cm]?[jt]sx?|java|go|rs|c|h|cc|cpp|cs|php|css|scss|kt|swift|dart|proto|sql)$/.test(ext)) return;
  let inside = { "-": null, "+": null }, head = [];
  for (const line of lines) {
    if (line.k === "@") { inside = { "-": null, "+": null }; head = []; continue; }
    // A comment that began above the hunk shows only its end.
    if (!py && head) {
      if (line.text.includes("/*")) head = null;
      else { head.push(line); if (/^[^"'`]*\*\//.test(line.text)) { for (const l of head) l.all = "c"; head = null; } }
    }
    const me = line.k === "-" ? "-" : "+";
    let open = inside[me], was = open, at = 0;
    const t = line.text;
    for (;;) {
      if (open) { const i = t.indexOf(open, at); if (i < 0) break; at = i + open.length; open = null; }
      else {
        const m = (py ? /"""|'''/g : /\/\*/g); m.lastIndex = at;
        const hit = m.exec(t);
        if (!hit || (!py && !/^\s*$/.test(t.slice(0, hit.index)))) break;
        open = py ? hit[0] : "*/"; at = hit.index + hit[0].length;
      }
    }
    if (line.all) continue;
    if (was || open) line.all = py ? "s" : "c";
    inside[me] = open;
    if (line.k === " ") inside["-"] = open;
  }
}

// ---- Light syntax colors, one line at a time ----
const WORDS = new Set(("abstract as async await break case catch class const continue debugger declare def default del delete do elif else enum except export extends " +
  "extern final finally fn for foreach from func function go if impl implements import in instanceof interface is lambda let loop match mod module mut namespace new " +
  "not of or and override package pass private protected pub public raise readonly ref return select self static struct super switch template then this throw trait try " +
  "type typedef typename typeof union unsafe use using var virtual void when where while with yield local end echo fi done esac").split(" "));
const CONST = new Set("true false null undefined None True False nil NULL nullptr NaN".split(" "));
const HASHES = new Set("py sh bash zsh yml yaml toml rb conf ini dockerfile makefile tf r pl env gitignore".split(" "));
const PLAIN = new Set("md txt csv lock svg".split(" "));
const DATA = new Set("yml yaml toml json jsonc conf ini".split(" "));   // no keywords in these
const langs = {};
function lexer(ext) {
  const tail = HASHES.has(ext) ? "#.*" : ext === "sql" || ext === "lua" ? "--.*" : ext === "html" || ext === "xml" || ext === "vue" ? "<!--.*?-->|//.*" : "//.*|/\\*.*?(?:\\*/|$)|^\\s*\\*(?:\\s.*|/)?$";
  return langs[ext] ??= new RegExp(`(${tail})|("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'|\`(?:[^\`\\\\]|\\\\.)*\`)|(\\b\\d[\\w.]*\\b)|([A-Za-z_$][\\w$]*)(?=(\\s*\\()?)`, "g");
}
export const extOf = (path) => { const n = path.split("/").pop().toLowerCase(); return n.includes(".") ? n.split(".").pop() : n; };

/** [[text, color], …]: color is "c"omment, "s"tring, "n"umber, "k"eyword, "f"unction, "t"ype or "". */
export function tokens(text, ext) {
  if (PLAIN.has(ext) || text.length > 1000) return [[text, ""]];
  const out = [], re = lexer(ext);
  let at = 0, m;
  re.lastIndex = 0;
  while ((m = re.exec(text))) {
    if (!m[0]) { re.lastIndex++; continue; }
    const c = m[1] ? "c" : m[2] ? (ext === "json" && text[re.lastIndex] === ":" ? "t" : "s") : m[3] ? "n" : DATA.has(ext) ? (CONST.has(m[4]) ? "n" : "") : WORDS.has(m[4]) ? "k" : CONST.has(m[4]) ? "n" : m[5] ? "f" : /^[A-Z][a-z]/.test(m[4]) ? "t" : "";
    if (!c) continue;
    if (m.index > at) out.push([text.slice(at, m.index), ""]);
    out.push([m[0], c]);
    at = m.index + m[0].length;
  }
  if (at < text.length || !out.length) out.push([text.slice(at), ""]);
  return out;
}

const WIDE = /[\p{Ideographic}\p{Emoji_Presentation}\u1100-\u115f\u3000-\ua4cf\uac00-\ud7a3\uff01-\uff60]/u;

/** A line cut into rows of `cols` columns, each a list of [text, color, hot]. */
export function wrap(line, ext, cols) {
  if (line.cols === cols) return line.rows;
  const src = line.text.length > 2000 ? line.text.slice(0, 2000) + "…" : line.text;
  const hots = line.hots ?? (line.hot ? [line.hot] : []);
  const rows = [[]];
  let col = 0, pos = 0;
  for (const [text, color] of line.all ? [[src, line.all]] : tokens(src, ext)) {
    let piece = "", hot = false;
    const push = () => { if (piece) rows[rows.length - 1].push([piece, color, hot]); piece = ""; };
    for (const ch of text) {
      const now = hots.some(([from, to]) => pos >= from && pos < to);
      if (now !== hot) { push(); hot = now; }
      const s = ch === "\t" ? " ".repeat(2 - (col % 2)) : ch;
      const w = ch === "\t" ? s.length : ch > "\u0fff" && WIDE.test(ch) ? 2 : 1;
      if (col + w > cols) { push(); rows.push([]); col = 0; }
      piece += s; col += w; pos += ch.length;
    }
    push();
  }
  line.cols = cols;
  return line.rows = rows;
}

export function wrapText(text, cols) {
  const out = [];
  for (const line of text.split("\n")) {
    let rest = line;
    while (rest.length > cols) {
      let cut = rest.lastIndexOf(" ", cols);
      if (cut < cols * 0.4) cut = cols;
      out.push(rest.slice(0, cut)); rest = rest.slice(cut).replace(/^ /, "");
    }
    out.push(rest);
  }
  return out;
}

export const noteKey = (path, line) => `${path}\0${line.k === "-" ? "-" : "+"}${line.n}`;

/** The diff as list items with their heights. */
export function diffItems(files, open, cols, notes, noteCols) {
  const items = [], sizes = [];
  const add = (item, h) => { items.push(item); sizes.push(h); };
  let full = false;
  files.forEach((f, fi) => {
    add({ key: `f\0${fi}`, type: "file", f, fi }, FILE);
    if (!open.has(f.path) || full) return;
    const ext = extOf(f.path);
    if (f.binary || !f.lines.length) add({ key: `m\0${fi}`, type: "message", text: f.binary ? "Binary or very large file: no text diff" : f.status === "R" ? "Renamed, no other change" : "No text changes" }, HUNK);
    for (let li = 0; li < f.lines.length; li++) {
      if (items.length > MAX_ITEMS) { full = true; add({ key: `m\0${fi}`, type: "message", text: "Too much to show at once: fold other files" }, HUNK); break; }
      const line = f.lines[li];
      if (line.k === "@") { add({ key: `h\0${fi}\0${li}`, type: "hunk", line, fi }, HUNK); continue; }
      add({ key: `l\0${fi}\0${li}`, type: "line", line, ext, fi, li }, wrap(line, ext, cols).length * ROW);
      const note = notes.get(noteKey(f.path, line));
      if (note) { const rows = wrapText(note.text, noteCols); add({ key: `n\0${fi}\0${li}`, type: "note", rows, fi }, rows.length * NOTE_ROW + NOTE_PAD); }
    }
    if (f.cut) add({ key: `c\0${fi}`, type: "message", text: `Showing the first ${MAX_LINES} lines of this file` }, HUNK);
    add({ key: `g\0${fi}`, type: "gap", fi }, GAP);
  });
  return { items, sizes };
}

/** A whole file as rows with every match of `q` marked, and where the matches are. */
export function findRows(text, q, ext, cols) {
  const items = [], sizes = [], hits = [];
  let at = 0;
  for (const [li, raw] of text.split("\n").entries()) {
    const line = { k: " ", n: li + 1, text: raw, hots: [] };
    const low = raw.toLowerCase(), hay = low.length === raw.length ? low : raw;
    for (let i = q ? hay.indexOf(q) : -1; i >= 0; i = hay.indexOf(q, i + q.length)) {
      line.hots.push([i, i + q.length]);
      hits.push({ li, start: at + i, end: at + i + q.length });
    }
    at += raw.length + 1;
    items.push({ key: `t\0${li}`, type: "line", find: true, line, ext, li });
  }
  longSpans(items.map(i => i.line), ext);
  for (const { line } of items) sizes.push(wrap(line, ext, cols).length * ROW);
  return { items, sizes, hits };
}

/** Paths as a folded tree; a folder with a single folder in it shares its row. */
export function buildTree(paths) {
  const root = { dirs: new Map(), files: [] };
  for (const path of paths) {
    const parts = path.split("/"), name = parts.pop();
    let at = root;
    for (const p of parts) { let d = at.dirs.get(p); if (!d) at.dirs.set(p, d = { dirs: new Map(), files: [] }); at = d; }
    at.files.push(name);
  }
  return root;
}
const order = (a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : 1;
export function treeRows(root, open, marks) {
  const out = [];
  const walk = (node, prefix, depth) => {
    for (const first of [...node.dirs.keys()].sort(order)) {
      let name = first, d = node.dirs.get(first);
      while (!d.files.length && d.dirs.size === 1) { const [k, v] = d.dirs.entries().next().value; name += "/" + k; d = v; }
      const path = prefix + name, on = open.has(path);
      out.push({ dir: true, path, name, depth, open: on, mark: marks.dirs.has(path) });
      if (on) walk(d, path + "/", depth + 1);
    }
    for (const name of [...node.files].sort(order)) out.push({ dir: false, path: prefix + name, name, depth, mark: marks.files.get(prefix + name) });
  };
  walk(root, "", 0);
  return out;
}
export function marksOf(files) {
  const dirs = new Set(), map = new Map();
  for (const f of files) { map.set(f.path, f.status); const p = f.path.split("/"); for (let i = 1; i < p.length; i++) dirs.add(p.slice(0, i).join("/")); }
  return { files: map, dirs };
}

/** PRs that ask for my review (marked) and my own, each once, newest first. */
export function yoursOf(asked, own) {
  const all = new Map();
  for (const p of asked) if (p?.url) all.set(p.url, { ...p, asked: true });
  for (const p of own) if (p?.url && !all.has(p.url)) all.set(p.url, p);
  return [...all.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Which PRs of which repos make up a page, when `plan` ([{ repo, n }]) is read as one long list. */
export function spansOf(plan, page, size) {
  const spans = [];
  let at = 0;
  for (const { repo, n } of plan) {
    const from = Math.max(0, page * size - at), to = Math.min(n, (page + 1) * size - at);
    if (from < to) spans.push({ repo, from, to });
    at += n;
  }
  return spans;
}

export function checksOf(rollup) {
  let ok = 0, bad = 0, wait = 0;
  for (const c of rollup ?? []) {
    const s = c.conclusion || c.state || c.status || "";
    if (/^(FAILURE|ERROR|TIMED_OUT|ACTION_REQUIRED|STARTUP_FAILURE)$/.test(s)) bad++;
    else if (/^(PENDING|QUEUED|IN_PROGRESS|EXPECTED|WAITING|REQUESTED)$/.test(s)) wait++;
    else if (s === "SUCCESS") ok++;
  }
  return bad ? "fail" : wait ? "wait" : ok ? "ok" : null;
}

export function ago(iso, now = Date.now()) {
  const m = Math.max(0, Math.floor((now - Date.parse(iso)) / 60000));
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`;
}

/** What the agent gets. */
export function notesMessage(where, notes) {
  return `Review notes on ${where}:\n\n` + notes.map(n => `- ${n.path}:${n.line}${n.k === "-" ? " (removed line)" : ""}\n  \`${n.code.trim().slice(0, 160)}\`\n  ${n.text}`).join("\n");
}
