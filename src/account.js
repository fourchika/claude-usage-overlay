'use strict';

/**
 * account.js
 * -------------------------------------------------------------
 * Fetches LIVE Claude subscription usage from the same account endpoint
 * Claude Code's own `/usage` command uses:
 *
 *   GET https://api.anthropic.com/api/oauth/usage
 *   Authorization: Bearer <oauth access token>
 *   anthropic-beta: oauth-2025-04-20
 *
 * The OAuth token is read from the local Claude Code credentials file
 * (~/.claude/.credentials.json) — the same file Claude Code writes. We never
 * transmit it anywhere except to Anthropic's own API. If the token is expired
 * we refresh it via the standard OAuth refresh grant and write the rotated
 * tokens back (atomically, with a one-time backup) so Claude Code keeps working.
 *
 * Response shape (observed):
 *   {
 *     "five_hour":  { "utilization": 79, "resets_at": "2026-..+00:00" },
 *     "seven_day":  { "utilization": 27, "resets_at": "2026-..+00:00" },
 *     "seven_day_opus":   null | { utilization, resets_at },
 *     "extra_usage": { "is_enabled": false, ... }
 *   }
 * utilization is an integer percent (0-100).
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const CRED_PATH = path.join(os.homedir(), '.claude', '.credentials.json');
const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage';
const TOKEN_URL = 'https://platform.claude.com/v1/oauth/token';
const CLIENT_ID = '9d1c250a-e61b-44d9-88ed-5944d1962f5e'; // Claude Code OAuth client
const BETA = 'oauth-2025-04-20';
const UA = 'usage-overlay/1.0';

function readCreds() {
  try {
    const d = JSON.parse(fs.readFileSync(CRED_PATH, 'utf8'));
    return d && d.claudeAiOauth ? d.claudeAiOauth : null;
  } catch {
    return null;
  }
}

/** Persist refreshed tokens without disturbing the rest of the file. */
function writeCreds(patch) {
  try {
    const raw = fs.readFileSync(CRED_PATH, 'utf8');
    const doc = JSON.parse(raw);
    doc.claudeAiOauth = { ...(doc.claudeAiOauth || {}), ...patch };

    const backup = CRED_PATH + '.overlay-bak';
    if (!fs.existsSync(backup)) {
      try {
        fs.copyFileSync(CRED_PATH, backup);
      } catch {
        /* best effort */
      }
    }
    const tmp = CRED_PATH + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(doc, null, 2));
    fs.renameSync(tmp, CRED_PATH); // atomic on same volume
  } catch {
    /* never let a write failure crash the poll loop */
  }
}

async function refreshToken(refresh) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({
      grant_type: 'refresh_token',
      refresh_token: refresh,
      client_id: CLIENT_ID,
    }),
  });
  if (!res.ok) throw new Error('refresh failed: HTTP ' + res.status);
  const j = await res.json();
  if (!j.access_token) throw new Error('refresh: no access_token');
  const patch = {
    accessToken: j.access_token,
    refreshToken: j.refresh_token || refresh,
    expiresAt: Date.now() + (j.expires_in ? j.expires_in * 1000 : 3600 * 1000),
  };
  writeCreds(patch);
  return patch.accessToken;
}

function fetchUsage(token) {
  return fetch(USAGE_URL, {
    headers: {
      Authorization: 'Bearer ' + token,
      'anthropic-beta': BETA,
      Accept: 'application/json',
      'User-Agent': UA,
    },
  });
}

function pick(node) {
  if (!node || typeof node.utilization !== 'number') return null;
  return {
    util: node.utilization,
    resetsAt: node.resets_at ? Date.parse(node.resets_at) : null,
  };
}

/**
 * Returns a normalized usage snapshot, or an { error } object the UI can show.
 * error codes: 'auth' | 'network' | 'rate' | 'http' | 'parse'
 */
async function getUsage() {
  const creds = readCreds();
  if (!creds || !creds.accessToken) {
    return { error: 'auth', message: 'No Claude login found' };
  }

  let token = creds.accessToken;
  let res;
  try {
    res = await fetchUsage(token);
  } catch (e) {
    return { error: 'network', message: String((e && e.message) || e) };
  }

  if (res.status === 401 && creds.refreshToken) {
    try {
      token = await refreshToken(creds.refreshToken);
      res = await fetchUsage(token);
    } catch {
      return { error: 'auth', message: 'Session expired — open Claude Code' };
    }
  }

  if (res.status === 429) {
    const ra = parseInt(res.headers.get('retry-after') || '', 10);
    return { error: 'rate', message: 'Rate limited', retryAfter: Number.isFinite(ra) ? ra : null };
  }
  if (!res.ok) return { error: 'http', message: 'HTTP ' + res.status };

  let j;
  try {
    j = await res.json();
  } catch {
    return { error: 'parse', message: 'Bad response' };
  }

  const extra =
    j.extra_usage && j.extra_usage.is_enabled
      ? { util: j.extra_usage.utilization || 0, resetsAt: null }
      : null;

  return {
    ok: true,
    plan: creds.subscriptionType || '',
    session: pick(j.five_hour),
    weekly: pick(j.seven_day),
    opus: pick(j.seven_day_opus),
    extra,
    fetchedAt: Date.now(),
  };
}

module.exports = { getUsage };
