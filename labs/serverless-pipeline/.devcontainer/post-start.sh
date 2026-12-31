#!/usr/bin/env bash
# רץ בכל הפעלה של ה-Codespace: מפעיל את Floci ברקע וחוזר מיד.
# ההתקדמות מוצגת בטרמינל על ידי lab welcome. לוג: /tmp/fts-lab-boot/boot.log
set -euo pipefail

python3 "$(cd "$(dirname "$0")/.." && pwd)/.lab/boot.py" --background
# נותן לתהליך המנותק רגע להתחיל לפני שהמעטפת של postStartCommand נסגרת
sleep 1
