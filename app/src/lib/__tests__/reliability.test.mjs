import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStore } from 'zustand/vanilla';
import { sourceLoader } from './load-source.mjs';

const load = sourceLoader();
const { RemoteClient } = load('client');
const { SseConnection, DEFAULT_IDLE_TIMEOUT_MS } = load('sse');
const { screenPointForTap } = load('screen-input');
const { ApiError } = load('errors');
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
const event = (seq, type = 'assistant/message', data = {}) => ({ type, seq, data });
const records = (...seqs) => seqs.map((seq) => ({ type: 'event', event: event(seq) }));

function harness() {
  let token = 'saved-token';
  let meta = { baseUrl: 'http://localhost:18890', deviceId: 'phone', deviceName: '测试手机' };
  class FakeClient {
    static latest;
    static healthError;
    constructor(options) { FakeClient.latest = this; this.baseUrl = options?.baseUrl; this.handlers = new Map(); this.closed = []; this.opened = []; this.connectEventsCalls = 0; }
    on(kind, callback) { const list = this.handlers.get(kind) ?? new Set(); list.add(callback); this.handlers.set(kind, list); return () => list.delete(callback); }
    emit(kind, data) { for (const callback of this.handlers.get(kind) ?? []) callback(data); }
    async health() { if (FakeClient.healthError) throw FakeClient.healthError; return { protocol: 1 }; }
    async host() { return { name: 'fixture', hostId: 'host' }; }
    async listSessions() { return { items: [{ sessionId: 'a', cwd: 'D:/old', active: true }, { sessionId: 'b', cwd: 'D:/other' }] }; }
    async models() { return {}; }
    async getSession() { return { header: { cwd: 'D:/old' }, state: { active: false, running: false } }; }
    async openSession(id) { this.opened.push(id); }
    async closeSession(id) { this.closed.push(id); }
    async answerApproval() { return { resolved: true }; }
    async history() { return { records: [], hasMore: false }; }
    connectEvents() { this.connectEventsCalls += 1; }
    disconnect() { this.disconnected = true; }
  }
  const config = {
    loadToken: async () => token, clearToken: async () => { token = null; }, saveToken: async (value) => { token = value; },
    loadConnectionMeta: async () => meta, clearConnectionMeta: async () => { meta = null; }, saveConnectionMeta: async (value) => { meta = value; },
    defaultDeviceName: () => '测试手机', appVersion: () => 'test', platformName: () => 'android', getClientTimeZone: () => 'UTC',
  };
  const load = sourceLoader({
    './client': { RemoteClient: FakeClient }, './config': config,
    zustand: { create: () => (init) => createStore(init) },
  });
  const { useRemoteStore: store, getActiveToken } = load('store');
  const connectionRoutes = load('connection-routes');
  return { store, actions: store.getState().actions, FakeClient, token: () => token, meta: () => meta, setMeta: (value) => { meta = value; }, getActiveToken, connectionRoutes };
}

test('HTTP deadline covers a stalled response body for REST and pairing', async () => {
  let aborted = 0;
  const fetchImpl = async (_url, options) => {
    options.signal.addEventListener('abort', () => aborted++);
    return { ok: true, status: 200, text: () => new Promise(() => {}) };
  };
  const client = new RemoteClient({ baseUrl: 'http://localhost', fetchImpl, timeoutMs: 20 });
  await assert.rejects(client.health(), (error) => error.code === 'timeout');
  await assert.rejects(RemoteClient.pair('http://localhost', '123456', 'phone', { fetchImpl, timeoutMs: 20 }), (error) => error.code === 'timeout');
  assert.equal(aborted, 2);
});

test('HTTP auth rejection is announced before a stalled error body', async () => {
  const client = new RemoteClient({ baseUrl: 'http://localhost', timeoutMs: 20,
    fetchImpl: async () => ({ status: 401, ok: false, text: () => new Promise(() => {}) }) });
  let unauthorized = 0;
  client.on('unauthorized', () => unauthorized++);
  await assert.rejects(client.host(), (error) => error.code === 'unauthorized' && error.status === 401);
  assert.equal(unauthorized, 1);
});

test('SSE jitter never exceeds the configured maximum', () => {
  const delays = [];
  const connection = new SseConnection({ url: 'http://localhost', onMessage() {}, randomFn: () => 1,
    setTimeoutFn: (_callback, delay) => { delays.push(delay); return 1; }, clearTimeoutFn() {} });
  for (let i = 0; i < 15; i++) connection.scheduleReconnect();
  assert.equal(Math.max(...delays), 30000);
  assert.equal(delays[0], 1200);
  connection.close();
});

test('SSE silent-stream watchdog waits a full minute before dropping the connection', () => {
  assert.equal(DEFAULT_IDLE_TIMEOUT_MS, 60_000);
  const timers = [];
  class SilentXhr { open() {} setRequestHeader() {} send() {} abort() {} }
  const connection = new SseConnection({ url: 'http://localhost', onMessage() {}, createXhr: () => new SilentXhr(),
    setTimeoutFn: (_callback, ms) => { timers.push(ms); return timers.length; }, clearTimeoutFn() {} });
  connection.open();
  assert.deepEqual(timers, [60_000]);
  connection.close();
});

test('client forwards subscription closure with its session identity', () => {
  const client = new RemoteClient({ baseUrl: 'http://localhost' });
  let closed;
  client.on('subscriptionClosed', (payload) => { closed = payload; });
  client.dispatchSseMessage({ event: 'subscription.closed', data: JSON.stringify({ sessionId: 'a', subscriptionId: 'sub-a', reason: 'stream-error' }) });
  assert.equal(closed.sessionId, 'a');
  assert.equal(closed.reason, 'stream-error');
});

test('restore clears an invalid token and requests pairing', async () => {
  const h = harness();
  h.FakeClient.healthError = new ApiError(401, 'unauthorized');
  assert.equal(await h.actions.restore(), false);
  assert.equal(h.token(), null);
  assert.equal(h.getActiveToken(), null);
  assert.equal(h.store.getState().connection.needsPairing, true);
});

test('failed restore preserves pairing and a retry can recover with current Host metadata', async () => {
  const h = harness();
  h.FakeClient.healthError = new ApiError(0, 'timeout');
  assert.equal(await h.actions.restore(), false);
  assert.equal(h.store.getState().connection.status, 'error');
  assert.equal(h.token(), 'saved-token');
  h.FakeClient.healthError = undefined;
  h.FakeClient.prototype.host = async () => ({ name: '电脑', pluginVersion: '0.1.18' });
  assert.equal(await h.actions.restore(), true);
  assert.equal(h.store.getState().connection.status, 'connected');
  assert.equal(h.store.getState().host.pluginVersion, '0.1.18');
  assert.equal(h.store.getState().connection.error, undefined);
});

test('launch and foreground restore share one in-flight connection', async () => {
  const h = harness();
  const health = deferred();
  let requests = 0;
  h.FakeClient.prototype.health = () => { requests++; return health.promise; };
  const first = h.actions.restore();
  const second = h.actions.restore();
  assert.equal(first, second);
  await Promise.resolve();
  await Promise.resolve();
  health.resolve({ protocol: 1 });
  assert.equal(await first, true);
  assert.equal(requests, 1);
});

test('foregrounding a live connection refreshes Host capabilities without health checks or reloading the session', async () => {
  const h = harness(); assert.equal(await h.actions.restore(), true); await h.actions.openSession('a');
  const client = h.FakeClient.latest;
  client.emit('snapshot', { sessionId: 'a', records: records(100), cursor: 100, hasMore: false });
  client.emit('open');
  const openedBefore = client.opened.length; const connectsBefore = client.connectEventsCalls;
  let healthCalls = 0; let hostCalls = 0;
  client.health = async () => { healthCalls += 1; return { protocol: 1 }; };
  client.host = async () => { hostCalls += 1; return { name: 'fixture', hostId: 'host', pluginVersion: '0.1.24', capabilities: { screenPointer: true } }; };
  await h.actions.resume();
  await Promise.resolve(); await Promise.resolve();
  assert.equal(healthCalls, 0);
  assert.equal(hostCalls, 1);
  assert.equal(h.store.getState().host.pluginVersion, '0.1.24');
  assert.equal(h.store.getState().host.capabilities.screenPointer, true);
  assert.equal(client.opened.length, openedBefore);
  assert.equal(client.connectEventsCalls, connectsBefore);
  assert.deepEqual(h.store.getState().current.events.map((item) => item.seq), [100]);
});

test('foregrounding after the stream dropped reconnects events without clearing the session', async () => {
  const h = harness(); assert.equal(await h.actions.restore(), true); await h.actions.openSession('a');
  const client = h.FakeClient.latest;
  client.emit('snapshot', { sessionId: 'a', records: records(100), cursor: 100, hasMore: false });
  client.emit('open');
  const connectsBefore = client.connectEventsCalls;
  client.emit('close', { willReconnect: true });
  await h.actions.resume();
  assert.equal(client.connectEventsCalls, connectsBefore + 1);
  assert.equal(h.store.getState().connection.status, 'connecting');
  assert.equal(h.store.getState().current.sessionId, 'a');
  assert.deepEqual(h.store.getState().current.events.map((item) => item.seq), [100]);
});

test('external abort cancels a pending request even when fetch ignores its signal', async () => {
  let aborted = 0;
  const fetchImpl = async (_url, options) => {
    options.signal.addEventListener('abort', () => aborted++);
    return new Promise(() => {});
  };
  const client = new RemoteClient({ baseUrl: 'http://localhost', fetchImpl, timeoutMs: 60000 });
  const controller = new AbortController();
  const pending = client.health(controller.signal);
  controller.abort();
  await assert.rejects(pending, (error) => error.code === 'aborted');
  assert.equal(aborted, 1);
  const already = new AbortController();
  already.abort();
  await assert.rejects(client.host(already.signal), (error) => error.code === 'aborted');
});

test('cancelling a pending restore returns to idle, keeps pairing, and ignores the late response', async () => {
  const h = harness();
  const health = deferred();
  let requests = 0;
  h.FakeClient.prototype.health = () => { requests++; return health.promise; };
  const pending = h.actions.restore();
  for (let i = 0; i < 6; i++) await Promise.resolve();
  assert.equal(h.store.getState().connection.status, 'connecting');
  h.actions.cancelRestore();
  assert.equal(h.store.getState().connection.status, 'idle');
  assert.equal(h.store.getState().connection.error, undefined);
  assert.equal(h.token(), 'saved-token');
  assert.equal(h.meta().baseUrl, 'http://localhost:18890');
  assert.equal(h.getActiveToken(), null);
  // Foregrounding after a cancel must not silently restart the same restore.
  await h.actions.resume();
  assert.equal(requests, 1);
  health.resolve({ protocol: 1 });
  assert.equal(await pending, false);
  assert.equal(h.store.getState().connection.status, 'idle');
  // An explicit retry starts a fresh attempt rather than reusing the cancelled run.
  const retried = h.actions.restore();
  assert.notEqual(retried, pending);
  assert.equal(await retried, true);
  assert.equal(h.store.getState().connection.status, 'connected');
  assert.ok(requests >= 2);
});

test('restore prefers the saved LAN address and keeps Tailscale as its fallback', async () => {
  const h = harness();
  const lan = 'http://192.168.1.23:8790';
  const tailscale = 'http://100.80.1.2:8790';
  h.setMeta({ baseUrl: lan, altBaseUrl: tailscale, deviceId: 'phone', deviceName: '测试手机' });
  const attempts = [];
  h.FakeClient.prototype.health = async function () { attempts.push(this.baseUrl); return { protocol: 1 }; };
  assert.equal(await h.actions.restore(), true);
  assert.deepEqual(attempts, [lan]);
  assert.equal(h.store.getState().connection.baseUrl, lan);
  assert.equal(h.meta().baseUrl, lan);
  assert.equal(h.meta().altBaseUrl, tailscale);
  assert.equal(h.meta().deviceId, 'phone');
  assert.equal(h.meta().deviceName, '测试手机');
});

test('restore falls back from unreachable LAN to Tailscale and saves the working route', async () => {
  const h = harness();
  const lan = 'http://192.168.1.23:8790';
  const tailscale = 'http://100.80.1.2:8790';
  h.setMeta({ baseUrl: lan, altBaseUrl: tailscale, deviceId: 'phone', deviceName: '测试手机' });
  const attempts = [];
  h.FakeClient.prototype.health = async function () {
    attempts.push(this.baseUrl);
    if (this.baseUrl === lan) throw new ApiError(0, 'network', '网络请求失败');
    return { protocol: 1 };
  };
  assert.equal(await h.actions.restore(), true);
  assert.deepEqual(attempts, [lan, tailscale]);
  assert.equal(h.store.getState().connection.status, 'connected');
  assert.equal(h.store.getState().connection.baseUrl, tailscale);
  assert.equal(h.meta().baseUrl, tailscale);
  assert.equal(h.meta().altBaseUrl, lan);
  assert.equal(h.meta().deviceId, 'phone');
  assert.equal(h.meta().deviceName, '测试手机');
  assert.equal(h.token(), 'saved-token');
  assert.equal(h.getActiveToken(), 'saved-token');
});

test('restore stops on an invalid token without probing the fallback address', async () => {
  const h = harness();
  const lan = 'http://192.168.1.23:8790';
  h.setMeta({ baseUrl: lan, altBaseUrl: 'http://100.80.1.2:8790', deviceId: 'phone', deviceName: '测试手机' });
  const attempts = [];
  h.FakeClient.prototype.health = async function () { attempts.push(this.baseUrl); throw new ApiError(401, 'unauthorized'); };
  assert.equal(await h.actions.restore(), false);
  assert.deepEqual(attempts, [lan]);
  assert.equal(h.token(), null);
  assert.equal(h.store.getState().connection.needsPairing, true);
});

test('Host refresh updates both version displays and ignores responses after disconnect', async () => {
  const h = harness();
  await h.actions.restore();
  const client = h.FakeClient.latest;
  client.host = async () => ({ name: '电脑', pluginVersion: '0.1.19' });
  await h.actions.refreshHost();
  assert.equal(h.store.getState().host.pluginVersion, '0.1.19');
  assert.equal(h.store.getState().connection.host.pluginVersion, '0.1.19');
  const response = deferred();
  client.host = () => response.promise;
  client.devices = () => response.promise;
  const hostRefresh = h.actions.refreshHost();
  const deviceRefresh = h.actions.refreshDevices();
  await h.actions.disconnect();
  response.resolve({ pluginVersion: 'old', items: [{ deviceId: 'old' }] });
  await Promise.all([hostRefresh, deviceRefresh]);
  assert.equal(h.store.getState().host, undefined);
  assert.deepEqual(h.store.getState().devices, []);
});

test('removing a device reports failure to its caller without hiding the device', async () => {
  const h = harness();
  await h.actions.restore();
  const device = { deviceId: 'other', name: '手机' };
  h.store.setState({ devices: [device] });
  h.FakeClient.latest.deleteDevice = async () => { throw new ApiError(0, 'network'); };
  await assert.rejects(h.actions.removeDevice('other'), (error) => error.code === 'network');
  assert.deepEqual(h.store.getState().devices, [device]);
});

test('pairing does not retry an invalid code against a second address', async () => {
  const h = harness();
  let requests = 0;
  h.FakeClient.pair = async () => { requests++; throw new ApiError(403, 'invalid-code'); };
  await assert.rejects(h.actions.connect({ baseUrl: 'http://100.64.0.1:8790', altBaseUrl: 'http://192.168.1.1:8790', code: '123456' }));
  assert.equal(requests, 1);
});

test('pairing still falls back to the LAN address after a transport failure', async () => {
  const h = harness();
  const addresses = [];
  h.FakeClient.pair = async (baseUrl) => {
    addresses.push(baseUrl);
    if (addresses.length === 1) throw new ApiError(0, 'timeout');
    return { token: 'paired-token', protocol: 1 };
  };
  await h.actions.connect({ baseUrl: 'http://100.64.0.1:8790', altBaseUrl: 'http://192.168.1.1:8790', code: '123456' });
  assert.equal(addresses.length, 2);
  assert.equal(h.store.getState().connection.baseUrl, 'http://192.168.1.1:8790');
  assert.equal(h.token(), 'paired-token');
});

test('refresh stores the complete project catalog with all session pages and clears it on disconnect or legacy host', async () => {
  const h = harness();
  await h.actions.restore();
  const client = h.FakeClient.latest;
  const workspaces = Array.from({ length: 17 }, (_, i) => ({ id: 'w' + i, path: 'D:/project-' + i }));
  const cursors = [];
  client.listSessions = async ({ cursor }) => {
    cursors.push(cursor);
    return cursor ? { items: [{ sessionId: 'last', workspaceId: 'w16' }], nextCursor: null }
      : { items: [{ sessionId: 'first', workspaceId: 'w0' }], nextCursor: '100', workspaces };
  };
  await h.actions.refreshSessions();
  assert.deepEqual(cursors, [undefined, '100']);
  assert.deepEqual(h.store.getState().workspaces, workspaces);
  assert.deepEqual(h.store.getState().sessions.map((row) => row.sessionId), ['first', 'last']);
  client.listSessions = async () => ({ items: [] });
  await h.actions.refreshSessions();
  assert.equal(h.store.getState().workspaces, undefined);
  client.listSessions = async () => ({ items: [], workspaces });
  await h.actions.refreshSessions();
  await h.actions.disconnect();
  assert.equal(h.store.getState().workspaces, undefined);
  assert.deepEqual(h.store.getState().sessions, []);
});

test('opening gets current active state; cwd/title events update both chat and project rows', async () => {
  const h = harness(); await h.actions.restore(); await h.actions.openSession('a');
  const client = h.FakeClient.latest;
  assert.equal(h.store.getState().current.active, false);
  client.emit('event', { sessionId: 'a', event: event(2, 'working-directory/change', { cwd: 'D:/new-project' }) });
  client.emit('event', { sessionId: 'a', event: event(3, 'session/title', { title: '新标题' }) });
  assert.equal(h.store.getState().current.cwd, 'D:/new-project');
  assert.equal(h.store.getState().sessions[0].cwd, 'D:/new-project');
  assert.equal(h.store.getState().sessions[0].title, '新标题');
});

test('history starts before the oldest snapshot record and progresses without gaps', async () => {
  const h = harness(); await h.actions.restore(); await h.actions.openSession('a');
  const client = h.FakeClient.latest;
  client.emit('snapshot', { sessionId: 'a', records: records(100, 101, 102), cursor: 102, hasMore: true });
  client.history = async (_id, options) => {
    assert.equal(options.beforeSeq, 99);
    return { records: records(97, 98, 99), cursor: 99, hasMore: true };
  };
  await h.actions.loadOlderHistory();
  assert.equal(h.store.getState().current.cursor, 97);
  assert.deepEqual(h.store.getState().current.events.map((event) => event.seq), [97, 98, 99, 100, 101, 102]);
});

test('late history response cannot enter another session or a reopened instance', async () => {
  const h = harness(); await h.actions.restore(); await h.actions.openSession('a');
  const client = h.FakeClient.latest;
  client.emit('snapshot', { sessionId: 'a', records: records(100), hasMore: true });
  const wait = deferred(); client.history = () => wait.promise;
  const older = h.actions.loadOlderHistory();
  await h.actions.openSession('b'); await h.actions.openSession('a');
  wait.resolve({ records: records(1), hasMore: false }); await older;
  assert.deepEqual(h.store.getState().current.events.map((event) => event.seq), [100]);
});

test('late detail response cannot reopen a session after navigating away', async () => {
  const h = harness(); await h.actions.restore();
  const client = h.FakeClient.latest; const wait = deferred(); client.getSession = () => wait.promise;
  const opening = h.actions.openSession('a'); await h.actions.closeSession();
  wait.resolve({}); await opening;
  assert.deepEqual(client.opened, []);
});

test('re-entering a recently viewed session shows cached events immediately while resyncing', async () => {
  const h = harness(); await h.actions.restore(); await h.actions.openSession('a');
  const client = h.FakeClient.latest;
  client.emit('snapshot', { sessionId: 'a', records: records(100, 101), cursor: 101, hasMore: false });
  await h.actions.closeSession();
  assert.equal(h.store.getState().current.sessionId, undefined);
  const gate = deferred(); let detailCalls = 0;
  client.getSession = () => { detailCalls += 1; return gate.promise; };
  const opening = h.actions.openSession('a');
  const immediate = h.store.getState().current;
  assert.equal(immediate.sessionId, 'a');
  assert.equal(immediate.loading, false);
  assert.deepEqual(immediate.events.map((item) => item.seq), [100, 101]);
  assert.equal(immediate.error, undefined);
  gate.resolve({ state: { active: true, running: false, queue: [] } });
  await opening;
  assert.equal(detailCalls, 1);
  assert.equal(client.opened.filter((id) => id === 'a').length, 2);
  assert.equal(h.store.getState().current.loading, false);
});

test('unexpected subscription closure stops busy state without deleting content', async () => {
  const h = harness(); await h.actions.restore(); await h.actions.openSession('a');
  const client = h.FakeClient.latest;
  client.emit('assistant', { sessionId: 'a', frame: { type: 'chunk', chunk: { type: 'text-delta', text: '保留回复' } } });
  client.emit('subscriptionClosed', { sessionId: 'a', subscriptionId: 's', reason: 'stream-error' });
  const state = h.store.getState().current;
  assert.equal(state.streaming.text, '保留回复'); assert.equal(state.streaming.active, false);
  assert.equal(state.loading, false); assert.equal(state.running, false);
  assert.ok(state.error);
});

test('resolved approvals leave both global and current queues without requiring SSE echo', async () => {
  const h = harness(); await h.actions.restore(); await h.actions.openSession('a');
  h.FakeClient.latest.emit('approval', { id: 'ask', sessionId: 'a' });
  await h.actions.answerApproval('ask', 'allow');
  assert.equal(h.store.getState().approvals.length, 0);
  await h.actions.closeSession(); await h.actions.openSession('a');
  assert.equal(h.store.getState().current.pendingApprovals.length, 0);
});

test('a final state frame flushes buffered assistant deltas before stopping the stream', async () => {
  const h = harness(); await h.actions.restore(); await h.actions.openSession('a');
  h.FakeClient.latest.emit('assistant', { sessionId: 'a', frame: { type: 'chunk', chunk: { type: 'text-delta', text: '完整尾句' } } });
  h.FakeClient.latest.emit('state', { sessionId: 'a', state: { running: false } });
  const current = h.store.getState().current;
  assert.equal(current.streaming.text, '完整尾句');
  assert.equal(current.streaming.active, false);
  assert.equal(current.active, false);
});


test('task projections survive a truncated snapshot and receive real team/todo updates', async () => {
  const h = harness(); await h.actions.restore(); await h.actions.openSession('a');
  const c = h.FakeClient.latest;
  c.emit('snapshot', { sessionId: 'a', records: records(100), projections: { values: {
    todos: [{ content: '执行验证', status: 'in_progress' }],
    agentTeam: { tasks: [{ id: 'task-1', subject: '适配手机端', status: 'pending', revision: 2 }] },
  } } });
  assert.equal(h.store.getState().current.todos[0].content, '执行验证');
  assert.equal(h.store.getState().current.teamTasks.length, 1);
  c.emit('event', { sessionId: 'a', event: event(101, 'team/task', { task: { id: 'task-1', subject: '适配手机端', status: 'completed', revision: 3 } }) });
  c.emit('event', { sessionId: 'a', event: event(102, 'team/task', { task: { id: 'task-1', subject: '过期消息', status: 'pending', revision: 1 } }) });
  assert.equal(h.store.getState().current.teamTasks[0].status, 'completed');
  c.emit('event', { sessionId: 'a', event: event(103, 'todo/write', { todos: [] }) });
  assert.deepEqual(h.store.getState().current.todos, { todos: [] });
  c.emit('event', { sessionId: 'a', event: event(104, 'turn/start') });
  assert.equal(h.store.getState().current.todos, undefined);
  assert.equal(h.store.getState().current.teamTasks.length, 1);
  await h.actions.disconnect();
});
test('busy prompts preserve queue and steer modes and mark their delivery state', async () => {
  const h = harness(); await h.actions.restore(); await h.actions.openSession('a');
  const calls = [];
  h.FakeClient.latest.prompt = async (sessionId, payload) => { calls.push({ sessionId, payload }); return { accepted: true }; };
  await h.actions.sendPrompt('later', { mode: 'queue' });
  await h.actions.sendPrompt('now', { mode: 'steer' });
  await h.actions.sendPrompt('default');
  assert.deepEqual(calls.map((call) => call.payload.mode), ['queue', 'steer', 'queue']);
  const pending = h.store.getState().current.pendingUser;
  assert.deepEqual(pending.map((item) => item.status), ['queued', 'steered', 'queued']);
  assert.equal(calls[1].payload.content[0].text, 'now');
  await h.actions.disconnect();
});

test('session state queue replaces rows and removes the matching optimistic pending bubble', async () => {
  const h = harness(); await h.actions.restore();
  h.FakeClient.latest.getSession = async () => ({ header: { cwd: 'D:/old' }, state: { active: true, running: true, queue: [{ id: 'q0', placement: 'queued', text: 'from detail' }] } });
  await h.actions.openSession('a');
  assert.deepEqual(h.store.getState().current.queue.map((item) => item.id), ['q0']);
  h.store.setState((state) => ({ current: { ...state.current, pendingUser: [
    { requestId: 'r1', text: 'later', time: 1, status: 'sending' },
    { requestId: 'keep', text: 'keep', time: 2, status: 'sending' },
  ] } }));
  h.FakeClient.latest.emit('state', { sessionId: 'a', state: { active: true, running: true, pendingInput: [], queue: [
    { id: 'q1', placement: 'queued', requestId: 'r1', text: 'later' },
    { id: 'q2', placement: 'queued', text: 'second' },
    { id: 'ctx', placement: 'context', text: 'hidden' },
  ] } });
  const current = h.store.getState().current;
  assert.deepEqual(current.queue.map((item) => item.id), ['q1', 'q2']);
  assert.deepEqual(current.pendingUser.map((item) => item.requestId), ['keep']);
  assert.equal(current.running, true);
});

test('updateQueuedPrompt edits, guides and removes rows through the Host queue endpoint', async () => {
  const h = harness(); await h.actions.restore(); await h.actions.openSession('a');
  const calls = [];
  h.FakeClient.latest.updateQueue = async (...args) => { calls.push(args); return { accepted: true }; };
  h.FakeClient.latest.emit('state', { sessionId: 'a', state: { active: true, running: true, pendingInput: [], queue: [
    { id: 'q1', placement: 'queued', text: 'old' },
    { id: 'q2', placement: 'queued', text: 'second' },
  ] } });
  assert.equal(await h.actions.updateQueuedPrompt('q1', { kind: 'edit', text: 'new text' }), true);
  assert.deepEqual(calls[0], ['a', 'q1', { action: 'edit', text: 'new text' }]);
  assert.equal(h.store.getState().current.queue.find((item) => item.id === 'q1').text, 'new text');
  assert.equal(await h.actions.updateQueuedPrompt('q2', { kind: 'steer' }), true);
  assert.deepEqual(calls[1], ['a', 'q2', { action: 'steer' }]);
  assert.equal(h.store.getState().current.queue.find((item) => item.id === 'q2').placement, 'steering');
  assert.equal(await h.actions.updateQueuedPrompt('q1', { kind: 'remove' }), true);
  assert.deepEqual(calls[2], ['a', 'q1', { action: 'remove' }]);
  assert.deepEqual(h.store.getState().current.queue.map((item) => item.id), ['q2']);
  h.FakeClient.latest.updateQueue = async () => { throw new ApiError(404, 'not-found', 'queued item is no longer pending'); };
  assert.equal(await h.actions.updateQueuedPrompt('q2', { kind: 'remove' }), false);
  assert.deepEqual(h.store.getState().current.queue.map((item) => item.id), ['q2']);
  assert.match(h.store.getState().current.error, /排队消息|不存在/);
  await h.actions.disconnect();
});

test('requestWireGuardPeer validates and normalizes the Host peer payload', async () => {
  const h = harness(); await h.actions.restore();
  const key = 'A'.repeat(43) + '=';
  const reply = { endpoint: '203.0.113.5:51820', serverPublicKey: key, address: '10.67.0.19', prefixLength: 32, allowedIps: ['10.67.0.16/28'], subnet: '10.67.0.16/28', hostAddress: '10.67.0.18', mtu: 1420 };
  const calls = [];
  h.FakeClient.latest.registerVpnPeer = async (...args) => { calls.push(args); return reply; };
  const peer = await h.actions.requestWireGuardPeer(key, 'Pixel');
  assert.deepEqual(calls[0], [key, 'Pixel']);
  assert.deepEqual(peer, reply);
  h.FakeClient.latest.registerVpnPeer = async () => ({ ...reply, serverPublicKey: 'bad' });
  await assert.rejects(() => h.actions.requestWireGuardPeer(key), /WireGuard 配置无效/);
});

test('switchBaseUrl moves the same token to the tunnel URL and records the direct fallback', async () => {
  const h = harness(); await h.actions.restore();
  const previous = h.FakeClient.latest;
  const host = { hostId: 'host-vpn', name: 'Home PC', protocol: 1, capabilities: { wireguard: true }, devices: [] };
  h.FakeClient.prototype.health = async function () { return { protocol: 1 }; };
  h.FakeClient.prototype.host = async function () { return host; };
  assert.equal(await h.actions.switchBaseUrl('http://10.67.0.18:8790', 'http://192.168.1.7:8790'), true);
  const current = h.store.getState().current;
  const state = h.store.getState();
  assert.equal(state.connection.baseUrl, 'http://10.67.0.18:8790');
  assert.equal(state.connection.status, 'connected');
  assert.equal(state.host.hostId, 'host-vpn');
  assert.equal(previous.disconnected, true);
  assert.notEqual(h.FakeClient.latest, previous);
  assert.equal(current.sessionId, undefined);
});
test('restore prefers the active VPN URL for the same Host and keeps LAN as fallback', async () => {
  const h = harness();
  const vpnUrl = 'http://10.67.0.18:8790';
  const lanUrl = 'http://192.168.1.7:8790';
  h.setMeta({ baseUrl: lanUrl, altBaseUrl: 'http://legacy.example:8790', deviceId: 'phone', deviceName: '测试手机', hostId: 'host-vpn' });
  h.connectionRoutes.setActiveVpnRoute({ hostId: 'host-vpn', vpnBaseUrl: vpnUrl, directBaseUrl: lanUrl });
  const tried = [];
  h.FakeClient.prototype.health = async function () {
    tried.push(this.baseUrl);
    if (this.baseUrl !== vpnUrl) throw new ApiError(0, 'network', 'unreachable');
    return { protocol: 1 };
  };
  h.FakeClient.prototype.host = async function () { return { hostId: 'host-vpn', name: 'Home PC', protocol: 1, capabilities: { wireguard: true }, devices: [] }; };
  try {
    assert.equal(await h.actions.restore(), true);
    assert.deepEqual(tried, [vpnUrl]);
    assert.equal(h.store.getState().connection.baseUrl, vpnUrl);
    assert.equal(h.meta().baseUrl, vpnUrl);
    assert.equal(h.meta().altBaseUrl, lanUrl);
  } finally { h.connectionRoutes.setActiveVpnRoute(null); }
});

test('reconcileVpnRoute moves an existing LAN connection onto the active tunnel URL', async () => {
  const h = harness(); assert.equal(await h.actions.restore(), true);
  const before = h.FakeClient.latest;
  h.connectionRoutes.setActiveVpnRoute({ hostId: 'host', vpnBaseUrl: 'http://10.67.0.18:8790', directBaseUrl: 'http://localhost:18890' });
  try {
    assert.equal(await h.actions.reconcileVpnRoute(), true);
    assert.equal(h.store.getState().connection.baseUrl, 'http://10.67.0.18:8790');
    assert.notEqual(h.FakeClient.latest, before);
    assert.equal(await h.actions.reconcileVpnRoute(), false);
  } finally { h.connectionRoutes.setActiveVpnRoute(null); }
});

test('reconcileVpnRoute restores the pairing when launch failed before the tunnel was ready', async () => {
  const h = harness();
  const vpnUrl = 'http://10.67.0.18:8790';
  h.setMeta({ baseUrl: 'http://192.168.1.7:8790', deviceId: 'phone', deviceName: '测试手机', hostId: 'host-vpn' });
  h.connectionRoutes.setActiveVpnRoute({ hostId: 'host-vpn', vpnBaseUrl: vpnUrl, directBaseUrl: 'http://192.168.1.7:8790' });
  h.FakeClient.prototype.health = async function () {
    if (this.baseUrl !== vpnUrl) throw new ApiError(0, 'network', 'unreachable');
    return { protocol: 1 };
  };
  try {
    assert.equal(await h.actions.reconcileVpnRoute(), true);
    assert.equal(h.store.getState().connection.baseUrl, vpnUrl);
  } finally { h.connectionRoutes.setActiveVpnRoute(null); }
});


test('loadScreens returns the Host monitor list for the remote display page', async () => {
  const h = harness(); await h.actions.restore();
  const screens = [{ id: 'screen-0', name: 'DISPLAY1', primary: true, x: 0, y: 0, width: 1920, height: 1080 }, { id: 'screen-1', name: 'DISPLAY2', primary: false, x: 1920, y: 0, width: 2560, height: 1440 }];
  let calls = 0;
  h.FakeClient.latest.listScreens = async () => { calls += 1; return { screens }; };
  assert.deepEqual(await h.actions.loadScreens(), screens);
  assert.equal(calls, 1);
  h.FakeClient.latest.listScreens = async () => ({});
  assert.deepEqual(await h.actions.loadScreens(), []);
});

test('clickScreen forwards screen-local pointer coordinates to the Host', async () => {
  const h = harness(); await h.actions.restore();
  const calls = [];
  h.FakeClient.latest.clickScreen = async (...args) => { calls.push(args); return { clicked: true }; };
  assert.equal(await h.actions.clickScreen('screen-1', 12, 34), true);
  assert.deepEqual(calls[0], ['screen-1', 12, 34, 'left']);
  assert.equal(await h.actions.clickScreen('screen-0', 500, 700, 'right'), true);
  assert.deepEqual(calls[1], ['screen-0', 500, 700, 'right']);
  h.FakeClient.latest.clickScreen = async () => ({ clicked: false });
  assert.equal(await h.actions.clickScreen('screen-0', 0, 0), false);
});

test('typeScreenText and pressScreenKey forward remote keyboard input to the Host', async () => {
  const h = harness(); await h.actions.restore();
  const typed = []; const keys = [];
  h.FakeClient.latest.typeScreenText = async (...args) => { typed.push(args); return { typed: true }; };
  h.FakeClient.latest.pressScreenKey = async (...args) => { keys.push(args); return { pressed: true }; };
  assert.equal(await h.actions.typeScreenText('screen-0', '你好 DSH'), true);
  assert.deepEqual(typed[0], ['screen-0', '你好 DSH']);
  assert.equal(await h.actions.pressScreenKey('screen-0', 'enter'), true);
  assert.deepEqual(keys[0], ['screen-0', 'enter', []]);
  h.FakeClient.latest.pressScreenKey = async () => ({ pressed: false });
  assert.equal(await h.actions.pressScreenKey('screen-0', 'tab'), false);
});

test('modifier shortcuts and touchpad actions forward to the Host', async () => {
  const h = harness(); await h.actions.restore();
  const keys = []; const moved = []; const clicked = []; const wheels = [];
  h.FakeClient.latest.pressScreenKey = async (...args) => { keys.push(args); return { pressed: true }; };
  h.FakeClient.latest.moveScreenPointer = async (...args) => { moved.push(args); return { moved: true }; };
  h.FakeClient.latest.clickScreenAtCursor = async (...args) => { clicked.push(args); return { clicked: true }; };
  h.FakeClient.latest.wheelScreenAtCursor = async (...args) => { wheels.push(args); return { scrolled: true }; };
  assert.equal(await h.actions.pressScreenKey('screen-0', 'c', ['ctrl', 'shift']), true);
  assert.deepEqual(keys[0], ['screen-0', 'c', ['ctrl', 'shift']]);
  assert.equal(await h.actions.pressScreenKey('screen-0', 'volume-mute'), true);
  assert.deepEqual(keys[1], ['screen-0', 'volume-mute', []]);
  assert.equal(await h.actions.moveScreenPointer('screen-0', 24, -13), true);
  assert.deepEqual(moved[0], ['screen-0', 24, -13]);
  assert.equal(await h.actions.clickScreenAtCursor('screen-0', 'right'), true);
  assert.deepEqual(clicked[0], ['screen-0', 'right']);
  assert.equal(await h.actions.wheelScreenAtCursor('screen-0', -240), true);
  assert.deepEqual(wheels[0], ['screen-0', -240, 0]);
  h.FakeClient.latest.moveScreenPointer = async () => ({ moved: false });
  h.FakeClient.latest.clickScreenAtCursor = async () => ({ clicked: false });
  h.FakeClient.latest.wheelScreenAtCursor = async () => ({ scrolled: false });
  assert.equal(await h.actions.moveScreenPointer('screen-0', 1, 1), false);
  assert.equal(await h.actions.clickScreenAtCursor('screen-0'), false);
  assert.equal(await h.actions.wheelScreenAtCursor('screen-0', 120), false);
  h.FakeClient.latest.screenCursor = async () => ({ x: 640, y: 420 });
  assert.deepEqual(await h.actions.readScreenCursor('screen-0'), { x: 640, y: 420 });
  h.FakeClient.latest.screenCursor = async () => ({ x: 'bad', y: 420 });
  assert.equal(await h.actions.readScreenCursor('screen-0'), null);
});

test('dragScreen and scrollScreen forward pointer gestures to the Host', async () => {
  const h = harness(); await h.actions.restore();
  const dragged = []; const scrolled = [];
  h.FakeClient.latest.dragScreen = async (...args) => { dragged.push(args); return { dragged: true }; };
  h.FakeClient.latest.scrollScreen = async (...args) => { scrolled.push(args); return { scrolled: true }; };
  assert.equal(await h.actions.dragScreen('screen-0', 100, 200, 300, 400), true);
  assert.deepEqual(dragged[0], ['screen-0', 100, 200, 300, 400, 'left']);
  assert.equal(await h.actions.scrollScreen('screen-1', 960, 540, -360), true);
  assert.deepEqual(scrolled[0], ['screen-1', 960, 540, -360, 0]);
  h.FakeClient.latest.dragScreen = async () => ({ dragged: false });
  h.FakeClient.latest.scrollScreen = async () => ({ scrolled: false });
  assert.equal(await h.actions.dragScreen('screen-0', 0, 0, 1, 1), false);
  assert.equal(await h.actions.scrollScreen('screen-0', 0, 0, 120), false);
});

test('screen taps map linearly to physical monitor pixels and clamp at edges', () => {
  assert.deepEqual(screenPointForTap(50, 25, 100, 50, 1920, 1080), { x: 960, y: 540 });
  assert.deepEqual(screenPointForTap(0, 0, 100, 50, 1920, 1080), { x: 0, y: 0 });
  assert.deepEqual(screenPointForTap(100, 50, 100, 50, 1920, 1080), { x: 1919, y: 1079 });
  assert.deepEqual(screenPointForTap(99.9, 49.9, 100, 50, 1920, 1080), { x: 1918, y: 1077 });
  assert.equal(screenPointForTap(10, 10, 0, 50, 1920, 1080), null);
  assert.equal(screenPointForTap(Number.NaN, 10, 100, 50, 1920, 1080), null);
});

test('reminder settings persist toggles and reject malformed stored values', async () => {
  let stored = JSON.stringify({ done: false, approval: true, question: null });
  const storage = {
    async getItem() { return stored; },
    async setItem(_key, value) { stored = value; },
  };
  const reminderLoad = sourceLoader({
    '@react-native-async-storage/async-storage': { __esModule: true, default: storage },
    zustand: { create: () => (init) => createStore(init) },
  });
  const reminders = reminderLoad('reminders');
  await reminders.loadReminders();
  assert.deepEqual(reminders.useReminders.getState(), { done: false, approval: true, question: false });
  reminders.setReminder('question', true);
  await Promise.resolve();
  assert.equal(JSON.parse(stored).question, true);
  assert.deepEqual(reminders.parseReminderSettings('not-json'), reminders.DEFAULT_REMINDERS);
  assert.deepEqual(reminders.parseReminderSettings(JSON.stringify({ done: false })), { done: false, approval: false, question: false });
});


test('SSE hello records Host clock offset for a synchronized run timer', async () => {
  const h = harness(); assert.equal(await h.actions.restore(), true);
  const now = Date.now();
  h.FakeClient.latest.emit('hello', { protocol: 1, serverTime: now + 60_000 });
  const offset = h.store.getState().hostClockOffsetMs;
  assert.ok(offset > 59_000 && offset <= 60_000);
});

test('a long running turn resolves its Host start from the outline when the snapshot drops turn/start', async () => {
  const h = harness(); assert.equal(await h.actions.restore(), true); await h.actions.openSession('a');
  const c = h.FakeClient.latest; const calls = [];
  c.history = async (sessionId, options) => { calls.push([sessionId, options]); return { records: [
    { type: 'event', event: { type: 'turn/end', seq: 499, time: 1_700_000_000_000 } },
    { type: 'event', event: { type: 'turn/start', seq: 500, time: 1_700_000_050_000 } },
  ], hasMore: false }; };
  c.emit('state', { sessionId: 'a', state: { running: true, active: true } });
  c.emit('snapshot', { sessionId: 'a', records: records(510, 511), cursor: 511, hasMore: true, projections: { values: {
    turnOutline: [{ turn: 9, seq: 500, prompt: 'long turn', response: '' }],
  } } });
  assert.deepEqual(calls, [['a', { beforeSeq: 501, maxMessages: 1 }]]);
  await Promise.resolve(); await Promise.resolve();
  assert.equal(h.store.getState().current.hostTurnStartSeq, 500);
  assert.equal(h.store.getState().current.hostTurnStartedAt, 1_700_000_050_000);
  await h.actions.disconnect();
});

test('a reconnecting snapshot keeps the same running timer without refetching its start', async () => {
  const h = harness(); assert.equal(await h.actions.restore(), true); await h.actions.openSession('a');
  const c = h.FakeClient.latest; let calls = 0;
  c.history = async () => { calls += 1; return { records: [
    { type: 'event', event: { type: 'turn/start', seq: 500, time: 1_700_000_050_000 } },
  ], hasMore: false }; };
  const outline = { values: { turnOutline: [{ turn: 9, seq: 500, response: '' }] } };
  c.emit('snapshot', { sessionId: 'a', records: records(510), cursor: 510, projections: outline });
  await Promise.resolve(); await Promise.resolve();
  c.emit('snapshot', { sessionId: 'a', records: records(520, 521), cursor: 521, projections: outline });
  await Promise.resolve(); await Promise.resolve();
  assert.equal(calls, 1);
  assert.equal(h.store.getState().current.hostTurnStartSeq, 500);
  assert.equal(h.store.getState().current.hostTurnStartedAt, 1_700_000_050_000);
  await h.actions.disconnect();
});

test('a stale turn-start lookup cannot overwrite a newer live turn', async () => {
  const h = harness(); assert.equal(await h.actions.restore(), true); await h.actions.openSession('a');
  const c = h.FakeClient.latest; let finish;
  c.history = () => new Promise((resolve) => { finish = resolve; });
  c.emit('snapshot', { sessionId: 'a', records: records(510), cursor: 510, projections: { values: {
    turnOutline: [{ turn: 9, seq: 500, response: '' }],
  } } });
  c.emit('event', { sessionId: 'a', event: { type: 'turn/start', seq: 600, time: 1_700_000_900_000 } });
  finish({ records: [{ type: 'event', event: { type: 'turn/start', seq: 500, time: 1_700_000_050_000 } }] });
  await Promise.resolve(); await Promise.resolve();
  assert.equal(h.store.getState().current.hostTurnStartSeq, 600);
  assert.equal(h.store.getState().current.hostTurnStartedAt, 1_700_000_900_000);
  await h.actions.disconnect();
});
