// Everything the panel runs. Read-only: no command here writes to a repo or to GitHub.
import { exec } from "herdr";
import { parsePatch, yoursOf, spansOf } from "./model.js";

// Nothing under .git is written either: no index refresh, no lock, no fsmonitor.
const G = "git --no-optional-locks -c core.fsmonitor=false -c diff.autoRefreshIndex=false -c core.quotePath=true";
const D = "--no-color --no-ext-diff --no-textconv -M --src-prefix=a/ --dst-prefix=b/";
const HEAD = `h=$(git rev-parse -q --verify HEAD) || h=4b825dc642cb6eb9a060e54bf8d69288fbee4904`;
const MAX_FILES = 900, MAX_NEW = 150;

async function sh(script, args, place, timeout = 30000) {
  const r = await exec("sh", ["-c", script, "review", ...args], { cwd: place.root ?? place.cwd, on: place.on, timeout });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n")[0] || `exit ${r.code}`);
  return r.stdout;
}

export async function topOf(place) {
  const r = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: place.cwd, on: place.on });
  return r.code === 0 ? r.stdout.trim() : null;
}

/** Repos right inside a folder, worktrees too: changed ones first, then the latest commit. */
export async function reposIn(folder, on) {
  const out = await sh(`n=0; for g in "$1"/*/.git "$1"/.git; do [ -e "$g" ] || continue; n=$((n+1)); [ $n -gt 80 ] && break
    ( d=\${g%/.git}; b=$(git -C "$d" symbolic-ref -q --short HEAD || git -C "$d" rev-parse --short HEAD 2>/dev/null)
      c=$(git --no-optional-locks -C "$d" status --porcelain 2>/dev/null | wc -l | tr -d ' ')
      t=$(git -C "$d" log -1 --format=%ct 2>/dev/null); printf '%s\\t%s\\t%s\\t%s\\n' "$d" "$b" "$c" "\${t:-0}" ) &
    [ $((n % 12)) -eq 0 ] && wait; done; wait`, [folder], { cwd: folder, on }, 60000);
  return out.split("\n").filter(Boolean).map(l => { const [root, branch, dirty, at] = l.split("\t"); return { root, branch, dirty: +dirty, at: +at, name: root.split("/").pop() }; })
    .sort((a, b) => (b.dirty > 0) - (a.dirty > 0) || b.at - a.at);
}

/** Changes whenever the work tree, HEAD or the branch does. */
export const localStamp = (place) => sh(`${HEAD}; { echo $h; git symbolic-ref -q HEAD; ${G} diff $h ${D}; git ls-files -o --exclude-standard -z | xargs -0 -r ls -ld; } 2>/dev/null | cksum`, [], place);

export async function local(place) {
  const [head, patch] = split(await sh(`${HEAD}; git symbolic-ref -q --short HEAD || git rev-parse --short HEAD 2>/dev/null || echo; echo; ${G} diff $h ${D}`, [], place));
  const fresh = (await sh("git ls-files -o --exclude-standard -z", [], place)).split("\0").filter(Boolean);
  let added = "";
  if (fresh.length) added = await sh(`for f in "$@"; do if [ -d "$f" ]; then :; elif [ "$(wc -c < "$f" 2>/dev/null || echo 0)" -gt 200000 ]; then
      printf 'diff --git a/%s b/%s\\nnew file mode 100644\\nBinary files /dev/null and b/%s differ\\n' "$f" "$f" "$f"
    else ${G} diff --no-index ${D} -- /dev/null "$f"; fi; done; true`, fresh.slice(0, MAX_NEW), place);
  const files = parsePatch(patch + added);
  const more = Math.max(0, fresh.length - MAX_NEW) + Math.max(0, files.length - MAX_FILES);
  return { files: files.slice(0, MAX_FILES), branch: head.trim(), more };
}

// The first lines up to an empty one, and what follows.
function split(text) { const at = text.indexOf("\n\n"); return at < 0 ? [text, ""] : [text.slice(0, at), text.slice(at + 2)]; }

export async function branch(place) {
  const [head, patch] = split(await sh(`b=$(git symbolic-ref -q --short refs/remotes/origin/HEAD)
    [ -n "$b" ] || for c in origin/main origin/master main master; do git rev-parse -q --verify "$c" >/dev/null && { b=$c; break; }; done
    [ -n "$b" ] || { echo "No main branch to compare with" >&2; exit 1; }
    echo "$b"; git rev-list --left-right --count "$b...HEAD"; echo; ${G} diff ${D} "$b...HEAD"`, [], place));
  const [base, counts] = head.split("\n"), [behind, ahead] = counts.split(/\s+/).map(Number);
  const files = parsePatch(patch);
  return { files: files.slice(0, MAX_FILES), base, ahead, behind, more: Math.max(0, files.length - MAX_FILES) };
}

// GitHub is asked from this machine, for the account gh is signed in to: no repo or folder matters.
async function gh(args, partial = false) {
  let r;
  try { r = await exec("gh", args, { timeout: 60000 }); }
  catch (e) { throw new Error(/not found|No such file/i.test(String(e)) ? "GitHub's gh is not installed here" : String(e)); }
  // A repo that is gone fails its part of a query only; the rest is still there.
  if (r.code !== 0 && !(partial && r.stdout.includes('"data":{'))) throw new Error((r.stderr || r.stdout).trim().split("\n")[0] || `gh: exit ${r.code}`);
  return r.stdout;
}
const ask = async (query) => JSON.parse(await gh(["api", "graphql", "-f", `query=${query}`], true)).data ?? {};

const PR = "number title url state isDraft reviewDecision additions deletions updatedAt headRefName baseRefName author{login} repository{name nameWithOwner} commits(last:1){nodes{commit{statusCheckRollup{state}}}}";
const DAYS = 30, DEEP = 100, PASSIVE = new Set(["WatchEvent", "ForkEvent", "MemberEvent"]);
export const PAGE = 10;
const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
const repoQuery = (names, body) => ask(`{${names.map((n, i) => { const [owner, name] = n.split("/"); return `r${i}:repository(owner:"${owner}",name:"${name}"){${body(i)}}`; }).join(" ")}}`);

let me = null;
/** Repos the account did something in lately (pushes, PRs, reviews, comments; private ones too), the latest first. */
async function activeRepos() {
  me ??= JSON.parse(await gh(["api", "user"])).login;
  const since = new Date(Date.now() - DAYS * 864e5).toISOString();
  const pages = await Promise.all([1, 2, 3].map(p => gh(["api", `users/${me}/events?per_page=100&page=${p}`]).then(JSON.parse, (e) => { if (p === 1) throw e; return []; })));
  const events = pages.flat().filter(e => e.created_at >= since && !PASSIVE.has(e.type) && /^[\w.-]+\/[\w.-]+$/.test(e.repo.name));
  return [...new Set(events.sort((a, b) => b.created_at.localeCompare(a.created_at)).map(e => e.repo.name))];
}

/**
 * Open PRs: `yours` (own, or asking for this account's review), and the rest in the repos it was active in lately.
 * Of the rest only the counts and one page are read: `want` is its number, or "all". `some` gets `yours` early.
 */
export async function prs(want, some) {
  const find = (who) => `search(query:"is:pr is:open archived:false ${who} sort:updated-desc",type:ISSUE,first:50){nodes{...on PullRequest{${PR}}}}`;
  const mine = ask(`{asked:${find("review-requested:@me")} own:${find("author:@me")}}`).then(d => {
    const yours = yoursOf(d.asked?.nodes ?? [], d.own?.nodes ?? []);
    some?.({ yours, pages: {} });
    return yours;
  });
  const count = activeRepos().then(async names => names.length ? Object.values(await repoQuery(names, () => "nameWithOwner isArchived pullRequests(states:OPEN){totalCount}")) : []);
  const [yours, counts] = await Promise.all([mine, count]);
  const plan = [];
  let more = 0;
  for (const r of counts) {
    if (!r || r.isArchived) continue;
    const own = yours.filter(p => p.repository.nameWithOwner === r.nameWithOwner).length, all = r.pullRequests.totalCount - own, n = Math.min(all, DEEP - own);
    if (n > 0) plan.push({ repo: r.nameWithOwner, n });
    more += Math.max(0, all - n);
  }
  const total = plan.reduce((a, r) => a + r.n, 0), page = want === "all" ? want : Math.min(want, Math.max(0, Math.ceil(total / PAGE) - 1));
  const list = { yours, plan, total, more, page, pages: {} };
  list.pages[page] = await others(list, page);
  return list;
}

/** One page of the rest, or "all" of it: repos in the plan's order, newest PRs first in each. */
export async function others(list, page) {
  const spans = page === "all" ? list.plan.map(({ repo, n }) => ({ repo, from: 0, to: n })) : spansOf(list.plan, page, PAGE);
  const yours = new Set(list.yours.map(p => p.url)), own = (repo) => list.yours.filter(p => p.repository.nameWithOwner === repo).length;
  return (await Promise.all(chunks(spans, 4).map(async part => {
    const d = await repoQuery(part.map(s => s.repo), (i) => `pullRequests(states:OPEN,first:${Math.min(DEEP, part[i].to + own(part[i].repo))},orderBy:{field:UPDATED_AT,direction:DESC}){nodes{${PR}}}`);
    return part.flatMap((s, i) => (d[`r${i}`]?.pullRequests.nodes ?? []).filter(p => p && !yours.has(p.url)).slice(s.from, s.to));
  }))).flat();
}
export async function pr(p) {
  const at = [String(p.number), "-R", p.repository.nameWithOwner];
  const [patch, about] = await Promise.all([
    gh(["pr", "diff", ...at, "--color", "never"]),
    gh(["pr", "view", ...at, "--json", "body"]).then(t => JSON.parse(t).body ?? "").catch(() => ""),
  ]);
  const files = parsePatch(patch);
  return { files: files.slice(0, MAX_FILES), about: about.replace(/\r/g, "").replace(/<!--[\s\S]*?-->/g, "").trim(), more: Math.max(0, files.length - MAX_FILES) };
}

/** owner/name of a folder's GitHub remote, or null. */
export async function slugOf(place) {
  const r = await exec("git", ["config", "--get", "remote.origin.url"], { cwd: place.root, on: place.on });
  return r.code === 0 ? /[/:]([^/:]+\/[^/]+?)(?:\.git)?\/?$/.exec(r.stdout.trim())?.[1] ?? null : null;
}

export const tree = async (place) => [...new Set((await sh("git ls-files -co --exclude-standard -z", [], place)).split("\0").filter(Boolean))].slice(0, 30000);
