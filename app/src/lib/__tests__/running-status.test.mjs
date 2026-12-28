import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeTurnOutlineSeq, activeTurnStartTime, formatRunElapsed, runningStatusLabel, turnStartTimeFromHistory } from '../running-status.ts';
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

test('activeTurnStartTime reads the Host turn/start clock and ignores finished turns', () => {
  assert.equal(activeTurnStartTime([]), null);
  assert.equal(activeTurnStartTime([{ type: 'turn/start', time: 1000 }, { type: 'turn/end', time: 2000 }]), null);
  assert.equal(activeTurnStartTime([{ type: 'turn/start', time: 1000 }, { type: 'turn/end', time: 2000 }, { type: 'turn/start', time: 1_700_000_000_000 }, { type: 'assistant/message', time: 1_700_000_002_000 }]), 1_700_000_000_000);
  assert.equal(activeTurnStartTime([{ type: 'turn/start' }]), null);
  assert.equal(activeTurnStartTime([{ type: 'turn/end' }, { type: 'assistant/message', time: 5 }]), null);
});

test('turn outline identifies only the unfinished active turn', () => {
  assert.equal(activeTurnOutlineSeq(undefined), null);
  assert.equal(activeTurnOutlineSeq({ values: {} }), null);
  assert.equal(activeTurnOutlineSeq({ values: { turnOutline: [{ turn: 1, seq: 10, response: 'finished' }] } }), null);
  assert.equal(activeTurnOutlineSeq({ values: { turnOutline: [{ seq: -1, response: '' }] } }), null);
  assert.equal(activeTurnOutlineSeq({ values: { turnOutline: [{ seq: 10, response: 'finished' }, { seq: 20, response: '' }] } }), 20);
});

test('turn start history lookup accepts only the requested turn boundary', () => {
  const page = [
    { type: 'event', event: { type: 'turn/end', seq: 29, time: 9_000 } },
    { type: 'event', event: { type: 'turn/start', seq: 30, time: 1_700_000_000_000 } },
  ];
  assert.equal(turnStartTimeFromHistory(page, 30), 1_700_000_000_000);
  assert.equal(turnStartTimeFromHistory(page, 29), null);
  assert.equal(turnStartTimeFromHistory(page, 31), null);
  assert.equal(turnStartTimeFromHistory([{ type: 'event', event: { type: 'turn/start', seq: 30 } }], 30), null);
  assert.equal(turnStartTimeFromHistory([{ type: 'event', event: { type: 'turn/start', seq: 30, time: 0 } }], 30), null);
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
