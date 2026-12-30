import test from 'node:test';
import assert from 'node:assert';
import { readFile } from 'node:fs/promises';
import { renderPage, createDemoServer } from './server.mjs';

test('demo page is clearly labelled sandbox/mock with no live-card claim', () => {
  const html = renderPage();
  assert.match(html, /SANDBOX \/ MOCK DEMO/);
  assert.match(html, /No real money, no real card numbers, no deposit/);
  assert.match(html, /does not call the Vibed API yet/);
});

test('demo page has the full story: create, pay presets, freeze, audit log', () => {
  const html = renderPage();
  for (const marker of ['btn-create', 'btn-demo', 'data-preset="gamble"', 'btn-freeze',
                        'btn-consent', 'audit-body', 'Merchant allowlist']) {
    assert.ok(html.includes(marker), `missing ${marker}`);
  }
});

test('demo page uses the tested policy engine and zero external dependencies', () => {
  const html = renderPage();
  assert.ok(html.includes("from './policy.mjs'"));
  assert.doesNotMatch(html, /https?:\/\//); // no CDN, no external fetch: fully offline
  assert.doesNotMatch(html, /<script[^>]+src=/);
});

test('static index.html is the deployable demo: sandbox-labelled, relative policy import, zero external requests', async () => {
  const html = await readFile(new URL('./index.html', import.meta.url), 'utf8');
  assert.equal(html, renderPage(), 'index.html must stay in sync with server.mjs renderPage()');
  assert.match(html, /SANDBOX \/ MOCK DEMO/);
  assert.match(html, /No real money, no real card numbers, no deposit/);
  assert.ok(html.includes("from './policy.mjs'"), 'policy import must be relative for static hosting');
  assert.doesNotMatch(html, /https?:\/\//, 'no external URLs: zero external requests');
  assert.doesNotMatch(html, /<script[^>]+src=/);
  assert.doesNotMatch(html, /vbd_(test|live)_/, 'no API key material in the static page');
  for (const marker of ['btn-create', 'btn-demo', 'data-preset="gamble"', 'btn-freeze',
                        'btn-unfreeze', 'btn-consent', 'btn-topup', 'audit-body']) {
    assert.ok(html.includes(marker), `missing ${marker}`);
  }
  assert.match(html, /@media\(max-width:560px\)/, 'phone layout rules present');
});

test('demo server serves page, policy module and health over HTTP', async () => {
  const server = createDemoServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const page = await fetch(base + '/');
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Kartu/);
    const policy = await fetch(base + '/policy.mjs');
    assert.equal(policy.status, 200);
    assert.match(await policy.text(), /export function pay/);
    const health = await (await fetch(base + '/health')).json();
    assert.deepEqual(health, { ok: true, mode: 'sandbox-mock' });
    assert.equal((await fetch(base + '/nope')).status, 404);
  } finally {
    server.close();
  }
});

import { createVibedAdapter } from './adapter.mjs';

test('adapter without keys is mock-only and never forwards blocked payments', async () => {
  let networkCalls = 0;
  const adapter = createVibedAdapter({ fetchImpl: async () => { networkCalls += 1; } });
  assert.equal(adapter.mode, 'mock');
  const { card } = await adapter.issueGuardedCard({ limit: 25, dailyLimit: 100, balance: 200 });
  const blocked = await adapter.authorize(card, { amount: 10, merchant: 'BetSite', category: 'gambling' });
  assert.equal(blocked.code, 'category_forbidden');
  assert.equal(blocked.forwardedToIssuer, false);
  const ok = await adapter.authorize(card, { amount: 10, merchant: 'Hetzner', category: 'cloud' });
  assert.equal(ok.verdict, 'approved');
  assert.equal(ok.mock, true);
  assert.equal(networkCalls, 0);
});
