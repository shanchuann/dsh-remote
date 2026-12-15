import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DshBridge } from '../src/dsh/bridge.mjs';

const catalog = {
  default: { provider: 'deepseek', model: 'chat' },
  routableProviders: ['deepseek'],
  groups: [{ id: 'deepseek', name: 'DeepSeek', models: [{ id: 'chat', name: 'Chat' }] }],
  failures: [],
};

test('bridge reads the model catalog from ModelController on DSH 0.3 hosts', async () => {
  const calls = [];
  const bridge = new DshBridge({
    get: (name) => name === 'modelController' ? {
      catalog: async () => { calls.push('catalog'); return catalog; },
    } : undefined,
  }, {});
  bridge.controller = { modelCatalog: async () => { calls.push('legacy'); return null; } };
  assert.deepEqual(await bridge.modelCatalog(), catalog);
  assert.deepEqual(calls, ['catalog']);
});

test('bridge keeps the SessionController catalog fallback for older DSH hosts', async () => {
  const bridge = new DshBridge({ get: () => undefined }, {});
  bridge.controller = { modelCatalog: async () => catalog };
  assert.deepEqual(await bridge.modelCatalog(), catalog);
});

test('bridge reports an unavailable model catalog without leaking a TypeError', async () => {
  const bridge = new DshBridge({ get: () => undefined }, {});
  bridge.controller = {};
  await assert.rejects(() => bridge.modelCatalog(), {
    code: 'feature-unavailable',
    message: 'Host does not provide a model catalog',
  });
});
