/**
 * useRemoteStore: the single source of truth for the app's link to the host.
 *
 * Shape follows docs/app-architecture.md section 3.2. The store owns the
 * RemoteClient instance and translates SSE frames into UI state:
 *  - session.snapshot replaces the event list, session.event appends by seq,
 *  - session.assistant accumulates text-delta chunks into current.streaming,
 *  - assistant/message clears the streaming buffer,
 *  - approvals are queued in current.pendingApprovals,
 *  - optimistic user bubbles live in current.pendingUser until the host echoes
 *    the same source.rpcId (protocol 6.4), and
 *  - on SSE reconnect the open session is re-opened (protocol 6.2).
 */

import { create } from 'zustand';

import { RemoteClient } from './client';
import {
  appVersion,
  clearConnectionMeta,
  clearToken,
  defaultDeviceName,
  getClientTimeZone,
  loadConnectionMeta,
  loadToken,
  platformName,
  saveConnectionMeta,
  saveToken,
} from './config';
import { ApiError, describeError, isApiError, isClientTimeZoneError } from './errors';
import { randomUuid } from './ids';
import { isValidPairingCode, normalizeBaseUrl, tryNormalizeBaseUrl } from './pairing';
import { mergeTeamTask, teamTasksFromProjection } from './task-state';
import { readSessionCatalog } from './projects';
import {
  appendEvent,
  applyAssistantFrame,
  applySessionStatus,
  applySessionEventToRows,
  cwdFromEvent,
  emptyStreaming,
  streamingFromSnapshot,
  filterPendingByEvents,
  historyBoundary,
  mergeApproval,
  mergeEventLists,
  modelFromEvent,
  modelFromProjections,
  normalizeQueue,
  removeApproval,
  removeConfirmedPending,
  removeSessionRow,
  replaceEvents,
  runningFromEvent,
  titleFromEvent,
  titleFromProjections,
  upsertSessionRow,
} from './state-updates';
import type {
  Approval,
  ApprovalDecision,
  AssistantPayload,
  ConnectionState,
  CreateSessionOptions,
  CurrentSessionState,
  Device,
  HostInfo,
  ModelCatalog,
  MessageFeedback,
  ModelSelection,
  PendingUser,
  PromptImage,
  ScreenInfo,
  ScreenKey,
  ScreenModifier,
  QueuedPromptUpdate,
  SessionEventPayload,
  SessionRow,
  SessionStatePayload,
  SessionStatusPayload,
  SnapshotPayload,
  WorkspaceRow,
  WorkspaceChangeSummary,
  WireGuardPeer,
  WorkspaceDiff,
} from './types';
import { PROTOCOL_VERSION } from './types';
import { normalizeWireGuardPeer } from './wireguard-config';
import { connectionCandidates, getActiveVpnRoute } from './connection-routes';
import { activeTurnOutlineSeq, activeTurnStart, turnStartTimeFromHistory } from './running-status';

/** Input for connect() (protocol 1.2 / 1.3). */
export interface ConnectInput {
  baseUrl: string;
  /** Alternate address from the same QR; tried once when baseUrl is unreachable. */
  altBaseUrl?: string;
  code: string;
  /** Defaults to the persisted name or a platform default. */
  deviceName?: string;
}

/** Actions exposed on the store. Screens call store.actions.*. */
export interface RemoteActions {
  /** Pair with a host and establish the session/SSE link. Throws on failure. */
  connect(input: ConnectInput): Promise<void>;
  /** Restore a persisted pairing; returns false when the user must pair again. */
  restore(): Promise<boolean>;
  /** Abort an in-flight restore and return control to the pairing screen. */
  cancelRestore(): void;
  /** Re-validate the host and re-open the current session (app foregrounded). */
  resume(): Promise<void>;
  /** Forget the pairing and close the SSE stream. */
  disconnect(): Promise<void>;
  refreshSessions(): Promise<void>;
  createSession(options?: CreateSessionOptions): Promise<string>;
  forkSession(sessionId: string, atSeq: number): Promise<{ sessionId: string }>;
  loadMessageFeedback(sessionId: string): Promise<MessageFeedback[]>;
  rateMessage(sessionId: string, messageId: string, rating: 'positive' | 'negative' | null, ifVersion: string | null): Promise<Partial<MessageFeedback>>;
  openSession(id: string): Promise<void>;
  /** Page backwards through the open session's history (protocol 3.6). */
  loadOlderHistory(): Promise<void>;
  loadChanges(sessionId: string, seq: number): Promise<WorkspaceChangeSummary>;
  loadDiff(sessionId: string, seq: number, index: number): Promise<WorkspaceDiff>;
  readFile(sessionId: string, path: string): Promise<{ text: string; eof?: boolean; path?: string }>;
  closeSession(): Promise<void>;
  sendPrompt(text: string, options?: { mode?: 'queue' | 'steer'; images?: PromptImage[] }): Promise<void>;
  cancel(): Promise<void>;
  answerApproval(id: string, decision: ApprovalDecision): Promise<void>;
  /** Edit or guide (steer) one prompt that is still waiting in the Host queue. */
  updateQueuedPrompt(itemId: string, update: QueuedPromptUpdate): Promise<boolean>;
  /** Ask the paired Host to register this phone's WireGuard public key and return its peer config. */
  requestWireGuardPeer(publicKey: string, name?: string): Promise<WireGuardPeer>;
  /** Move the live client onto another reachable base URL (e.g. after embedded VPN connects). */
  switchBaseUrl(baseUrl: string, fallbackBaseUrl?: string): Promise<boolean>;
  /** Move an existing connection onto the active embedded-WireGuard URL, or restore it when no client exists. */
  reconcileVpnRoute(): Promise<boolean>;
  /** Enumerate the Host's monitors for the remote screen viewer. */
  loadScreens(): Promise<ScreenInfo[]>;
  /** Send one screen-local pixel click to the Host desktop. */
  clickScreen(screenId: string, x: number, y: number, button?: 'left' | 'right' | 'middle'): Promise<boolean>;
  /** Type Unicode text into the focused Host window. */
  typeScreenText(screenId: string, text: string): Promise<boolean>;
  /** Press a named key in the focused Host window. */
  pressScreenKey(screenId: string, key: ScreenKey, modifiers?: ScreenModifier[]): Promise<boolean>;
  /** Move the desktop cursor by a relative delta (touchpad). */
  moveScreenPointer(screenId: string, dx: number, dy: number): Promise<boolean>;
  /** Click a mouse button at the Host's current cursor. */
  clickScreenAtCursor(screenId: string, button?: 'left' | 'right' | 'middle'): Promise<boolean>;
  /** Send wheel scrolling at the Host's current cursor. */
  wheelScreenAtCursor(screenId: string, deltaY: number, deltaX?: number): Promise<boolean>;
  /** Read the current desktop cursor relative to one monitor; null when unavailable. */
  readScreenCursor(screenId: string): Promise<{ x: number; y: number } | null>;
  /** Drag the Host pointer between two screen-local pixels. */
  dragScreen(screenId: string, fromX: number, fromY: number, toX: number, toY: number, button?: 'left' | 'right' | 'middle'): Promise<boolean>;
  /** Send wheel scrolling at a screen-local pixel. */
  scrollScreen(screenId: string, x: number, y: number, deltaY: number, deltaX?: number): Promise<boolean>;
  selectModel(selection: ModelSelection): Promise<void>;
  loadModels(): Promise<void>;
  refreshHost(): Promise<void>;
  refreshDevices(): Promise<void>;
  removeDevice(deviceId: string): Promise<void>;
  /** Clear transient error banners. */
  clearError(): void;
}

/** Store state (app-architecture 3.2 plus a few convenience fields). */
export interface RemoteState {
  connection: ConnectionState;
  sessions: SessionRow[];
  workspaces?: WorkspaceRow[];
  sessionsLoading: boolean;
  /** Error from the session list refresh (kept separate from connection.error). */
  sessionsError?: string;
  current: CurrentSessionState;
  /** Approvals staged for every session (shown once its session is open). */
  approvals: Approval[];
  models?: ModelCatalog;
  host?: HostInfo;
  devices: Device[];
  /** Host wall-clock minus device wall-clock, refreshed by SSE hello. */
  hostClockOffsetMs: number;
  actions: RemoteActions;
}

function createEmptyCurrent(): CurrentSessionState {
  return {
    sessionId: undefined,
    title: undefined,
    running: false,
    active: true,
    hostTurnStartedAt: null,
    hostTurnStartSeq: null,
    events: [],
    streaming: emptyStreaming(),
    pendingApprovals: [],
    pendingUser: [],
    queue: [],
    loading: false,
    hasMore: false,
    cursor: null,
    error: undefined,
  };
}

/** True when the host was never reached (safe to try the alternate address). */
function isTransportFailure(error: unknown): boolean {
  return isApiError(error) && (error.code === 'network' || error.code === 'timeout');
}

// The device token lives in memory so attachment images can authenticate
// their own GET requests without persisting it a second place.
let activeToken: string | null = null;

/** Current device token for network image headers (null when disconnected). */
export function getActiveToken(): string | null {
  return activeToken;
}

export const useRemoteStore = create<RemoteState>()((set, get) => {
  let client: RemoteClient | null = null;
  let restoreInFlight: Promise<boolean> | null = null;
  let restoreAbort: AbortController | null = null;
  let restoreGeneration = 0;
  // Set after the user cancels a launch restore so a later foreground event
  // does not silently start the same restore behind the connect form again.
  let restoreSuppressed = false;
  let sessionGeneration = 0;
  // The snapshot only holds recent messages; a running turn's start may sit
  // before that window. Outline lookups fetch one boundary page and are keyed
  // by session+seq so stale replies cannot replace a newer turn's timestamp.
  let pendingTurnStartKey: string | null = null;

  function lookupTurnStart(sessionId: string, seq: number): void {
    const current = get().current;
    if (current.sessionId === sessionId && current.hostTurnStartSeq === seq && current.hostTurnStartedAt !== null) return;
    const active = client;
    if (!active) return;
    const key = sessionId + '#' + seq;
    if (pendingTurnStartKey === key) return;
    const generation = sessionGeneration;
    pendingTurnStartKey = key;
    void active.history(sessionId, { beforeSeq: seq + 1, maxMessages: 1 })
      .then((page) => {
        if (pendingTurnStartKey === key) pendingTurnStartKey = null;
        const startedAt = turnStartTimeFromHistory(page?.records, seq);
        if (startedAt === null || client !== active || generation !== sessionGeneration) return;
        set((state) => {
          if (state.current.sessionId !== sessionId || state.current.hostTurnStartSeq !== seq) return {};
          if (state.current.hostTurnStartedAt === startedAt) return {};
          return { current: { ...state.current, hostTurnStartedAt: startedAt } };
        });
      })
      .catch(() => {
        // The local mount clock remains a graceful fallback for older Hosts.
        if (pendingTurnStartKey === key) pendingTurnStartKey = null;
      });
  }
  let unsubscribers: (() => void)[] = [];
  // True once the SSE stream has opened at least once on this client, so the
  // next open() is a reconnect that must re-open the active session.
  let streamOpened = false;
  // Mirrors the transport lifecycle: true only while the SSE stream is open.
  let streamLive = false;
  // Recently viewed conversations keep their rendered state in memory so
  // returning to one paints immediately while the subscription revalidates.
  const sessionCache = new Map<string, CurrentSessionState>();
  const SESSION_CACHE_LIMIT = 4;

  // Assistant deltas arrive per model chunk. Coalescing them into one state
  // update every ~50ms keeps the JS thread free for scrolling and taps.
  let assistantFrames: { sessionId: string; frame: AssistantPayload['frame'] }[] = [];
  let assistantTimer: ReturnType<typeof setTimeout> | undefined;

  function flushAssistantFrames(): void {
    if (assistantTimer !== undefined) {
      clearTimeout(assistantTimer);
      assistantTimer = undefined;
    }
    if (assistantFrames.length === 0) return;
    const frames = assistantFrames;
    assistantFrames = [];
    set((state) => {
      let streaming = state.current.streaming;
      let changed = false;
      for (const item of frames) {
        if (item.sessionId !== state.current.sessionId) continue;
        streaming = applyAssistantFrame(streaming, item.frame);
        changed = true;
      }
      return changed ? { current: { ...state.current, streaming } } : {};
    });
  }

  function detachClient(): void {
    for (const unsubscribe of unsubscribers) {
      try {
        unsubscribe();
      } catch {
        // Ignore: the client is going away anyway.
      }
    }
    unsubscribers = [];
    streamOpened = false;
    streamLive = false;
    if (client) {
      client.disconnect();
      client = null;
    }
  }

  function requireClient(): RemoteClient {
    if (!client) throw new ApiError(0, 'unauthorized', '尚未连接 Host');
    return client;
  }

  function setConnectionError(message: string): void {
    set((state) => ({
      connection: { ...state.connection, status: 'error', error: message },
    }));
  }

  function rememberSession(sessionId: string): void {
    const current = get().current;
    if (current.sessionId !== sessionId) return;
    const useful = current.events.length > 0 || current.pendingUser.length > 0 || current.queue.length > 0
      || current.running || current.streaming.text.length > 0 || current.streaming.reasoning.length > 0 || current.hasMore;
    if (!useful) return;
    sessionCache.delete(sessionId);
    sessionCache.set(sessionId, { ...current, loading: false, error: undefined });
    while (sessionCache.size > SESSION_CACHE_LIMIT) {
      const oldest = sessionCache.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      sessionCache.delete(oldest);
    }
  }

  function peekCachedSession(sessionId: string): CurrentSessionState | undefined {
    const cached = sessionCache.get(sessionId);
    if (cached === undefined) return undefined;
    sessionCache.delete(sessionId);
    sessionCache.set(sessionId, cached);
    return cached;
  }

  /** Re-open the current session after an SSE reconnect without clearing events. */
  async function reopenAfterReconnect(sessionId: string): Promise<void> {
    const active = client;
    if (!active) return;
    try {
      await active.openSession(sessionId);
    } catch (error) {
      set((state) => state.current.sessionId !== sessionId || client !== active ? {} : ({
        current: { ...state.current, error: describeError(error) },
      }));
    }
  }

  function applySnapshot(snapshot: SnapshotPayload): void {
    if (!snapshot || typeof snapshot.sessionId !== 'string') return;
    const events = replaceEvents(snapshot.records);
    const boundary = activeTurnStart(events);
    const outlineSeq = activeTurnOutlineSeq(snapshot.projections);
    const activeSeq = boundary?.seq ?? outlineSeq;
    const boundaryTime = boundary?.time ?? null;
    const title = titleFromProjections(snapshot.projections);
    const model = modelFromProjections(snapshot.projections);
    const cwd = events.reduce<string | undefined>((value, event) => cwdFromEvent(event) ?? value, snapshot.header?.cwd);
    set((state) => {
      if (state.current.sessionId !== snapshot.sessionId) return {};
      const retainedStart = activeSeq !== null && state.current.hostTurnStartSeq === activeSeq
        ? state.current.hostTurnStartedAt
        : null;
      return {
        sessions: state.sessions.map((row) => row.sessionId === snapshot.sessionId ? {
          ...row, ...(title === undefined ? {} : { title }), ...(model === undefined ? {} : { model }),
          ...(cwd === undefined ? {} : { cwd }),
        } : row),
        current: {
          ...state.current,
          hostTurnStartedAt: boundaryTime ?? retainedStart,
          hostTurnStartSeq: activeSeq,
          events,
          todos: snapshot.projections?.values?.todos,
          teamTasks: teamTasksFromProjection(snapshot.projections?.values?.agentTeam),
          loading: false,
          error: undefined,
          streaming: streamingFromSnapshot(snapshot.assistantStream),
          hasMore: snapshot.hasMore === true,
          cursor: historyBoundary(events, snapshot.cursor),
          title: title ?? state.current.title,
          model: model ?? state.current.model,
          cwd: cwd ?? state.current.cwd,
          pendingUser: filterPendingByEvents(state.current.pendingUser, events),
        },
      };
    });
    if (activeSeq !== null && boundaryTime === null) lookupTurnStart(snapshot.sessionId, activeSeq);
  }

  function applySessionEvent(payload: SessionEventPayload): void {
    const event = payload?.event;
    if (!event || typeof event.type !== 'string') return;
    const isTurnStart = event.type === 'turn/start';
    const startSeq = isTurnStart && typeof event.seq === 'number' && Number.isSafeInteger(event.seq) && event.seq >= 0 ? event.seq : null;
    const startTime = isTurnStart && typeof event.time === 'number' && Number.isFinite(event.time) && event.time > 0 ? event.time : null;
    // Deltas buffered behind a session event must land first so the final
    // assistant/message never races ahead of text that belongs before it.
    flushAssistantFrames();
    set((state) => {
      const sessions = applySessionEventToRows(state.sessions, payload.sessionId, event);
      if (state.current.sessionId !== payload.sessionId) return { sessions };
      const runningHint = runningFromEvent(event);
      const nextRunning = runningHint === undefined ? state.current.running : runningHint;
      const pendingUser =
        event.type === 'user/message'
          ? removeConfirmedPending(state.current.pendingUser, event)
          : state.current.pendingUser;
      return {
        sessions,
        current: {
          ...state.current,
          hostTurnStartedAt: isTurnStart ? startTime : state.current.hostTurnStartedAt,
          hostTurnStartSeq: isTurnStart ? startSeq : state.current.hostTurnStartSeq,
          events: appendEvent(state.current.events, event),
          teamTasks: event.type === "team/task" ? mergeTeamTask(state.current.teamTasks, event.data) : state.current.teamTasks,
          todos: event.type === "todo/write" ? event.data : event.type === "turn/start" ? undefined : state.current.todos,
          streaming: event.type === 'assistant/message' ? emptyStreaming() : state.current.streaming,
          pendingUser,
          title: titleFromEvent(event) ?? state.current.title,
          model: modelFromEvent(event) ?? state.current.model,
          cwd: cwdFromEvent(event) ?? state.current.cwd,
          running: nextRunning,
        },
      };
    });
    if (isTurnStart && startTime === null && startSeq !== null && get().current.sessionId === payload.sessionId) {
      lookupTurnStart(payload.sessionId, startSeq);
    }
  }

  function applyAssistant(payload: AssistantPayload): void {
    const frame = payload?.frame;
    if (!frame || typeof frame.type !== 'string' || typeof payload?.sessionId !== 'string') return;
    assistantFrames.push({ sessionId: payload.sessionId, frame });
    if (assistantTimer === undefined) {
      assistantTimer = setTimeout(() => {
        assistantTimer = undefined;
        flushAssistantFrames();
      }, 50);
    }
  }

  function applySessionState(payload: SessionStatePayload): void {
    const next = payload?.state;
    if (!next || typeof next !== 'object') return;
    flushAssistantFrames();
    set((state) => {
      if (state.current.sessionId !== payload.sessionId) return {};
      const running = typeof next.running === 'boolean' ? next.running : state.current.running;
      const queue = Array.isArray(next.queue) || next.queue === null ? normalizeQueue(next.queue) : state.current.queue;
      // Once the Host reports a queued prompt, the queue dock owns its row; drop
      // the temporary optimistic bubble instead of showing the prompt twice.
      const queuedRequests = new Set(queue.map((item) => item.requestId).filter(Boolean));
      const pendingUser = queuedRequests.size > 0
        ? state.current.pendingUser.filter((item) => !queuedRequests.has(item.requestId))
        : state.current.pendingUser;
      return {
        current: {
          ...state.current,
          running,
          active: typeof next.active === 'boolean' ? next.active : state.current.active,
          queue,
          pendingUser,
          // A finished turn must not leave a spinner behind.
          streaming: running ? state.current.streaming : { ...state.current.streaming, active: false },
        },
      };
    });
  }

  function applyStatusFrame(payload: SessionStatusPayload): void {
    if (!payload || typeof payload.sessionId !== 'string') return;
    set((state) => ({
      sessions: applySessionStatus(state.sessions, payload),
      current:
        state.current.sessionId === payload.sessionId
          ? { ...state.current,
              running: typeof payload.running === 'boolean' ? payload.running : state.current.running,
              active: typeof payload.active === 'boolean' ? payload.active : state.current.active }
          : state.current,
    }));
  }

  function stageApproval(approval: Approval): void {
    set((state) => {
      if (!approval || typeof approval.id !== 'string') return {};
      const approvals = mergeApproval(state.approvals, approval);
      const matchesCurrent =
        Boolean(state.current.sessionId) &&
        (!approval.sessionId || approval.sessionId === state.current.sessionId);
      return {
        approvals,
        current: matchesCurrent
          ? { ...state.current, pendingApprovals: mergeApproval(state.current.pendingApprovals, approval) }
          : state.current,
      };
    });
  }

  function resolveApprovalById(id: string): void {
    set((state) => ({
      approvals: removeApproval(state.approvals, id),
      current: { ...state.current, pendingApprovals: removeApproval(state.current.pendingApprovals, id) },
    }));
  }

  function attachClient(next: RemoteClient): void {
    detachClient();
    client = next;
    streamOpened = false;
    streamLive = false;
    const offs: (() => void)[] = [];

    offs.push(
      next.on('open', () => {
        const reconnected = streamOpened;
        streamOpened = true;
        streamLive = true;
        set((state) => ({
          connection: { ...state.connection, status: 'connected', error: undefined },
        }));
        // Capabilities can change when the desktop plugin updates or restarts.
        void get().actions.refreshHost();
        if (reconnected) {
          const sessionId = get().current.sessionId;
          if (sessionId) void reopenAfterReconnect(sessionId);
          void get().actions.refreshSessions();
        }
      }),
    );

    offs.push(
      next.on('close', (info) => {
        streamLive = false;
        if (info?.willReconnect) {
          set((state) => ({
            connection: {
              ...state.connection,
              status: state.connection.status === 'error' ? 'error' : 'connecting',
            },
          }));
        }
      }),
    );

    offs.push(
      next.on('hello', (hello) => {
        if (typeof hello?.serverTime === 'number' && Number.isFinite(hello.serverTime)) {
          set({ hostClockOffsetMs: hello.serverTime - Date.now() });
        }
        if (typeof hello?.protocol === 'number' && hello.protocol !== PROTOCOL_VERSION) {
          setConnectionError('Host 协议版本不兼容（' + hello.protocol + '），请升级 App 或插件');
        }
      }),
    );

    offs.push(next.on('snapshot', (snapshot) => applySnapshot(snapshot)));
    offs.push(next.on('event', (payload) => applySessionEvent(payload)));
    offs.push(next.on('assistant', (payload) => applyAssistant(payload)));
    offs.push(next.on('state', (payload) => applySessionState(payload)));
    offs.push(next.on('status', (payload) => applyStatusFrame(payload)));
    offs.push(next.on('subscriptionClosed', (payload) => {
      if (payload.reason === 'replaced' || payload.reason === 'client-close' || payload.reason === 'closed') return;
      flushAssistantFrames();
      set((state) => state.current.sessionId !== payload.sessionId ? {} : ({
        current: { ...state.current, loading: false, running: false,
          streaming: { ...state.current.streaming, active: false }, error: '会话实时连接已关闭，请重新打开对话' },
      }));
    }));

    offs.push(
      next.on('listChanged', (change) => {
        if (change.kind !== 'added') sessionCache.delete(change.sessionId);
        set((state) => {
          if (change.kind === 'added') {
            return { sessions: upsertSessionRow(state.sessions, change.row) };
          }
          return {
            sessions: removeSessionRow(state.sessions, change.sessionId),
            current:
              state.current.sessionId === change.sessionId
                ? { ...createEmptyCurrent(), error: '会话已从 Host 移除' }
                : state.current,
          };
        });
      }),
    );

    offs.push(next.on('approval', (approval) => stageApproval(approval)));
    offs.push(
      next.on('approvalResolved', (resolved) => {
        if (typeof resolved?.id !== 'string') return;
        resolveApprovalById(resolved.id);
      }),
    );

    offs.push(
      next.on('error', (error) => {
        set((state) => ({
          connection: { ...state.connection, error: describeError(error) },
        }));
      }),
    );

    offs.push(
      next.on('unauthorized', () => {
        // The token was revoked (desktop removed this device) or the host
        // restarted with fresh state: stop retrying and ask for a new pairing.
        void clearToken();
        activeToken = null;
        streamLive = false;
        sessionCache.clear();
        next.disconnect();
        set((state) => ({
          connection: {
            ...state.connection,
            status: 'error',
            needsPairing: true,
            error: '认证已失效，请重新配对',
          },
          current: { ...state.current, loading: false, running: false,
            streaming: { ...state.current.streaming, active: false } },
        }));
      }),
    );

    unsubscribers = offs;
  }

  function markPendingFailed(
    setState: (updater: (state: RemoteState) => Partial<RemoteState>) => void,
    requestId: string,
    error: unknown,
  ): void {
    setState((state) => !state.current.pendingUser.some((item) => item.requestId === requestId) ? {} : ({
      current: {
        ...state.current,
        error: describeError(error),
        pendingUser: state.current.pendingUser.map((item) =>
          item.requestId === requestId ? { ...item, status: 'failed' as const } : item,
        ),
      },
    }));
  }

  function markPendingAccepted(
    setState: (updater: (state: RemoteState) => Partial<RemoteState>) => void,
    requestId: string,
    status: 'queued' | 'steered',
  ): void {
    setState((state) => !state.current.pendingUser.some((item) => item.requestId === requestId) ? {} : ({
      current: {
        ...state.current,
        pendingUser: state.current.pendingUser.map((item) =>
          item.requestId === requestId && item.status === 'sending' ? { ...item, status } : item,
        ),
      },
    }));
  }

  const actions: RemoteActions = {
    async connect(input) {
      const baseUrl = normalizeBaseUrl(input.baseUrl);
      sessionCache.clear();
      const altBaseUrl = input.altBaseUrl ? normalizeBaseUrl(input.altBaseUrl) : undefined;
      const code = input.code?.trim() ?? '';
      if (!isValidPairingCode(code)) throw new Error('请输入 6 位数字配对码');
      // One QR carries both networks: the LAN address first, then Tailscale as
      // the fallback. Only a transport failure moves on, so a wrong code never
      // turns into two lockout attempts on two endpoints.
      const candidates = altBaseUrl && altBaseUrl !== baseUrl ? [baseUrl, altBaseUrl] : [baseUrl];
      restoreSuppressed = false;
      let lastError: unknown = null;
      for (let index = 0; index < candidates.length; index += 1) {
        const target = candidates[index] ?? baseUrl;
        set((state) => ({
          connection: { ...state.connection, status: 'connecting', baseUrl: target, error: undefined },
        }));
        try {
          const meta = await loadConnectionMeta();
          const deviceId = meta?.deviceId ?? randomUuid();
          const deviceName = input.deviceName?.trim() || meta?.deviceName || defaultDeviceName();
          const result = await RemoteClient.pair(target, code, deviceName, {
            deviceId,
            platform: platformName(),
            appVersion: appVersion(),
          });
          if (typeof result.protocol === 'number' && result.protocol !== PROTOCOL_VERSION) {
            throw new ApiError(0, 'protocol-unsupported', 'Host 协议版本不兼容（' + result.protocol + '）');
          }
          await saveToken(result.token);
          activeToken = result.token;
          const next = new RemoteClient({ baseUrl: target, token: result.token });
          const health = await next.health();
          if (typeof health.protocol === 'number' && health.protocol !== PROTOCOL_VERSION) {
            throw new ApiError(0, 'protocol-unsupported', 'Host 协议版本不兼容（' + health.protocol + '）');
          }
          const host = await next.host();
          attachClient(next);
          next.connectEvents();
          const reportedTailscale = typeof host.tailscaleUrl === 'string' ? tryNormalizeBaseUrl(host.tailscaleUrl) : null;
          const fallbackUrl = candidates.find((candidate) => candidate !== target) ?? reportedTailscale;
          await saveConnectionMeta({
            baseUrl: target,
            ...(fallbackUrl && fallbackUrl !== target ? { altBaseUrl: fallbackUrl } : {}),
            deviceId: typeof result.deviceId === 'string' && result.deviceId ? result.deviceId : deviceId,
            deviceName,
            hostId: host.hostId ?? result.host?.id,
            hostName: host.name ?? result.host?.name,
          });
          set((state) => ({
            connection: {
              ...state.connection,
              status: 'connected',
              baseUrl: target,
              deviceName,
              host,
              error: undefined,
              needsPairing: false,
            },
            host,
            devices: host.devices ?? [],
          }));
          void get().actions.refreshSessions();
          return;
        } catch (error) {
          lastError = error;
          detachClient();
          activeToken = null;
          await clearToken();
          await clearConnectionMeta();
          if (index === candidates.length - 1 || !isTransportFailure(error)) break;
        }
      }
      setConnectionError(describeError(lastError));
      throw lastError;
    },

    restore() {
      // Android foreground events can overlap the launch/retry request.
      if (restoreInFlight) return restoreInFlight;
      restoreSuppressed = false;
      sessionCache.clear();
      const generation = ++restoreGeneration;
      const controller = new AbortController();
      restoreAbort = controller;
      const run = (async () => {
        const [meta, token] = await Promise.all([loadConnectionMeta(), loadToken()]);
        if (generation !== restoreGeneration || controller.signal.aborted) return false;
        if (!meta || !token) return false;
        // An active embedded-WireGuard route for this Host comes first. Otherwise
        // try the saved LAN address, then the saved alternate address.
        const primary = tryNormalizeBaseUrl(meta.baseUrl) ?? meta.baseUrl;
        const alternate = meta.altBaseUrl ? tryNormalizeBaseUrl(meta.altBaseUrl) : null;
        const candidates: string[] = [];
        for (const value of connectionCandidates({
          baseUrl: primary,
          ...(alternate ? { altBaseUrl: alternate } : {}),
          ...(meta.hostId ? { hostId: meta.hostId } : {}),
        }, getActiveVpnRoute())) {
          const normalized = tryNormalizeBaseUrl(value) ?? value;
          if (!candidates.includes(normalized)) candidates.push(normalized);
        }
        activeToken = token;
        let lastError: unknown = null;
        for (let index = 0; index < candidates.length; index += 1) {
          const target = candidates[index] ?? primary;
          if (generation !== restoreGeneration || controller.signal.aborted) return false;
          set((state) => ({
            connection: {
              ...state.connection,
              status: 'connecting',
              baseUrl: target,
              deviceName: meta.deviceName,
              error: undefined,
            },
          }));
          let next: RemoteClient | null = null;
          try {
            next = new RemoteClient({ baseUrl: target, token });
            const health = await next.health(controller.signal);
            if (generation !== restoreGeneration || controller.signal.aborted) { next.disconnect(); return false; }
            if (typeof health.protocol === 'number' && health.protocol !== PROTOCOL_VERSION) {
              throw new ApiError(0, 'protocol-unsupported', 'Host 协议版本不兼容（' + health.protocol + '）');
            }
            const host = await next.host(controller.signal);
            if (generation !== restoreGeneration || controller.signal.aborted) { next.disconnect(); return false; }
            attachClient(next);
            next.connectEvents();
            const reportedTailscale = typeof host.tailscaleUrl === 'string' ? tryNormalizeBaseUrl(host.tailscaleUrl) : null;
            const fallbackUrl = candidates.find((candidate) => candidate !== target) ?? reportedTailscale;
            const altBaseUrl = fallbackUrl && fallbackUrl !== target ? fallbackUrl : undefined;
            set((state) => ({
              connection: {
                ...state.connection,
                status: 'connected',
                baseUrl: target,
                deviceName: meta.deviceName,
                host,
                error: undefined,
                needsPairing: false,
              },
              host,
              devices: host.devices ?? [],
            }));
            void saveConnectionMeta({
              ...meta,
              baseUrl: target,
              altBaseUrl,
              hostId: host.hostId ?? meta.hostId,
              hostName: host.name ?? meta.hostName,
            });
            void get().actions.refreshSessions();
            return true;
          } catch (error) {
            next?.disconnect();
            if (generation !== restoreGeneration || controller.signal.aborted) return false;
            lastError = error;
            if (isApiError(error) && (error.status === 401 || error.status === 403)) {
              activeToken = null;
              await clearToken();
              if (generation !== restoreGeneration || controller.signal.aborted) return false;
              set((state) => ({ connection: { ...state.connection, status: 'error', needsPairing: true, error: '认证已失效，请重新配对' } }));
              return false;
            }
            if (!isTransportFailure(error) || index === candidates.length - 1) break;
          }
        }
        if (generation !== restoreGeneration || controller.signal.aborted) return false;
        activeToken = null;
        setConnectionError(describeError(lastError));
        return false;
      })().finally(() => {
        if (generation === restoreGeneration) {
          restoreInFlight = null;
          restoreAbort = null;
        }
      });
      restoreInFlight = run;
      return run;
    },

    cancelRestore() {
      if (!restoreInFlight) return;
      // Invalidate the pending run before aborting so late responses can neither
      // attach a client nor overwrite the form's connection state.
      restoreGeneration += 1;
      restoreAbort?.abort();
      restoreAbort = null;
      restoreInFlight = null;
      restoreSuppressed = true;
      activeToken = null;
      set((state) => ({
        connection: { ...state.connection, status: 'idle', error: undefined },
      }));
    },

    async resume() {
      if (!client) {
        if (restoreSuppressed) return;
        await get().actions.restore();
        return;
      }
      const route = getActiveVpnRoute();
      if (route && get().connection.baseUrl !== route.vpnBaseUrl) {
        await get().actions.reconcileVpnRoute();
      }
      // Backgrounding or a short idle pause never closes the stream. If it is
      // still live on return, reuse the session/subscription as-is (no health
      // round-trip, re-open or snapshot reset), but refresh the Host descriptor
      // so a desktop plugin update becomes visible without reconnecting.
      if (streamLive) {
        void get().actions.refreshHost();
        return;
      }
      if (!activeToken || get().connection.needsPairing) return;
      set((state) => ({
        connection: { ...state.connection, status: 'connecting', error: undefined },
      }));
      client.connectEvents();
    },

    async requestWireGuardPeer(publicKey, name) {
      const result = await requireClient().registerVpnPeer(publicKey, name);
      const peer = normalizeWireGuardPeer(result);
      if (!peer) throw new Error('Host 返回的 WireGuard 配置无效');
      return peer;
    },

    async reconcileVpnRoute() {
      const route = getActiveVpnRoute();
      if (!route) return false;
      const current = get();
      const active = client;
      const token = active?.token ?? activeToken;
      if (!active || !token) {
        // No client yet (e.g. launch restore failed before the tunnel finished
        // coming up). Restore again; its candidate order now prefers the VPN URL.
        if (current.connection.needsPairing || restoreSuppressed) return false;
        return current.actions.restore();
      }
      if (current.connection.baseUrl === route.vpnBaseUrl) return false;
      try {
        return await current.actions.switchBaseUrl(route.vpnBaseUrl, route.directBaseUrl);
      } catch {
        return false;
      }
    },

    async loadScreens() {
      const result = await requireClient().listScreens();
      return Array.isArray(result?.screens) ? result.screens : [];
    },

    async clickScreen(screenId, x, y, button = 'left') {
      const result = await requireClient().clickScreen(screenId, x, y, button);
      return result?.clicked !== false;
    },

    async typeScreenText(screenId, text) {
      const result = await requireClient().typeScreenText(screenId, text);
      return result?.typed !== false;
    },

    async pressScreenKey(screenId, key, modifiers = []) {
      const result = await requireClient().pressScreenKey(screenId, key, modifiers);
      return result?.pressed !== false;
    },

    async moveScreenPointer(screenId, dx, dy) {
      const result = await requireClient().moveScreenPointer(screenId, dx, dy);
      return result?.moved !== false;
    },

    async clickScreenAtCursor(screenId, button = 'left') {
      const result = await requireClient().clickScreenAtCursor(screenId, button);
      return result?.clicked !== false;
    },

    async wheelScreenAtCursor(screenId, deltaY, deltaX = 0) {
      const result = await requireClient().wheelScreenAtCursor(screenId, deltaY, deltaX);
      return result?.scrolled !== false;
    },

    async readScreenCursor(screenId) {
      const result = await requireClient().screenCursor(screenId);
      if (!result || !Number.isFinite(result.x) || !Number.isFinite(result.y)) return null;
      return { x: result.x, y: result.y };
    },

    async dragScreen(screenId, fromX, fromY, toX, toY, button = 'left') {
      const result = await requireClient().dragScreen(screenId, fromX, fromY, toX, toY, button);
      return result?.dragged !== false;
    },

    async scrollScreen(screenId, x, y, deltaY, deltaX = 0) {
      const result = await requireClient().scrollScreen(screenId, x, y, deltaY, deltaX);
      return result?.scrolled !== false;
    },

    async switchBaseUrl(baseUrl, fallbackBaseUrl) {
      const normalized = normalizeBaseUrl(baseUrl);
      const previous = client;
      const token = previous?.token ?? activeToken;
      if (!previous || !token) throw new Error('当前没有已连接的 Host');
      const next = new RemoteClient({ baseUrl: normalized, token });
      try {
        const health = await next.health();
        if (typeof health.protocol === 'number' && health.protocol !== PROTOCOL_VERSION) {
          throw new ApiError(0, 'protocol-unsupported', 'Host 协议版本不兼容（' + health.protocol + '）');
        }
        const host = await next.host();
        if (client !== previous) { next.disconnect(); return false; }
        attachClient(next);
        // The new URL is a reconnect of the same Host connection: preserve the
        // open session and let the new stream re-open its subscription.
        streamOpened = true;
        next.connectEvents();
        set((state) => ({
          connection: { ...state.connection, status: 'connected', baseUrl: normalized, host, error: undefined, needsPairing: false },
          host, devices: host.devices ?? [],
        }));
        const meta = await loadConnectionMeta();
        if (meta) {
          await saveConnectionMeta({
            ...meta,
            baseUrl: normalized,
            ...(fallbackBaseUrl && fallbackBaseUrl !== normalized ? { altBaseUrl: fallbackBaseUrl } : {}),
            hostId: host.hostId ?? meta.hostId,
            hostName: host.name ?? meta.hostName,
          });
        }
        void get().actions.refreshSessions();
        return true;
      } catch (error) {
        next.disconnect();
        throw error;
      }
    },

    async disconnect() {      sessionGeneration += 1;
      activeToken = null;
      sessionCache.clear();
      flushAssistantFrames();
      const sessionId = get().current.sessionId;
      const active = client;
      if (active && sessionId) {
        try {
          await active.closeSession(sessionId);
        } catch {
          // Best effort: the token is about to be dropped anyway.
        }
      }
      detachClient();
      await Promise.all([clearToken(), clearConnectionMeta()]);
      set({
        connection: { status: 'idle' },
        sessions: [],
        workspaces: undefined,
        sessionsLoading: false,
        sessionsError: undefined,
        current: createEmptyCurrent(),
        approvals: [],
        models: undefined,
        host: undefined,
        devices: [],
      });
    },

    async refreshSessions() {
      const active = client;
      if (!active) return;
      set({ sessionsLoading: true, sessionsError: undefined });
      try {
        const catalog = await readSessionCatalog((cursor) => active.listSessions({ limit: 100, cursor }));
        if (client !== active) return;
        set({ ...catalog, sessionsLoading: false });
      } catch (error) {
        if (client !== active) return;
        set({ sessionsLoading: false, sessionsError: describeError(error) });
        if (isApiError(error) && error.code === 'unauthorized') setConnectionError('认证已失效，请重新配对');
      }
    },

    async createSession(options) {
      const active = requireClient();
      const host = get().host;
      const payload: CreateSessionOptions = options ?? (host?.defaultCwd ? { cwd: host.defaultCwd } : {});
      const result = await active.createSession(payload);
      if (!result || typeof result.sessionId !== 'string') {
        throw new ApiError(0, 'internal', 'Host 未返回新会话 id');
      }
      void get().actions.refreshSessions();
      return result.sessionId;
    },

    async forkSession(sessionId, atSeq) {
      const result = await requireClient().forkSession(sessionId, { atSeq, requestId: randomUuid() });
      void get().actions.refreshSessions();
      return result;
    },
    async loadMessageFeedback(sessionId) {
      return (await requireClient().messageFeedback(sessionId)).items ?? [];
    },
    async rateMessage(sessionId, messageId, rating, ifVersion) {
      return requireClient().messageFeedback(sessionId, { messageId, rating, ifVersion });
    },

    async openSession(id) {
      const generation = ++sessionGeneration;
      flushAssistantFrames();
      const active = requireClient();
      const row = get().sessions.find((item) => item.sessionId === id);
      const previousId = get().current.sessionId;
      if (previousId) rememberSession(previousId);
      if (previousId && previousId !== id) {
        // Opening another session must not leave the old subscription open
        // (P2-3): the host would keep streaming it to this device.
        void active.closeSession(previousId).catch(() => undefined);
      }
      const staged = get().approvals.filter(
        (approval) => !approval.sessionId || approval.sessionId === id,
      );
      const cached = peekCachedSession(id);
      set((state) => ({
        current: cached
          ? {
              ...cached,
              sessionId: id,
              title: cached.title ?? row?.title ?? undefined,
              model: cached.model ?? row?.model ?? undefined,
              cwd: cached.cwd ?? row?.cwd,
              loading: false,
              error: undefined,
              pendingApprovals: staged,
            }
          : {
              ...createEmptyCurrent(),
              sessionId: id,
              title: row?.title ?? undefined,
              model: row?.model ?? undefined,
              cwd: row?.cwd,
              running: row?.running === true,
              active: row?.active !== false,
              loading: true,
              pendingApprovals: staged,
            },
        connection: { ...state.connection, status: state.connection.status === 'error' ? 'error' : state.connection.status },
      }));
      if (!get().models) void get().actions.loadModels();
      try {
        const detail = await active.getSession(id);
        if (client !== active || get().current.sessionId !== id || generation !== sessionGeneration) return;
        const outlineSeq = activeTurnOutlineSeq(detail.projections);
        const detailRunning = detail.state?.running !== false;
        set((state) => ({ current: { ...state.current,
          active: typeof detail.state?.active === 'boolean' ? detail.state.active : state.current.active,
          running: typeof detail.state?.running === 'boolean' ? detail.state.running : state.current.running,
          cwd: detail.header?.cwd ?? state.current.cwd,
          ...(detailRunning && outlineSeq !== null ? {
            hostTurnStartSeq: outlineSeq,
            hostTurnStartedAt: state.current.hostTurnStartSeq === outlineSeq ? state.current.hostTurnStartedAt : null,
          } : {}),
          ...(detail.state && (Array.isArray(detail.state.queue) || detail.state.queue === null) ? { queue: normalizeQueue(detail.state.queue) } : {}),
        } }));
        if (detailRunning && outlineSeq !== null) lookupTurnStart(id, outlineSeq);
        await active.openSession(id);
      } catch (error) {
        set((state) => state.current.sessionId !== id || client !== active || generation !== sessionGeneration ? {} : ({
          current: { ...state.current, loading: false, error: describeError(error) },
        }));
      }
    },

    loadChanges(sessionId, seq) { return requireClient().changes(sessionId, seq); },
    loadDiff(sessionId, seq, index) { return requireClient().diff(sessionId, seq, index); },
    readFile(sessionId, path) { return requireClient().readFile(sessionId, path); },
    async loadOlderHistory() {
      const generation = sessionGeneration;
      const active = client;
      const sessionId = get().current.sessionId;
      if (!active || !sessionId) return;
      const { cursor, hasMore, loading } = get().current;
      if (loading || hasMore === false) return;
      if (typeof cursor !== 'number' || cursor <= 0) return;
      try {
        const page = await active.history(sessionId, {
          beforeSeq: Math.max(0, cursor - 1),
          maxMessages: 100,
        });
        if (client !== active || get().current.sessionId !== sessionId || generation !== sessionGeneration) return;
        const older = replaceEvents(page.records);
        if (older.length === 0) {
          set((state) => ({ current: { ...state.current, hasMore: false } }));
          return;
        }
        set((state) => ({
          current: {
            ...state.current,
            events: mergeEventLists(older, state.current.events),
            cursor: historyBoundary(older, page.cursor),
            hasMore: page.hasMore === true && (historyBoundary(older, page.cursor) ?? cursor) < cursor,
          },
        }));
      } catch (error) {
        set((state) => state.current.sessionId !== sessionId || client !== active || generation !== sessionGeneration ? {} : ({ current: { ...state.current, error: describeError(error) } }));
      }
    },

    async closeSession() {
      sessionGeneration += 1;
      flushAssistantFrames();
      const sessionId = get().current.sessionId;
      const active = client;
      if (sessionId) rememberSession(sessionId);
      // Release UI ownership before awaiting the network. Navigating to a
      // child can open its snapshot while the previous close is in flight.
      set({ current: createEmptyCurrent() });
      if (active && sessionId) {
        try {
          await active.closeSession(sessionId);
        } catch {
          // Closing is best effort: leaving the screen must not block.
        }
      }
    },

    async sendPrompt(text, options) {
      const trimmed = (text ?? '').trim();
      const images = options?.images ?? [];
      if (!trimmed && images.length === 0) return;
      const sessionId = get().current.sessionId;
      if (!sessionId) throw new Error('尚未打开会话');
      const requestId = randomUuid();
      const pending: PendingUser = {
        requestId,
        text: trimmed || '（图片 ×' + images.length + '）',
        time: Date.now(),
        status: 'sending',
        images,
      };
      set((state) => ({
        current: {
          ...state.current,
          error: undefined,
          pendingUser: [...state.current.pendingUser, pending],
          imagePreviews: { ...state.current.imagePreviews, [requestId]: images },
        },
      }));
      const active = requireClient();
      const mode = options?.mode ?? 'queue';
      const clientTimeZone = getClientTimeZone();
      const basePayload = {
        requestId,
        mode,
        content: [
          ...(trimmed ? [{ type: 'text' as const, text: trimmed }] : []),
          ...images.map((image) => ({
            type: 'image' as const,
            mediaType: image.mediaType,
            data: image.data,
            ...(image.name ? { name: image.name } : {}),
          })),
        ],
      };
      const acceptedStatus = mode === 'steer' ? 'steered' as const : 'queued' as const;
      try {
        await active.prompt(sessionId, { ...basePayload, ...(clientTimeZone ? { clientTimeZone } : {}) });
        markPendingAccepted(set, requestId, acceptedStatus);
      } catch (error) {
        if (clientTimeZone && isClientTimeZoneError(error)) {
          // Defensive fallback: a device timezone the host rejects must not make
          // sending impossible. DSH accepts a missing clientTimeZone.
          try {
            await active.prompt(sessionId, basePayload);
            markPendingAccepted(set, requestId, acceptedStatus);
            return;
          } catch (retryError) {
            markPendingFailed(set, requestId, retryError);
            return;
          }
        }
        markPendingFailed(set, requestId, error);
      }
    },

    async updateQueuedPrompt(itemId, update) {
      const sessionId = get().current.sessionId;
      if (!sessionId) return false;
      try {
        const active = requireClient();
        const body = update.kind === 'edit'
          ? { action: 'edit' as const, text: update.text }
          : update.kind === 'remove' ? { action: 'remove' as const } : { action: 'steer' as const };
        await active.updateQueue(sessionId, itemId, body);
        set((state) => state.current.sessionId !== sessionId ? {} : ({
          current: {
            ...state.current,
            error: undefined,
            queue: update.kind === 'remove'
              ? state.current.queue.filter((item) => item.id !== itemId)
              : state.current.queue.map((item) => item.id !== itemId ? item : update.kind === 'edit' ? { ...item, text: update.text } : { ...item, placement: 'steering' as const }),
          },
        }));
        return true;
      } catch (error) {
        set((state) => state.current.sessionId !== sessionId ? {} : ({ current: { ...state.current, error: describeError(error) } }));
        return false;
      }
    },

    async cancel() {
      const sessionId = get().current.sessionId;
      if (!sessionId) return;
      try {
        await requireClient().cancel(sessionId);
      } catch (error) {
        set((state) => ({ current: { ...state.current, error: describeError(error) } }));
      }
    },

    async answerApproval(id, decision) {
      const active = requireClient();
      try {
        await active.answerApproval(id, decision);
        resolveApprovalById(id);
      } catch (error) {
        if (isApiError(error) && error.code === 'approval-gone') {
          resolveApprovalById(id);
          return;
        }
        set((state) => ({ current: { ...state.current, error: describeError(error) } }));
      }
    },

    async selectModel(selection) {
      const sessionId = get().current.sessionId;
      if (!sessionId) return;
      try {
        const result = await requireClient().selectModel(sessionId, selection);
        const selected = result?.selected && typeof result.selected.provider === 'string' ? result.selected : selection;
        set((state) => ({
          current: state.current.sessionId === sessionId ? { ...state.current, model: selected } : state.current,
          sessions: state.sessions.map((row) =>
            row.sessionId === sessionId ? { ...row, model: selected } : row,
          ),
        }));
      } catch (error) {
        set((state) => ({ current: { ...state.current, error: describeError(error) } }));
      }
    },

    async loadModels() {
      if (!client) return;
      try {
        const catalog = await client.models();
        set({ models: catalog });
      } catch (error) {
        set((state) => ({ current: { ...state.current, error: describeError(error) } }));
      }
    },

    async refreshHost() {
      const active = client;
      if (!active) return;
      try {
        const host = await active.host();
        if (client !== active) return;
        set((state) => ({
          host,
          devices: host.devices ?? state.devices,
          connection: { ...state.connection, host, error: undefined },
        }));
      } catch (error) {
        if (client !== active) return;
        setConnectionError(describeError(error));
      }
    },

    async refreshDevices() {
      const active = client;
      if (!active) return;
      try {
        const result = await active.devices();
        if (client !== active) return;
        set({ devices: Array.isArray(result?.items) ? result.items : [] });
      } catch (error) {
        if (client !== active) return;
        setConnectionError(describeError(error));
      }
    },

    async removeDevice(deviceId) {
      const active = requireClient();
      const target = get().devices.find((device) => device.deviceId === deviceId);
      try {
        await active.deleteDevice(deviceId);
      } catch (error) {
        setConnectionError(describeError(error));
        throw error;
      }
      if (target?.current) {
        // Deleting the current device revokes its token (protocol 3.11).
        await get().actions.disconnect();
        return;
      }
      await get().actions.refreshDevices();
    },

    clearError() {
      set((state) => ({
        connection: { ...state.connection, error: undefined },
        sessionsError: undefined,
        current: { ...state.current, error: undefined },
      }));
    },
  };

  return {
    connection: { status: 'idle' },
    sessions: [],
    workspaces: undefined,
    sessionsLoading: false,
    sessionsError: undefined,
    current: createEmptyCurrent(),
    approvals: [],
    models: undefined,
    host: undefined,
    devices: [],
    hostClockOffsetMs: 0,
    actions,
  };
});
