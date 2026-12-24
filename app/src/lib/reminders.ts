/** Local "remind me when…" preferences for the remote-control page. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

export type ReminderKey = 'done' | 'approval' | 'question';
export type ReminderSettings = Record<ReminderKey, boolean>;
export const DEFAULT_REMINDERS: ReminderSettings = { done: true, approval: false, question: false };
const STORAGE_KEY = 'dsh-remote-reminders-v1';

/** Validate persisted/partial data without ever enabling a missing key. */
export function parseReminderSettings(raw: unknown): ReminderSettings {
  if (typeof raw !== 'string' || raw.length === 0) return { ...DEFAULT_REMINDERS };
  try {
    const parsed = JSON.parse(raw) as Partial<ReminderSettings> | null;
    return {
      done: typeof parsed?.done === 'boolean' ? parsed.done : DEFAULT_REMINDERS.done,
      approval: typeof parsed?.approval === 'boolean' ? parsed.approval : DEFAULT_REMINDERS.approval,
      question: typeof parsed?.question === 'boolean' ? parsed.question : DEFAULT_REMINDERS.question,
    };
  } catch {
    return { ...DEFAULT_REMINDERS };
  }
}

export const useReminders = create<ReminderSettings>()(() => ({ ...DEFAULT_REMINDERS }));
let loaded = false;
let loading: Promise<void> | null = null;

export function loadReminders(): Promise<void> {
  if (loaded) return Promise.resolve();
  if (loading !== null) return loading;
  loading = (async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
      useReminders.setState(parseReminderSettings(raw));
    } finally {
      loaded = true;
      loading = null;
    }
  })();
  return loading;
}

export function setReminder(key: ReminderKey, value: boolean): void {
  const next = { ...useReminders.getState(), [key]: value };
  useReminders.setState({ [key]: value });
  void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
}
