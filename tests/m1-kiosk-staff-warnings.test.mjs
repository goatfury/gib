import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const read = relative => readFileSync(new URL(relative, import.meta.url), 'utf8');
const kiosk = read('../m1/index.html');
const admin = read('../m1/admin/index.html');
const start = kiosk.indexOf('  function kioskTaskState(');
const end = kiosk.indexOf('  function renderKioskTaskStatus(');
assert.ok(start >= 0 && end > start, 'staff schedule status code exists');
const status = runInNewContext(kiosk.slice(start, end) + '\nkioskTaskState');
const current = { canonical: { current: true, status: {} } };
const ready = { phase: 'ready' };

test('staff page does not load or display the reminder diagnostic', () => {
  assert.doesNotMatch(kiosk, /attendance-warning\.js|id="attendanceWarning"/u);
  assert.match(admin, /id="attendanceLive"[^>]*\bhidden/u);
  assert.match(admin, /void attendanceLive\.open\(\)/u);
  assert.match(admin, /attendanceLive\.clear\(\)/u);
});

test('healthy and pending schedules do not show a failed-check warning', () => {
  assert.equal(status(current, ready, 'ready').text, 'Choose your name and classes, then tap Sign In.');
  for (const schedule of [{}, current, { canonical: { current: false, status: {} } }]) {
    const value = status(schedule, ready, 'loading');
    assert.equal(value.warning, false);
    assert.match(value.text, /Checking today’s schedule/u);
    assert.doesNotMatch(value.text, /couldn’t be checked/u);
  }
});

test('a failed check and a server fallback are actionable and warn', () => {
  const saved = { canonical: { current: false, status: { reason: 'executable-or-unexpected-markup' } } };
  for (const value of [status({}, ready, 'error'), status(saved, ready, 'ready'), status(current, ready, 'error')]) {
    assert.equal(value.warning, true);
    assert.match(value.text, /backup list.*Only sign in for the class you taught.*If it’s missing, tell Andrew\./u);
  }
});

test('configured overrides and independent added-class problems remain visible', () => {
  const disabled = status({ override: true, mode: 'disabled' }, ready, 'override');
  assert.equal(disabled.warning, true);
  assert.match(disabled.text, /Classes are unavailable/u);
  const added = status(current, { phase: 'failed' }, 'ready');
  assert.equal(added.warning, true);
  assert.match(added.text, /Added classes could not be checked/u);
});

test('kiosk asset URLs and the offline shell use the same new revision', () => {
  const revision = /OFFLINE_SHELL_REVISION = '([^']+)'/u.exec(kiosk)?.[1];
  assert.equal(revision, '2026-12-21-kiosk-warnings');
  for (const asset of ['installation-profile.generated.js', 'temporary-classes-core.js', 'added-classes-kiosk.js', 'manager-review-config.generated.js', 'sync-core.mjs', 'staff-clock-client.mjs']) {
    assert.ok(kiosk.includes(`${asset}?v=${revision}`), asset);
  }
  assert.ok(kiosk.includes('service-worker.js?v=${encodeURIComponent(OFFLINE_SHELL_REVISION)}'));
});
