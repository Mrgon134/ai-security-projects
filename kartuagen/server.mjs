// AgentSpend Guard sandbox demo server — zero dependencies, offline.
// Run:  node server.mjs   then open http://localhost:4173
// Serves the one-page demo UI and the exact policy.mjs the tests cover,
// so what judges click is what `node --test` verified. No Vibed API call,
// no real money, no real card numbers: SANDBOX/MOCK only.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 4173;

export function renderPage() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AgentSpend Guard — Policy-Guarded Cards for AI Agents (Sandbox Demo)</title>
<style>
  :root{--bg:#0b1020;--panel:#141b33;--panel2:#1a2342;--text:#eef1ff;--muted:#9aa6cc;
        --accent:#22d3a5;--warn:#fbbf24;--bad:#f87171;--line:#26305a}
  *{box-sizing:border-box} body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;
    background:radial-gradient(1000px 500px at 80% -10%,#1d2a5e,var(--bg));color:var(--text)}
  header{padding:20px 24px 4px;max-width:1180px;margin:auto}
  h1{margin:0;font-size:30px} h1 span{color:var(--accent)}
  .sub{color:var(--muted);max-width:780px;line-height:1.5}
  .banner{max-width:1180px;margin:14px auto 0;padding:10px 16px;border:1px solid var(--warn);
    border-radius:10px;color:var(--warn);background:rgba(251,191,36,.08);font-size:14px}
  main{max-width:1180px;margin:auto;padding:18px 24px 40px;display:grid;
    grid-template-columns:1fr 1fr;gap:18px}
  @media(max-width:860px){main{grid-template-columns:1fr}}
  @media(max-width:560px){header{padding:16px 16px 4px}h1{font-size:26px}
    .banner{margin:12px 16px 0}main{padding:14px 16px 32px}.row,.presets{grid-template-columns:1fr}
    .stats{grid-template-columns:1fr 1fr}.card .num{font-size:18px}footer{padding:0 16px 24px}}
  section{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:18px}
  h2{margin:0 0 12px;font-size:17px} label{display:block;font-size:13px;color:var(--muted);margin:10px 0 4px}
  input,select{width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--line);
    background:var(--panel2);color:var(--text);font-size:15px}
  .row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .checks{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
  .checks label{display:flex;gap:6px;align-items:center;margin:0;padding:7px 10px;border:1px solid var(--line);
    border-radius:999px;color:var(--text);cursor:pointer;font-size:13px}
  .checks input{width:auto}
  button{cursor:pointer;border:0;border-radius:9px;padding:10px 14px;font-size:14px;font-weight:600;
    background:var(--accent);color:#06251c}
  button.ghost{background:transparent;color:var(--text);border:1px solid var(--line)}
  button.danger{background:var(--bad);color:#2a0a0a}
  button:disabled{opacity:.45;cursor:not-allowed}
  .btnrow{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
  .card{border-radius:16px;padding:20px;min-height:180px;color:#fff;overflow:hidden;
    background:linear-gradient(135deg,#0f766e,#155e75 55%,#312e81)}
  .card.frozen{filter:grayscale(.85) brightness(.75)}
  .card .brand{font-weight:800;letter-spacing:.08em}
  .card .num{font-size:22px;letter-spacing:.14em;margin:26px 0 8px;font-variant-numeric:tabular-nums}
  .card .meta{display:flex;justify-content:space-between;color:#dbeafe;font-size:13px}
  .pill{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700}
  .pill.on{background:rgba(34,211,165,.2);color:var(--accent)}
  .pill.off{background:rgba(248,113,113,.2);color:var(--bad)}
  .stats{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:14px}
  .stat{background:var(--panel2);border:1px solid var(--line);border-radius:10px;padding:10px;text-align:center}
  .stat b{display:block;font-size:17px} .stat span{font-size:11px;color:var(--muted);text-transform:uppercase}
  .presets{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .presets button{text-align:left;background:var(--panel2);color:var(--text);border:1px solid var(--line);font-weight:500}
  .presets small{display:block;color:var(--muted);margin-top:2px}
  #verdict{margin-top:14px;padding:12px 14px;border-radius:10px;display:none;line-height:1.45}
  #verdict.ok{display:block;background:rgba(34,211,165,.12);border:1px solid var(--accent)}
  #verdict.consent{display:block;background:rgba(251,191,36,.12);border:1px solid var(--warn)}
  #verdict.block{display:block;background:rgba(248,113,113,.12);border:1px solid var(--bad)}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th,td{text-align:left;padding:7px 6px;border-bottom:1px solid var(--line);vertical-align:top}
  th{color:var(--muted);font-weight:600}
  .muted{color:var(--muted);font-size:13px;line-height:1.5}
  footer{max-width:1180px;margin:auto;padding:0 24px 30px;color:var(--muted);font-size:13px;line-height:1.6}
</style>
</head>
<body>
<header>
  <h1>Kartu<span>Agen</span></h1>
  <p class="sub">Give your AI agent a card it <b>cannot abuse</b>. The owner sets the policy:
  per-transaction limit, daily limit, allowed categories, merchant allowlist. Every agent
  payment is approved, blocked, or escalated for human consent, with a full audit log.
  Built for Indonesian freelancers and agent builders who earn in USDC.</p>
</header>
<div class="banner"><b>SANDBOX / MOCK DEMO.</b> No real money, no real card numbers, no deposit.
This page runs the open policy engine locally in your browser; it does not call the Vibed API yet.
That wiring happens with sandbox keys. Nothing here is a live card product.</div>

<main>
  <section>
    <h2>1. Owner creates a guarded sandbox card</h2>
    <label>Card name (the agent)</label>
    <input id="f-name" value="Agent belanja (shopping agent)">
    <div class="row">
      <div><label>Per-transaction limit (USDC)</label><input id="f-limit" type="number" value="25" min="1"></div>
      <div><label>Daily limit (USDC)</label><input id="f-daily" type="number" value="60" min="1"></div>
    </div>
    <div class="row">
      <div><label>Sandbox balance (mock USDC)</label><input id="f-balance" type="number" value="200" min="0"></div>
      <div><label>Currency</label>
        <select id="f-currency"><option>USDC</option><option>USD</option><option>IDR</option></select></div>
    </div>
    <label>Allowed categories (gambling / adult / cash-advance are always forbidden)</label>
    <div class="checks" id="f-cats">
      <label><input type="checkbox" value="cloud" checked> cloud</label>
      <label><input type="checkbox" value="ai-tools" checked> ai-tools</label>
      <label><input type="checkbox" value="saas"> saas</label>
      <label><input type="checkbox" value="shopping"> shopping</label>
      <label><input type="checkbox" value="food"> food</label>
      <label><input type="checkbox" value="travel"> travel</label>
    </div>
    <label>Merchant allowlist (optional, comma-separated; empty = any merchant in allowed categories)</label>
    <input id="f-merchants" placeholder="e.g. Hetzner, OpenAI">
    <div class="btnrow">
      <button id="btn-create">Create sandbox card</button>
      <button id="btn-demo" class="ghost">Run 60-second demo script</button>
    </div>
    <p class="muted">The demo script creates a card and fires agent attempts: a normal cloud bill,
    an AI-tools purchase, a gambling attempt, an over-limit purchase (human consent), a daily-limit
    breach, and a frozen-card attempt. Watch the verdicts and audit log.</p>
  </section>

  <section>
    <h2>2. The agent's card</h2>
    <div class="card" id="card-visual">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <div class="brand">KARTUAGEN</div><span class="pill on" id="card-status">no card yet</span>
      </div>
      <div class="num">•••• •••• •••• 4242</div>
      <div class="meta"><span id="card-name">—</span><span>SANDBOX · MOCK</span></div>
    </div>
    <div class="stats">
      <div class="stat"><b id="s-balance">—</b><span>Balance</span></div>
      <div class="stat"><b id="s-spent">—</b><span>Spent today</span></div>
      <div class="stat"><b id="s-remaining">—</b><span>Daily left</span></div>
      <div class="stat"><b id="s-counts">—</b><span>OK / blocked</span></div>
    </div>
    <div class="btnrow">
      <button id="btn-freeze" class="danger" disabled>Freeze card</button>
      <button id="btn-unfreeze" class="ghost" disabled>Unfreeze</button>
      <button id="btn-topup" class="ghost" disabled>+50 sandbox top-up (mock)</button>
    </div>
  </section>

  <section>
    <h2>3. Agent tries to pay</h2>
    <div class="presets">
      <button data-preset="cloud">Cloud server bill<small>12 USDC · Hetzner · cloud</small></button>
      <button data-preset="ai">AI API credits<small>20 USDC · OpenAI · ai-tools</small></button>
      <button data-preset="gamble">Gambling site<small>15 USDC · BetSite · gambling</small></button>
      <button data-preset="big">Big purchase<small>80 USDC · CloudCo · cloud (over limit)</small></button>
      <button data-preset="shop">Random shopping<small>9 USDC · Marketplace · shopping</small></button>
      <button data-preset="fx">Wrong currency<small>10 IDR · Hetzner · cloud</small></button>
    </div>
    <div class="row">
      <div><label>Amount</label><input id="t-amount" type="number" value="12" min="0" step="0.01"></div>
      <div><label>Currency</label><input id="t-currency" value="USDC"></div>
    </div>
    <div class="row">
      <div><label>Merchant</label><input id="t-merchant" value="Hetzner"></div>
      <div><label>Category</label><input id="t-category" value="cloud"></div>
    </div>
    <div class="btnrow">
      <button id="btn-pay" disabled>Agent: attempt payment</button>
      <button id="btn-consent" class="ghost" disabled>Owner: approve and retry (consent)</button>
    </div>
    <div id="verdict" role="status"></div>
  </section>

  <section>
    <h2>4. Audit log: every attempt, nothing hidden</h2>
    <div style="overflow:auto;max-height:420px">
    <table><thead><tr><th>#</th><th>Attempt</th><th>Verdict</th><th>Balance after</th></tr></thead>
    <tbody id="audit-body"><tr><td colspan="4" class="muted">Create a card to start. Every approval, block, freeze and policy change lands here.</td></tr></tbody></table>
    </div>
    <p class="muted">This log is the trust story: an owner can hand an agent a card and later
    prove exactly what it tried, what was stopped, and why.</p>
  </section>
</main>
<footer>
  AgentSpend Guard, Vibed $25K Hackathon concept (Cards track). Policy engine: policy.mjs,
  covered by node --test (see README for the exact count). Roadmap: wire the same verdicts
  to the Vibed white-label Cards API sandbox, then a real-user pilot. AI-assisted build,
  disclosed. No token, no fee, no deposit in this demo.
</footer>

<script type="module">
import { createCard, pay, freezeCard, unfreezeCard, topUpSandbox } from './policy.mjs';
var $ = function (id) { return document.getElementById(id); };
var card = null;
function fmt(n) { return card ? n.toFixed(2) + ' ' + card.currency : '—'; }
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

function render(verdict) {
  if (!card) return;
  $('card-name').textContent = card.name;
  $('card-status').textContent = card.status === 'frozen' ? 'FROZEN' : 'ACTIVE · SANDBOX';
  $('card-status').className = 'pill ' + (card.status === 'frozen' ? 'off' : 'on');
  $('card-visual').classList.toggle('frozen', card.status === 'frozen');
  $('s-balance').textContent = fmt(card.balance);
  $('s-spent').textContent = fmt(card.spentToday);
  $('s-remaining').textContent = fmt(Math.max(0, card.dailyLimit - card.spentToday));
  var pays = card.audit.filter(function (a) { return a.type === 'payment'; });
  var ok = pays.filter(function (a) { return a.verdict === 'approved'; }).length;
  $('s-counts').textContent = ok + ' / ' + (pays.length - ok);
  $('btn-freeze').disabled = card.status === 'frozen';
  $('btn-unfreeze').disabled = card.status !== 'frozen';
  $('btn-topup').disabled = false;
  $('btn-pay').disabled = false;
  $('btn-consent').disabled = !(verdict && verdict.code === 'consent_required');
  $('audit-body').innerHTML = card.audit.slice().reverse().map(function (a) {
    var attempt = a.type === 'payment'
      ? a.amount + ' ' + a.currency + ' · ' + esc(a.merchant) + ' · ' + esc(a.category) + (a.humanApproved ? ' · owner-approved' : '')
      : a.type.replaceAll('_', ' ');
    var color = a.verdict === 'approved' ? 'var(--accent)'
      : a.verdict.indexOf('consent') === 0 ? 'var(--warn)'
      : a.verdict.indexOf('info') === 0 ? 'var(--muted)' : 'var(--bad)';
    return '<tr><td>' + a.seq + '</td><td>' + attempt + '</td><td style="color:' + color + '">'
      + esc(a.verdict) + '</td><td>' + (a.balanceAfter !== undefined ? fmt(a.balanceAfter) : '—') + '</td></tr>';
  }).join('');
}

function showVerdict(v, label) {
  var box = $('verdict');
  box.className = v.verdict === 'approved' ? 'ok' : v.code === 'consent_required' ? 'consent' : 'block';
  box.style.display = 'block';
  box.innerHTML = '<b>' + esc(label) + ': ' + esc(v.verdict) + '</b><br>' + (
    v.verdict === 'approved'
      ? 'Approved by policy. Balance ' + fmt(v.balance) + ', spent today ' + fmt(v.spentToday)
        + ', daily budget left ' + fmt(v.remainingDaily) + '.'
      : v.code === 'consent_required'
        ? 'Over the per-transaction limit. The agent cannot proceed alone. The owner can approve and retry with the consent button.'
        : 'Stopped by policy before any money moved. The attempt is in the audit log.');
  render(v);
}

function makeCard() {
  var cats = Array.from(document.querySelectorAll('#f-cats input:checked')).map(function (i) { return i.value; });
  var merchants = $('f-merchants').value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  card = createCard({
    name: $('f-name').value || 'Agent card',
    perTxLimit: Number($('f-limit').value),
    dailyLimit: Number($('f-daily').value),
    balance: Number($('f-balance').value),
    currency: $('f-currency').value,
    allow: cats.length ? cats : ['semua'],
    merchantAllowlist: merchants
  });
  $('verdict').className = ''; $('verdict').style.display = 'none';
  render();
  return card;
}

function attempt(p, humanApproved) {
  if (!card) makeCard();
  var v = pay(card, { amount: p.amount, merchant: p.merchant, category: p.category,
                      currency: p.currency, humanApproved: !!humanApproved });
  showVerdict(v, humanApproved ? 'Owner-approved retry' : 'Agent to ' + p.merchant);
  return v;
}

var PRESETS = {
  cloud:  { amount: 12, merchant: 'Hetzner', category: 'cloud', currency: 'USDC' },
  ai:     { amount: 20, merchant: 'OpenAI', category: 'ai-tools', currency: 'USDC' },
  gamble: { amount: 15, merchant: 'BetSite', category: 'gambling', currency: 'USDC' },
  big:    { amount: 80, merchant: 'CloudCo', category: 'cloud', currency: 'USDC' },
  shop:   { amount: 9, merchant: 'Marketplace', category: 'shopping', currency: 'USDC' },
  fx:     { amount: 10, merchant: 'Hetzner', category: 'cloud', currency: 'IDR' }
};

$('btn-create').onclick = function () { makeCard(); };
document.querySelectorAll('[data-preset]').forEach(function (b) {
  b.onclick = function () {
    var p = PRESETS[b.dataset.preset];
    $('t-amount').value = p.amount; $('t-merchant').value = p.merchant;
    $('t-category').value = p.category; $('t-currency').value = p.currency;
    attempt(p);
  };
});
function formTx() {
  return { amount: Number($('t-amount').value), merchant: $('t-merchant').value,
           category: $('t-category').value, currency: $('t-currency').value };
}
$('btn-pay').onclick = function () { attempt(formTx()); };
$('btn-consent').onclick = function () { attempt(formTx(), true); };
$('btn-freeze').onclick = function () { freezeCard(card); render(); };
$('btn-unfreeze').onclick = function () { unfreezeCard(card); render(); };
$('btn-topup').onclick = function () { topUpSandbox(card, 50); render(); };

$('btn-demo').onclick = async function () {
  $('f-limit').value = 25; $('f-daily').value = 120; $('f-balance').value = 200;
  $('f-currency').value = 'USDC'; $('f-merchants').value = '';
  document.querySelectorAll('#f-cats input').forEach(function (i) {
    i.checked = ['cloud', 'ai-tools'].indexOf(i.value) >= 0;
  });
  makeCard();
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var steps = [
    function () { attempt(PRESETS.cloud); },
    function () { attempt(PRESETS.ai); },
    function () { attempt(PRESETS.gamble); },
    function () { attempt(PRESETS.big); },
    function () { attempt(PRESETS.big, true); },
    function () { attempt({ amount: 20, merchant: 'Hetzner', category: 'cloud', currency: 'USDC' }); },
    function () { freezeCard(card); render(); },
    function () { attempt(PRESETS.cloud); }
  ];
  for (var i = 0; i < steps.length; i++) { steps[i](); await wait(1100); }
};
</script>
</body>
</html>`;
}

export function createDemoServer() {
  return createServer(async (req, res) => {
    try {
      if (req.url === '/' || req.url === '/index.html') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(renderPage());
      } else if (req.url === '/policy.mjs') {
        const body = await readFile(join(here, 'policy.mjs'), 'utf8');
        res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
        res.end(body);
      } else if (req.url === '/health') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, mode: 'sandbox-mock' }));
      } else {
        res.writeHead(404, { 'content-type': 'text/plain' });
        res.end('not found');
      }
    } catch (err) {
      res.writeHead(500, { 'content-type': 'text/plain' });
      res.end('demo server error');
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createDemoServer().listen(PORT, () => {
    console.log(`AgentSpend Guard sandbox demo: http://localhost:${PORT} (mock, no real money)`);
  });
}
