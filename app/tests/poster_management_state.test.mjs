import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesPosterStatus, posterActions } from '../core/cloud/poster-management-state.js';

test('deleted posters are hidden from active work and only administrators can restore them', () => {
  const deleted = { deleted: true, archived: true, submittedAt: '2026-12-02' };
  assert.equal(matchesPosterStatus(deleted, '', true), false);
  assert.equal(matchesPosterStatus(deleted, 'archive', true), false);
  assert.equal(matchesPosterStatus(deleted, 'deleted', false), false);
  assert.equal(matchesPosterStatus(deleted, 'deleted', true), true);
  assert.deepEqual(posterActions(deleted, false), []);
  assert.deepEqual(posterActions(deleted, true), [['restore', 'שחזור']]);
});

test('the existing active and archived poster actions depend on the staff role', () => {
  assert.deepEqual(posterActions({}, false).map(([id]) => id), ['rotate', 'delete']);
  assert.deepEqual(posterActions({ archived: true }, true).map(([id]) => id), ['unarchive', 'delete']);
  assert.equal(matchesPosterStatus({ archived: true }, 'archive', false), true);
  assert.equal(matchesPosterStatus({ submittedAt: '2026-12-02' }, 'submitted', false), true);
});
