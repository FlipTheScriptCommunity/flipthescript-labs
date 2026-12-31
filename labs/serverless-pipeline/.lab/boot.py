#!/usr/bin/env python3
# מפעיל את Floci ברקע ומדווח התקדמות אמיתית, מ-0 עד 100, לקובץ מצב.
# lab קורא את הקובץ ומציג ממנו את פס ההתקדמות.
#
#   boot.py --background   מתחיל תהליך מנותק וחוזר מיד
#   boot.py                רץ בחזית
#
# ספרייה סטנדרטית בלבד, כדי שירוץ גם לפני התקנת חבילות.

import fcntl
import http.client
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from pathlib import Path

IMAGE = os.environ.get("FLOCI_IMAGE", "floci/floci:2.6.0")
# גודל ההורדה הדחוסה של התמונה; משמש להערכה עד שכל גודלי השכבות ידועים.
IMAGE_BYTES = 88_000_000
LAMBDA_IMAGE = "public.ecr.aws/lambda/python:3.12"
ENDPOINT = os.environ.get("AWS_ENDPOINT_URL", "http://localhost:4566")
BOOT_DIR = Path(tempfile.gettempdir()) / "fts-lab-boot"
STATUS_FILE = BOOT_DIR / "status.json"
LOCK_FILE = BOOT_DIR / "lock"
LOG_FILE = BOOT_DIR / "boot.log"

DOCKER_TIMEOUT = 90
HEALTH_TIMEOUT = 120


def healthy():
    try:
        with urllib.request.urlopen(f"{ENDPOINT}/_localstack/health", timeout=2) as r:
            return r.status == 200
    except (OSError, http.client.HTTPException):
        return False


def read_status():
    try:
        return json.loads(STATUS_FILE.read_text())
    except (OSError, ValueError):
        return {"pct": 0, "stage": "מתחיל", "error": None}


def running():
    """האם תהליך הפעלה רץ עכשיו (מחזיק את המנעול)."""
    try:
        with open(LOCK_FILE, "w") as f:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        return True
    except OSError:
        return False
    return False


def acquire(lock):
    # כמה ניסיונות, כי running() מחזיק את המנעול לרגע בזמן הבדיקה
    for _ in range(20):
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return True
        except BlockingIOError:
            time.sleep(0.05)
    return False


def spawn():
    BOOT_DIR.mkdir(parents=True, exist_ok=True)
    with open(LOG_FILE, "a") as log:
        subprocess.Popen([sys.executable, str(Path(__file__).resolve())],
                         stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                         start_new_session=True)


class Progress:
    def __init__(self):
        self.pct = 0
        self.stage = ""
        self.set(0, "מתחיל")

    def set(self, pct, stage=None, error=None):
        # הפס אף פעם לא זז אחורה
        self.pct = max(self.pct, min(100, int(pct)))
        self.stage = stage or self.stage
        tmp = STATUS_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(
            {"pct": self.pct, "stage": self.stage, "error": error}, ensure_ascii=False))
        tmp.replace(STATUS_FILE)


def docker(*args, check=False):
    return subprocess.run(["docker", *args], check=check, text=True,
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT)


def wait_for_docker(p):
    p.set(1, "מפעיל את Docker")
    start = time.monotonic()
    while (info := docker("info")).returncode != 0:
        waited = time.monotonic() - start
        if waited > DOCKER_TIMEOUT:
            raise RuntimeError(f"Docker did not start: {info.stdout.strip()[-250:]}")
        p.set(1 + 9 * waited / DOCKER_TIMEOUT)
        time.sleep(1)
    p.set(10)


def pull_with_progress(p):
    """מוריד דרך ה-API של Docker, שמדווח כמה בתים ירדו מכל שכבה."""
    name, tag = IMAGE.rsplit(":", 1)
    conn = http.client.HTTPConnection("localhost")
    conn.sock = socket.socket(socket.AF_UNIX)
    conn.sock.connect("/var/run/docker.sock")
    query = urllib.parse.urlencode({"fromImage": name, "tag": tag})
    conn.request("POST", f"/images/create?{query}")
    resp = conn.getresponse()
    if resp.status != 200:
        raise RuntimeError(resp.read().decode(errors="replace"))
    current, total = {}, {}
    for raw in resp:
        event = json.loads(raw)
        if "error" in event:
            raise RuntimeError(event["error"])
        layer, status = event.get("id"), event.get("status", "")
        detail = event.get("progressDetail") or {}
        if status == "Downloading" and detail.get("total"):
            current[layer], total[layer] = detail["current"], detail["total"]
        elif status == "Download complete" and layer in total:
            current[layer] = total[layer]
        else:
            continue
        p.set(10 + 65 * sum(current.values()) / max(IMAGE_BYTES, sum(total.values())))
    conn.close()


def ensure_image(p):
    if docker("image", "inspect", IMAGE).returncode != 0:
        p.set(10, "מוריד את Floci")
        try:
            pull_with_progress(p)
        except Exception as e:
            print(f"API pull failed, falling back to docker pull: {e}", flush=True)
        if docker("image", "inspect", IMAGE).returncode != 0:
            out = docker("pull", IMAGE)
            if out.returncode != 0:
                raise RuntimeError(out.stdout)
    p.set(80)


def start_floci(p):
    p.set(80, "מפעיל את Floci")
    if docker("container", "inspect", "floci").returncode == 0:
        docker("start", "floci", check=True)
    else:
        docker("run", "-d", "--name", "floci", "--restart", "unless-stopped",
               "-p", "4566:4566",
               "-v", "/var/run/docker.sock:/var/run/docker.sock",
               "-v", "floci-data:/app/data",
               "-e", "FLOCI_STORAGE_MODE=persistent",
               "-u", "root", IMAGE, check=True)
    p.set(85, "מחכה ש-AWS המדומה יענה")
    start = time.monotonic()
    while not healthy():
        waited = time.monotonic() - start
        if waited > HEALTH_TIMEOUT:
            raise RuntimeError("Floci did not become healthy")
        p.set(85 + min(14, waited))
        time.sleep(0.5)


def main():
    BOOT_DIR.mkdir(parents=True, exist_ok=True)
    with open(LOCK_FILE, "w") as lock:
        if not acquire(lock):
            return 0  # הפעלה אחרת כבר רצה
        p = Progress()
        try:
            wait_for_docker(p)
            ensure_image(p)
            start_floci(p)
        except Exception as e:
            detail = getattr(e, "stdout", None) or str(e)
            print(f"boot failed: {detail}", flush=True)
            p.set(p.pct, error=detail.strip()[-300:])
            return 1
        p.set(100, "הכול מוכן")
    # הורדה מוקדמת של סביבת הריצה של Lambda, כדי שאתגר 5 ירוץ מהר.
    # מחוץ למנעול: המעבדה כבר מוכנה ולא מחכים לזה.
    if docker("image", "inspect", LAMBDA_IMAGE).returncode != 0:
        docker("pull", "-q", LAMBDA_IMAGE)
    return 0


if __name__ == "__main__":
    if "--background" in sys.argv:
        spawn()
    else:
        sys.exit(main())
