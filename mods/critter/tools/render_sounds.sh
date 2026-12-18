#!/usr/bin/env bash
# Renders the sounds of a catch: bash tools/render_sounds.sh
# tools/sounds/<composition>.js (Strudel) -> sounds/<name>.mp3, the only kind playSound takes.
# Needs node, lame and a Strudel renderer with a sfx.mjs, in $AUDIOFX. See ASSETS.md.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); lib="${AUDIOFX:-$HOME/Projects/audiofx-study}"; tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
mkdir -p "$here/../sounds"
while read -r from to level seconds; do # level: RMS in dBFS
  (cd "$lib" && node sfx.mjs render "$here/sounds/$from.js" "$tmp/$to.wav" "$level" "$seconds" </dev/null >/dev/null)
  lame --quiet -V 3 "$tmp/$to.wav" "$here/../sounds/$to.mp3" </dev/null
  echo "$to"
done <<LIST
throw throw -30 1
suck suck -24 1
bounce bounce -27 1
rock rock -27 1
escape escape -23 1
caught caught -22 1
caught-special caught-special -20 2
out out -24 1
LIST
