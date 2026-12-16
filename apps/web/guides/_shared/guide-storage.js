// Simulation-mode memory for the guides: what the student created survives a
// page refresh, in this browser only (localStorage). Real mode doesn't use
// this — it reads what exists straight from Floci.

const PREFIX = 'fts-labs:sim:';

export function loadGuideState(key, fallback) {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function saveGuideState(key, value) {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage unavailable or full — the guide still works, it just won't remember.
  }
}
