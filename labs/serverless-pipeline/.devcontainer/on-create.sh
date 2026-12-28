#!/usr/bin/env bash
# רץ פעם אחת, כשה-Codespace נוצר, לפני שהטרמינל הראשון נפתח (onCreateCommand).
set -euo pipefail

# בתמונה המוכנה מראש החבילות כבר מותקנות
if ! python3 -c 'import boto3, bidi' 2>/dev/null; then
  pip install --user --quiet --disable-pip-version-check "boto3>=1.35" "python-bidi>=0.6,<0.7"
fi

# הודעת פתיחה בכל טרמינל חדש
if ! grep -q "lab welcome" "$HOME/.bashrc" 2>/dev/null; then
  echo 'command -v lab >/dev/null && lab welcome' >> "$HOME/.bashrc"
fi
