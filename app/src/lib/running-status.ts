/** DSH Desktop's running-status copy and whole-second duration formatting. */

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
