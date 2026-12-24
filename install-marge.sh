#!/usr/bin/env bash
# Installe (ou met à jour) Marge sur Arch Linux : bash install-marge.sh
set -euo pipefail

URL="https://github.com/Chrlstopher-c/marge/releases/latest/download/marge-x86_64.pkg.tar.zst"

command -v pacman >/dev/null || { echo "Ce script est prévu pour Arch Linux (pacman introuvable)." >&2; exit 1; }
[ "$(uname -m)" = x86_64 ] || { echo "Seul x86_64 est construit pour l'instant." >&2; exit 1; }

tmp=$(mktemp -d)
trap 'rm -f "$tmp/marge-x86_64.pkg.tar.zst"; rmdir "$tmp"' EXIT

echo "Téléchargement de Marge…"
curl -fL --progress-bar -o "$tmp/marge-x86_64.pkg.tar.zst" "$URL"
sudo pacman -U "$tmp/marge-x86_64.pkg.tar.zst"
echo "C'est installé : « Marge » est dans ton lanceur d'applications."
