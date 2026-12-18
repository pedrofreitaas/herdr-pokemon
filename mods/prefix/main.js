// Prefix mode like the herdr TUI: Ctrl+B opens this popup, the next key runs
// an action, the popup closes. Ctrl+B again sends Ctrl+B to the program.
// "w" lists the spaces by sidebar position: 1-9 goes there, j/k + Enter too,
// "w" again opens the full picker.
// "r" enters resize mode: h/j/k/l (or arrows) resize until Esc/Enter.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, props, closeOverlay, theme, spaces, shared, setShared, layout } from "herdr";

const findNode = (at, id) => at?.id === id ? at : (at?.children ?? []).reduce((got, c) => got ?? findNode(c, id), null);
const go = (d) => ["pane.go", { direction: d }];
const resize = (d) => ["pane.resize", { direction: d }];

// [key, label, command, args]
const ACTIONS = [
  ["h j k l", "focus pane", null],
  ["c", "new tab", "tab.new", {}],
  ["n / p", "next / prev tab", null],
  ["1-9", "go to tab", null],
  ["v", "split right", "pane.split", { direction: "right" }],
  ["-", "split down", "pane.split", { direction: "down" }],
  ["z", "zoom pane", "pane.zoom", {}],
  ["x", "close pane", "pane.close", {}],
  ["X", "close tab", "tab.close", {}],
  ["D", "close space", "space.close", {}],
  ["N", "new space", "space.new", {}],
  ["G", "new worktree", "mod.open", { name: "worktree" }],
  ["w 1-9", "go to space", null],
  ["g", "picker", "mod.open", { name: "picker" }],
  ["b", "toggle sidebar", "layout.toggle", { id: "sidebar" }],
  ["d", "review panel (diff)", "review.toggle", {}],
  ["e", "files panel", "review.files", {}],
  ["r", "resize mode", null],
  ["P T W", "rename pane/tab/space", null],
  ["s", "settings", "app.settings", {}],
  ["?", "help", "app.help", {}],
  ["q", "close window", "window.close", {}],
  ["ctrl-b", "send Ctrl+B", null],
];

const MAP = {
  h: go("left"), j: go("down"), k: go("up"), l: go("right"),
  left: go("left"), down: go("down"), up: go("up"), right: go("right"),
  c: ["tab.new", {}],
  n: ["tab.next", {}], p: ["tab.prev", {}],
  v: ["pane.split", { direction: "right" }],
  "-": ["pane.split", { direction: "down" }],
  "%": ["pane.split", { direction: "right" }],
  '"': ["pane.split", { direction: "down" }],
  z: ["pane.zoom", {}],
  x: ["pane.close", {}],
  X: ["tab.close", {}],
  D: ["space.close", {}],
  N: ["space.new", {}],
  G: ["mod.open", { name: "worktree" }],
  g: ["mod.open", { name: "picker" }],
  b: ["layout.toggle", { id: "sidebar" }],
  d: ["review.toggle", {}], e: ["review.files", { tab: "files" }],
  P: ["pane.rename", {}],
  T: ["tab.rename", {}],
  W: ["space.rename", {}],
  s: ["app.settings", {}],
  "?": ["app.help", {}],
  q: ["window.close", {}],
  "ctrl-b": ["terminal.send_key", { keys: "ctrl-b" }],
};
for (let i = 1; i <= 9; i++) MAP[String(i)] = ["tab.select", { index: i }];

const RESIZE = {
  h: resize("left"), j: resize("down"), k: resize("up"), l: resize("right"),
  left: resize("left"), down: resize("down"), up: resize("up"), right: resize("right"),
};

export default class Prefix extends View {
  init(_props, cx) {
    this.resizing = false;
    this.spacing = false; // choosing a space (after "w")
    this.at = 0;
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.timer.after(50, () => this.handle.focus());
  }

  close() {
    closeOverlay(props().overlay);
  }

  onKey(e, cx) {
    const ks = e.keystroke ?? "";
    if (ks.includes("ctrl-") && ks !== "ctrl-b") return false;
    // Printable keys: use the typed char (so shift-x -> "X", shift-/ -> "?").
    const k = ks === "ctrl-b" ? "ctrl-b" : (e.key_char && e.key_char.length === 1 ? e.key_char : e.key);

    if (this.resizing) {
      const a = RESIZE[k];
      if (a) { run(a[0], a[1]); return true; }
      if (k === "escape" || k === "enter" || k === "q" || k === "r") { this.close(); return true; }
      return true;
    }
    if (this.spacing) {
      const list = spaces();
      const pick = (w) => { this.close(); if (w) run("space.select", { id: w.id }); };
      if (/^[1-9]$/.test(k)) { if (list[k - 1]) pick(list[k - 1]); return true; }
      if (k === "enter") { pick(list[this.at]); return true; }
      if (k === "w" || k === "g" || k === "/") { this.close(); run("mod.open", { name: "picker" }); return true; }
      if (k === "escape" || k === "q") { this.close(); return true; }
      if (list.length && (k === "j" || k === "down")) this.at = (this.at + 1) % list.length;
      if (list.length && (k === "k" || k === "up")) this.at = (this.at + list.length - 1) % list.length;
      cx.notify();
      return true;
    }
    if (k === "escape") { this.close(); return true; }
    if (k === "w") { this.spacing = true; this.at = Math.max(0, spaces().findIndex((w) => w.active)); cx.notify(); return true; }
    if (k === "r") { this.resizing = true; cx.notify(); return true; }
    const a = MAP[k];
    this.close();
    if (a?.[0].startsWith("review.") && findNode(layout(), "review")?.hidden) {
      // Commands reach shown mods only: show the panel and say which tab it should open on.
      setShared("review.ask", { tab: a[1].tab, at: Date.now() });
      run("layout.show", { id: "review" });
    } else if (a) run(a[0], a[0].startsWith("review.") ? {} : a[1]);
    return true;
  }

  render(cx) {
    const t = theme();
    const row = ([key, label]) =>
      h_flex().gap(10).items_center().h(22)
        .child(div().w(64).text_color(t.accent).font_semibold().child(key))
        .child(div().text_color(t.foreground).child(label));
    const color = (w) => { const c = (shared("space.colors") ?? {})[w.id]; return !c ? t.dim : c.startsWith("#") ? c : t[c] ?? t.dim; };
    const space = (w, i) =>
      h_flex().id(`space-${w.id}`).h(26).px(8).gap(10).items_center().rounded(7).cursor_pointer()
        .when(i === this.at, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
        .on_click(() => { this.close(); run("space.select", { id: w.id }); })
        .child(div().w(14).text_color(t.accent).font_semibold().child(i < 9 ? String(i + 1) : ""))
        .child(div().size(9).flex_none().rounded(3).bg(color(w)))
        .child(div().flex_1().truncate().text_color(t.foreground).child(w.name));
    const half = Math.ceil(ACTIONS.length / 2);
    const body = this.spacing
      ? v_flex().id("spaces").flex_1().min_h(0).gap(2).overflow_y_scroll().children(spaces().map(space))
      : this.resizing
      ? v_flex().gap(6).text_color(t.foreground)
          .child(div().child("h j k l / arrows: resize the focused pane"))
          .child(div().text_color(t.muted).child("Esc, Enter or r: done"))
      : h_flex().gap(24).items_start()
          .child(v_flex().flex_1().children(ACTIONS.slice(0, half).map(row)))
          .child(v_flex().flex_1().children(ACTIONS.slice(half).map(row)));
    return v_flex()
      .id("prefix")
      .track_focus(this.handle)
      .on_key_down((e, cx) => { if (this.onKey(e, cx)) cx.stop_propagation(); })
      .size_full().min_h(0).p(16).gap(10).bg(t.popover).text_size(13)
      .child(h_flex().items_center()
        .child(div().flex_1().text_size(14).font_semibold().text_color(t.foreground)
          .child(this.spacing ? "Go to space" : this.resizing ? "Prefix: resize mode" : "Prefix (Ctrl+B)"))
        .child(div().text_size(11).text_color(t.dim).child(this.spacing ? "1-9 · w: full menu · Esc" : "Esc")))
      .child(body);
  }
}
