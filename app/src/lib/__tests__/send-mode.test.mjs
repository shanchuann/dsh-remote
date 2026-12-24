import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sourceLoader } from './load-source.mjs';

function setup(initial) {
  const storage = new Map(Object.entries(initial ?? {}));
  const AsyncStorage = {
    getItem: async (key) => storage.get(key) ?? null,
    setItem: async (key, value) => { storage.set(key, value); },
  };
  const mod = sourceLoader({ '@react-native-async-storage/async-storage': AsyncStorage })('send-mode');
  return { mod, storage };
}

test('send mode defaults to queue and only accepts queue or steer', () => {
  const { mod } = setup();
  assert.equal(mod.normalizeSendMode(null), 'queue');
  assert.equal(mod.normalizeSendMode('steer'), 'steer');
  assert.equal(mod.normalizeSendMode('bogus'), 'queue');
});

test('send mode preference round-trips and survives a failed read', async () => {
  const { mod, storage } = setup();
  assert.equal(await mod.loadSendMode(), 'queue');
  await mod.saveSendMode('steer');
  assert.equal(storage.get(mod.SEND_MODE_STORAGE_KEY), 'steer');
  assert.equal(await mod.loadSendMode(), 'steer');
  const broken = sourceLoader({ '@react-native-async-storage/async-storage': { getItem: async () => { throw new Error('offline'); }, setItem: async () => { throw new Error('offline'); } } })('send-mode');
  assert.equal(await broken.loadSendMode(), 'queue');
  await broken.saveSendMode('steer');
});
