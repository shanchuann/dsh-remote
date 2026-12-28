/** DSH Desktop's running-status copy and whole-second duration formatting. */
import type { SessionProjections } from './types';

export const RUN_STATUS_BASE = '深度求索中';

/** Format elapsed milliseconds as "12秒", "1分5秒", "1小时0分3秒" like DSH Desktop. */
export function formatRunElapsed(elapsedMs: number): string {
  const total = Math.floor(Math.max(0, elapsedMs) / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const seconds = total % 60;
  let text = '';
  if (hours > 0) text += hours + '小时';
  if (total >= 60) text += minutes + '分';
  text += seconds + '秒';
  return text;
}

/** PC label: "深度求索中，用时 {duration} ···". Starts at 1秒, never 0秒. */
export function runningStatusLabel(elapsedMs: number): string {
  return RUN_STATUS_BASE + '，用时 ' + formatRunElapsed(Math.max(1000, elapsedMs)) + ' ···';
}


function validHostTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** Locate the active turn/start in the live event tail (or null after its end). */
export function activeTurnStart(events: readonly { type?: unknown; time?: unknown; seq?: unknown }[] | null | undefined): { seq: number | null; time: number | null } | null {
  if (!Array.isArray(events)) return null;
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (!event) continue;
    if (event.type === 'turn/end') return null;
    if (event.type === 'turn/start') {
      return {
        seq: typeof event.seq === 'number' && Number.isSafeInteger(event.seq) && event.seq >= 0 ? event.seq : null,
        time: validHostTime(event.time) ? event.time : null,
      };
    }
  }
  return null;
}

/** Locate the start timestamp of the currently-running turn from Host events. */
export function activeTurnStartTime(events: readonly { type?: unknown; time?: unknown }[] | null | undefined): number | null {
  return activeTurnStart(events)?.time ?? null;
}

/**
 * The opening snapshot is capped by maxMessages, which can leave the active
 * turn's turn/start outside the window during a long tool loop. The turnOutline
 * projection still names the active turn's opening sequence (its response is
 * empty until the turn finishes), so use that to fetch only the boundary page.
 */
export function activeTurnOutlineSeq(projections: SessionProjections | null | undefined): number | null {
  const outline = projections?.values?.turnOutline;
  if (!Array.isArray(outline) || outline.length === 0) return null;
  const last = outline[outline.length - 1];
  if (!last || typeof last !== 'object') return null;
  const { seq, response } = last as { seq?: unknown; response?: unknown };
  if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 0) return null;
  // Completed rows carry their final response. Only an unfinished row marks the live turn.
  if (typeof response === 'string' && response.trim().length > 0) return null;
  return seq;
}

/** Extract the turn/start timestamp for an exact sequence from a history page. */
export function turnStartTimeFromHistory(records: readonly unknown[] | null | undefined, seq: number): number | null {
  if (!Array.isArray(records)) return null;
  for (const record of records) {
    if (!record || typeof record !== 'object') continue;
    const wrapped = record as { event?: unknown };
    const event = (wrapped.event && typeof wrapped.event === 'object' ? wrapped.event : null) as { type?: unknown; seq?: unknown; time?: unknown } | null;
    if (!event || event.seq !== seq) continue;
    if (event.type !== 'turn/start') return null;
    return validHostTime(event.time) ? event.time : null;
  }
  return null;
}
