import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatRunElapsed, runningStatusLabel } from '../running-status.ts';
import { buildTranscript } from '../transcript.ts';

test('running duration follows DSH Desktop whole-second formatting', () => {
  assert.equal(formatRunElapsed(0), '0秒');
  assert.equal(formatRunElapsed(12_900), '12秒');
  assert.equal(formatRunElapsed(60_000), '1分0秒');
  assert.equal(formatRunElapsed(65_000), '1分5秒');
  assert.equal(formatRunElapsed(3_661_000), '1小时1分1秒');
});

test('running status copy matches PC DSH and starts at one second', () => {
  assert.equal(runningStatusLabel(0), '深度求索中，用时 1秒 ···');
  assert.equal(runningStatusLabel(12_300), '深度求索中，用时 12秒 ···');
});

test('accepted queued and steered prompts keep their delivery stage in the transcript', () => {
  const items = buildTranscript([], null, { pending: [
    { requestId: 'queued-1', text: 'later', status: 'queued' },
    { requestId: 'steered-1', text: 'now', status: 'steered' },
    { requestId: 'sending-1', text: 'sending', status: 'sending' },
    { requestId: 'failed-1', text: 'failed', status: 'failed' },
  ] });
  assert.deepEqual(items.map((item) => item.pendingStatus), ['queued', 'steered', 'sending', undefined]);
  assert.equal(items[3].failed, true);
});