#!/usr/bin/env bash
# Nomad Navigator: one-time setup on the Project NOMAD computer.
#
#   1. Makes Nomad Navigator's data folder.
#   2. Shows Project NOMAD's maps inside it, READ-ONLY (a bind mount kept in /etc/fstab).
#      Only the maps folder is shared. Nothing is copied, and Nomad Navigator can't change the maps.
#   3. Downloads the ready-made image from GitHub (ghcr.io).
#   4. Prints what to type in Project NOMAD's Add App form.
#
# Safe to run again: it skips what's already done. It never deletes anything.
#
# Usage (as root):   sudo bash install.sh            # newest version
#                    sudo bash install.sh 1.3.0      # a chosen version
set -euo pipefail

REPO_IMAGE="ghcr.io/xxentre/nomad-navigator"
STORAGE="/opt/project-nomad/storage"
MAPS="$STORAGE/maps"
APPDIR="$STORAGE/nomad-navigator"
MAPS_RO="$APPDIR/maps-ro"
FSTAB_LINE="$MAPS $MAPS_RO none bind,ro 0 0"
WANT="${1:-latest}"

say()  { printf '\n\033[1m%s\033[0m\n' "$*"; }
ok()   { printf '  ✅ %s\n' "$*"; }
fail() { printf '\n  ❌ %s\n\n' "$*" >&2; exit 1; }

say "Nomad Navigator setup"

# ---- checks ----
[ "$(id -u)" -eq 0 ] || fail "Run it with sudo:  sudo bash install.sh"
[ "$(uname -m)" = "x86_64" ] || fail "This computer is $(uname -m). Nomad Navigator needs a 64-bit Intel/AMD (x86_64) computer."
command -v docker >/dev/null || fail "Docker isn't installed. Install Project NOMAD first."
[ -d "$STORAGE" ] || fail "$STORAGE isn't there. Install Project NOMAD first."
if ! printf '%s' "$WANT" | grep -Eq '^(latest|[0-9]+\.[0-9]+\.[0-9]+)$'; then fail "Not a version: $WANT (use for example 1.3.0)"; fi
ok "x86_64, Docker and Project NOMAD found"

# ---- 1. data folder ----
say "1. Data folder"
mkdir -p "$MAPS_RO"
ok "$APPDIR"

# ---- 2. read-only maps link ----
say "2. Project NOMAD's maps, read-only"
if [ ! -d "$MAPS" ]; then
  echo "  ⚠ $MAPS isn't there yet. Download at least one map in Project NOMAD's Maps page, then run this again."
  echo "    (Everything else still works; the map would just be blank.)"
else
  if grep -qsF "$MAPS_RO" /etc/fstab; then
    ok "Already in /etc/fstab"
  else
    cp -p /etc/fstab "/etc/fstab.before-nomad-navigator"
    printf '%s\n' "$FSTAB_LINE" >> /etc/fstab
    ok "Added to /etc/fstab (a copy of the old file is /etc/fstab.before-nomad-navigator)"
  fi
  command -v systemctl >/dev/null && systemctl daemon-reload 2>/dev/null || true
  if findmnt -rno TARGET "$MAPS_RO" >/dev/null 2>&1; then
    ok "Already mounted"
  else
    mount "$MAPS_RO"
    ok "Mounted"
  fi
  opts="$(findmnt -rno OPTIONS "$MAPS_RO" || true)"
  case ",$opts," in
    *,ro,*) ok "Read-only, as it should be" ;;
    *) fail "The maps link is not read-only ($opts). Check /etc/fstab." ;;
  esac
  n="$(find "$MAPS_RO/pmtiles" -maxdepth 1 -name '*.pmtiles' 2>/dev/null | wc -l)"
  ok "$n map file(s) visible"
fi

# ---- 3. the image ----
say "3. Downloading the ready-made image (needs internet)"
docker pull "$REPO_IMAGE:$WANT"
VER="$(docker image inspect -f '{{ index .Config.Labels "org.opencontainers.image.version" }}' "$REPO_IMAGE:$WANT" 2>/dev/null || true)"
if [ -z "$VER" ] || [ "$VER" = "<no value>" ]; then VER="$WANT"; fi
if [ "$WANT" = "latest" ] && [ "$VER" != "latest" ]; then
  docker pull -q "$REPO_IMAGE:$VER" >/dev/null
fi
ok "$REPO_IMAGE:$VER"

# ---- 4. what to type in Project NOMAD ----
HOST="$(hostname)"
say "4. Now add the app in Project NOMAD (http://$HOST:8080 › Add App)"
cat <<EOF
  Docker Image:    $REPO_IMAGE:$VER
  Display name:    Nomad Navigator
  Category:        Productivity
  Icon:            Notes
  Port Mapping:    8590 > 8590
  Volume Mount:    $APPDIR : /app
  Resource Limits: 24576 MB and 6 CPU while building the whole US road data
                   (4096 MB and 2 CPU are enough for everyday use)

  Press Save & Restart, then open  http://$HOST:8590
  The first visit makes you the Admin, then the Road data panel opens.

  To update later: in Project NOMAD, edit Nomad Navigator, change the version
  at the end of the Docker Image, and press Save & Restart. (If Project NOMAD
  can't download it, run:  sudo docker pull $REPO_IMAGE:X.Y.Z  first.)
EOF
echo
