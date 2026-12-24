import AsyncStorage from '@react-native-async-storage/async-storage';

/** How a prompt written while a turn is running reaches the Host. */
export type SendMode = 'queue' | 'steer';

export const SEND_MODE_STORAGE_KEY = 'dshremote_send_mode_v1';

export function normalizeSendMode(value: unknown): SendMode {
  return value === 'steer' ? 'steer' : 'queue';
}

/** Last chosen busy-state delivery mode; defaults to the non-disruptive queue. */
export async function loadSendMode(): Promise<SendMode> {
  try {
    return normalizeSendMode(await AsyncStorage.getItem(SEND_MODE_STORAGE_KEY));
  } catch {
    return 'queue';
  }
}

export async function saveSendMode(mode: SendMode): Promise<void> {
  try {
    await AsyncStorage.setItem(SEND_MODE_STORAGE_KEY, normalizeSendMode(mode));
  } catch {
    // Preference persistence is best-effort; sending still uses the in-memory mode.
  }
}
