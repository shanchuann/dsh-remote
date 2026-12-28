/**
 * DSH Remote protocol v1 types (docs/protocol.md, including the real-host
 * capture notes in section 9). Every shape here is intentionally tolerant:
 * unknown JSON fields pass through and optional fields may be missing, because
 * the app must keep working against older/newer hosts.
 */

/** Protocol version this app speaks. Hosts must report the same value. */
export const PROTOCOL_VERSION = 1;

/** Error codes defined by protocol section 2. */
export type ProtocolErrorCode =
  | 'invalid-argument'
  | 'unauthorized'
  | 'pairing-invalid'
  | 'pairing-locked'
  | 'protocol-unsupported'
  | 'session-not-found'
  | 'session-unavailable'
  | 'stream-unavailable'
  | 'approval-gone'
  | 'rate-limited'
  | 'internal';

/** Wire shape of an error response body. */
export interface ErrorResponse {
  error: {
    code: ProtocolErrorCode | string;
    message?: string;
    details?: unknown;
  };
}

/** GET /v1/health (unauthenticated). */
export interface Health {
  ok?: boolean;
  name?: string;
  protocol: number;
  pluginVersion?: string;
  dshVersion?: string;
  hostId?: string;
  pairingRequired?: boolean;
  tailscaleUrl?: string | null;
  time?: number;
}

/** Host capabilities advertised by GET /v1/host. */
export interface Capabilities {
  assistantStream?: boolean;
  approvals?: boolean;
  /** Host supports real-time queue state plus edit/steer/remove actions. */
  queueActions?: boolean;
  /** Host can provision per-device WireGuard peers and the App can run its own tunnel. */
  wireguard?: boolean;
  /** Host exposes current monitor enumeration and screen frames. */
  screens?: boolean;
  /** Host can forward screen clicks to the desktop. */
  screenInput?: boolean;
  /** Host can type Unicode text and press named keys in the focused desktop window. */
  screenKeyboard?: boolean;
  /** Host supports pointer dragging and wheel scrolling on the selected monitor. */
  screenPointer?: boolean;
  models?: boolean;
  problemQuestions?: boolean;
  attachments?: boolean;
  images?: boolean;
  workspaceFiles?: boolean;
  workspaceChanges?: boolean;
  messageFork?: boolean;
  messageFeedback?: boolean;
}

/** A paired device row (GET /v1/devices, GET /v1/host). */
export interface Device {
  deviceId: string;
  name?: string;
  platform?: string;
  createdAt?: number;
  lastSeenAt?: number;
  /** True for the device that made the request. */
  current?: boolean;
}

/** Per-device connection data returned by POST /v1/vpn/peers. */
export interface WireGuardPeer {
  endpoint: string;
  serverPublicKey: string;
  address: string;
  prefixLength?: number;
  allowedIps: string[];
  subnet?: string;
  hostAddress: string;
  mtu?: number;
}

/** One physical monitor exposed by GET /v1/screens. */
export interface ScreenInfo {
  id: string;
  name: string;
  primary: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** GET /v1/screens response. */
export interface ScreenListResponse {
  screens: ScreenInfo[];
}

/** GET /v1/host. */
export interface HostInfo {
  hostId: string;
  name: string;
  platform?: string;
  dshVersion?: string;
  pluginVersion?: string;
  protocol: number;
  capabilities?: Capabilities;
  tailscaleUrl?: string | null;
  defaultCwd?: string;
  devices?: Device[];
}

/** A selectable model / provider pair. */
export interface ModelSelection {
  provider: string;
  model: string;
  reasoningEffort?: string;
}

/** One model inside a catalog group. Field set follows the host catalog. */
export interface ModelInfo {
  id: string;
  name?: string;
  provider?: string;
  [key: string]: unknown;
}

/** A provider group in GET /v1/models. */
export interface ModelGroup {
  id: string;
  name?: string;
  models: ModelInfo[];
  [key: string]: unknown;
}

/** GET /v1/models — the host's modelCatalog passed through. */
export interface ModelCatalog {
  default?: ModelSelection | null;
  routableProviders?: string[];
  groups?: ModelGroup[];
  failures?: unknown[];
  [key: string]: unknown;
}

/** Best-effort last message summary on a session row (may be null). */
export interface SessionLastMessage {
  role?: string;
  text?: string;
  time?: number;
}

/** A row from GET /v1/sessions (protocol 3.3). */
export interface SessionRow {
  sessionId: string;
  /** Missing on older plugins; null explicitly means desktop Ungrouped. */
  workspaceId?: string | null;
  workspaceTitle?: string | null;
  workspacePath?: string | null;
  title?: string | null;
  createdAt?: number;
  updatedAt?: number;
  cwd?: string;
  running?: boolean;
  active?: boolean;
  blank?: boolean;
  agentAvailable?: boolean;
  model?: ModelSelection | null;
  lastMessage?: SessionLastMessage | null;
  parentSessionId?: string | null;
  origin?: unknown;
  agentPreset?: string;
  [key: string]: unknown;
}

/** GET /v1/sessions response. */
export interface WorkspaceRow {
  id: string;
  title?: string;
  path: string;
}

export interface SessionListResponse {
  items: SessionRow[];
  nextCursor?: string | null;
  /** Complete desktop project catalog, including projects without conversations. */
  workspaces?: WorkspaceRow[];
}

/** Session header inside snapshots / details (protocol 3.5, 9.4). */
export interface SessionHeader {
  id: string;
  createdAt?: number;
  cwd?: string;
  agentPreset?: string;
  version?: number;
  isSeeded?: boolean;
  [key: string]: unknown;
}

/** One still-pending user prompt shown in the queue dock. */
export interface QueuedPrompt {
  id: string;
  /** queued: waiting for the next turn; steering: already guided into the current turn. */
  placement: 'queued' | 'steering';
  /** The prompt requestId the App sent (rpcId). */
  requestId?: string;
  text: string;
  imageCount?: number;
  fileCount?: number;
}

/** Local edit or guide (steer) action for a queued prompt. */
export type QueuedPromptUpdate = { kind: 'edit'; text: string } | { kind: 'steer' } | { kind: 'remove' };
export type ScreenModifier = 'ctrl' | 'alt' | 'shift' | 'win';
export type ScreenKey = 'enter' | 'tab' | 'escape' | 'backspace' | 'delete' | 'up' | 'down' | 'left' | 'right' | 'home' | 'end' | 'insert' | 'space' | 'pageup' | 'pagedown' | 'print-screen' | 'volume-mute' | 'volume-up' | 'volume-down' | 'media-next' | 'media-prev' | 'media-play-pause' | 'f1' | 'f2' | 'f3' | 'f4' | 'f5' | 'f6' | 'f7' | 'f8' | 'f9' | 'f10' | 'f11' | 'f12' | 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i' | 'j' | 'k' | 'l' | 'm' | 'n' | 'o' | 'p' | 'q' | 'r' | 's' | 't' | 'u' | 'v' | 'w' | 'x' | 'y' | 'z' | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
export type PointerButton = 'left' | 'right' | 'middle';

/** Live session state (protocol 3.5 / SSE session.state). */
export interface SessionState {
  active: boolean;
  running: boolean;
  queue?: QueuedPrompt[] | null;
  pendingInput?: unknown[];
  cursor?: number;
  [key: string]: unknown;
}

/** Projection block returned by snapshots (protocol 9.4). */
export interface SessionProjections {
  asOfSeq?: number;
  values?: {
    title?: string | null;
    workingDirectory?: string | null;
    modelSelection?: {
      next?: ModelSelection | null;
      lastUsed?: ModelSelection | null;
    } | null;
    [key: string]: unknown;
  };
  /** Older/reference hosts put modelSelection at the top level. */
  modelSelection?: {
    next?: ModelSelection | null;
    lastUsed?: ModelSelection | null;
  } | null;
  [key: string]: unknown;
}

/** GET /v1/sessions/:id (one-shot detail). */
export interface SessionDetail {
  sessionId: string;
  title?: string | null;
  header?: SessionHeader;
  state?: SessionState;
  projections?: SessionProjections;
  [key: string]: unknown;
}

/** A content part inside a DSH message. */
export interface ContentPart {
  type: string;
  text?: string;
  mediaType?: string;
  data?: string;
  name?: string;
  [key: string]: unknown;
}

/** Source of a user/message event; only kind === 'user' is a real user turn. */
export interface SessionEventSource {
  kind?: string;
  rpcId?: string;
  clientTimeZone?: string;
  provider?: string;
  model?: string;
  [key: string]: unknown;
}

/** Raw DSH SessionEvent as transported by the protocol. */
export interface SessionEvent {
  type: string;
  seq: number;
  time?: number;
  data?: unknown;
  surfaceOp?: unknown;
  sourceEventSeqs?: number[];
  ignorable?: boolean;
  [key: string]: unknown;
}

/** user/message event data (protocol 9.3). */
export interface UserMessageData {
  role?: string;
  id?: string;
  content?: ContentPart[];
  source?: SessionEventSource | string | null;
  [key: string]: unknown;
}

/** assistant/message event data (protocol 9.3). */
export interface AssistantMessageData {
  turn?: number;
  step?: number;
  message?: {
    role?: string;
    id?: string;
    content?: ContentPart[];
    source?: SessionEventSource;
    [key: string]: unknown;
  } | null;
  usage?: { inputTokens?: number; outputTokens?: number; [key: string]: unknown };
  stream?: unknown[];
  [key: string]: unknown;
}

export interface MessageFeedback {
  messageId: string;
  rating: 'positive' | 'negative';
  version: string;
  createdAt: number;
  updatedAt: number;
}

/** One entry in a history/snapshot record list. */
export interface HistoryRecord {
  type: string;
  event?: SessionEvent;
  [key: string]: unknown;
}

/** GET /v1/sessions/:id/history response. */
export interface HistoryPage {
  records: HistoryRecord[];
  cursor?: number | null;
  hasMore?: boolean;
}

/** Assistant streaming frame (protocol 9.1 and the reference mock shape). */
export interface AssistantStreamChunk {
  type: string;
  index?: number;
  text?: string;
  blockType?: string;
  block?: unknown;
  usage?: { inputTokens?: number; outputTokens?: number; [key: string]: unknown };
  [key: string]: unknown;
}

/** SSE session.assistant frame: either attempt start/chunk/end or assistant-stream. */
export interface AssistantStreamFrame {
  type: string;
  attemptId?: string;
  attempt?: string;
  revision?: number;
  index?: number;
  time?: number;
  chunk?: AssistantStreamChunk;
  turn?: number;
  step?: number;
  startedAfterSeq?: number;
  finishReason?: string;
  phase?: string;
  delta?: { text?: string; reasoning?: string; [key: string]: unknown };
  [key: string]: unknown;
}

/** SSE hello payload. */
export interface HelloPayload {
  protocol: number;
  serverTime?: number;
  hostId?: string;
  subscriptions?: { subscriptionId: string; sessionId: string }[];
  [key: string]: unknown;
}

/** SSE session.snapshot payload (protocol 9.4). */
export interface SnapshotPayload {
  subscriptionId: string;
  sessionId: string;
  header?: SessionHeader;
  records?: HistoryRecord[];
  hasMore?: boolean;
  cursor?: number | null;
  projections?: SessionProjections;
  assistantStream?: unknown;
  [key: string]: unknown;
}

/** SSE session.event payload. */
export interface SessionEventPayload {
  subscriptionId: string;
  sessionId: string;
  event: SessionEvent;
  [key: string]: unknown;
}

/** SSE session.assistant payload. */
export interface AssistantPayload {
  subscriptionId: string;
  sessionId: string;
  frame: AssistantStreamFrame;
  [key: string]: unknown;
}

/** SSE session.state payload. */
export interface SessionStatePayload {
  subscriptionId: string;
  sessionId: string;
  state: SessionState;
  [key: string]: unknown;
}

/** SSE session.status payload (global). */
export interface SessionStatusPayload {
  sessionId: string;
  running: boolean;
  active: boolean;
  [key: string]: unknown;
}

/** SSE session.added payload. */
export interface SessionAddedPayload {
  row: SessionRow;
  [key: string]: unknown;
}

/** SSE session.removed payload. */
export interface SessionRemovedPayload {
  sessionId: string;
  [key: string]: unknown;
}

/** SSE subscription.closed payload. */
export interface SubscriptionClosedPayload {
  subscriptionId: string;
  sessionId: string;
  reason?: string;
  [key: string]: unknown;
}

/** SSE error payload (connection level). */
export interface SseErrorPayload {
  code: ProtocolErrorCode | string;
  message?: string;
  [key: string]: unknown;
}

/** POST /v1/pair success payload (protocol 1.3). */
export interface PairResult {
  protocol: number;
  token: string;
  deviceId: string;
  host?: {
    id?: string;
    name?: string;
    platform?: string;
    dshVersion?: string;
    pluginVersion?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

/** An approval request (protocol 3.10). */
export interface Approval {
  id: string;
  sessionId?: string;
  tool?: string;
  callId?: string;
  reason?: string;
  displayReason?: string;
  requestedAt?: number;
  expiresAt?: number | null;
  /** Present on approval/decided events and resolved approvals. */
  outcome?: string;
  decision?: string;
  [key: string]: unknown;
}

/** Answers accepted by POST /v1/approvals/:id. */
export type ApprovalDecision = 'allow' | 'reject';

/** An image queued for the next prompt (protocol 3.8 content block). */
export interface PromptImage {
  id: string;
  name?: string;
  mediaType: string;
  /** Base64 without the data: prefix. */
  data: string;
  /** Local preview URI (never sent to the host). */
  uri?: string;
}

/** POST /v1/sessions/:id/prompt payload (protocol 3.8). */
export interface PromptPayload {
  requestId: string;
  mode?: 'queue' | 'steer';
  content: ContentPart[];
  clientTimeZone?: string;
}

/** Options for POST /v1/sessions/:id/open (protocol 3.7). */
export interface OpenSessionOptions {
  maxMessages?: number;
  turnWindow?: { minMessages?: number; maxMessages?: number; minTurns?: number };
  assistantStream?: boolean;
}

/** Options for POST /v1/sessions (protocol 3.4). */
export interface CreateSessionOptions {
  workspaceId?: string;
  cwd?: string;
  agentPreset?: string;
}

/** SSE connection status shown in the UI. */
export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'error';

/** Persistent view of the app's link to the host. */
export interface ConnectionState {
  status: ConnectionStatus;
  baseUrl?: string;
  host?: HostInfo;
  /** Device display name chosen at pairing time. */
  deviceName?: string;
  error?: string;
  /** True when the stored token was rejected and the user must pair again. */
  needsPairing?: boolean;
}

/** Live assistant text accumulated from session.assistant frames. */
export interface StreamingState {
  attemptId?: string;
  text: string;
  reasoning: string;
  active: boolean;
}

/** An optimistically inserted user bubble that has not been echoed yet. */
export interface PendingUser {
  requestId: string;
  text: string;
  time: number;
  /** sending until accepted; queued/steered until the Host echoes the prompt. */
  status: 'sending' | 'queued' | 'steered' | 'failed';
  images?: PromptImage[];
}

/** Everything the chat screen needs about the open session. */
export interface CurrentSessionState {
  sessionId?: string;
  /** Pending prompts reported by Host state; rendered above the composer. */
  queue: QueuedPrompt[];
  title?: string;
  cwd?: string;
  running: boolean;
  active: boolean;
  /** Running turn's Host clock start (Unix ms), retrieved even when the snapshot window is brief. */
  hostTurnStartedAt: number | null;
  /** Sequence of hostTurnStartedAt's turn/start; also prevents a stale lookup overwriting a newer turn. */
  hostTurnStartSeq: number | null;
  /** Raw events; snapshot replaces the array, live events append by seq. */
  events: SessionEvent[];
  streaming: StreamingState;
  pendingApprovals: Approval[];
  pendingUser: PendingUser[];
  imagePreviews?: Record<string, PromptImage[]>;
  model?: ModelSelection;
  loading: boolean;
  hasMore: boolean;
  cursor?: number | null;
  todos?: unknown;
  teamTasks?: unknown[];
  error?: string;
}

export interface ChangedFile {
  path: string;
  display?: string;
  added: number;
  deleted: number;
  binary?: boolean;
}
export interface WorkspaceChangeSummary {
  files?: ChangedFile[];
  total?: number;
  added?: number;
  deleted?: number;
  unavailable?: boolean;
}
export interface WorkspaceDiff {
  kind?: string;
  path?: string;
  hunks?: { oldStart: number; oldLines: number; newStart: number; newLines: number; lines: string[] }[];
  unavailable?: boolean;
  coarse?: boolean;
}

/** Persisted connection metadata stored in AsyncStorage (token lives elsewhere). */
export interface StoredConnectionMeta {
  baseUrl: string;
  /** Alternate address from the same pairing QR (legacy fallback; current remote access uses built-in WireGuard). */
  altBaseUrl?: string;
  deviceId: string;
  deviceName: string;
  hostId?: string;
  hostName?: string;
}
