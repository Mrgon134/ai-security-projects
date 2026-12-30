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
<title>AgentSpend Guard — Policy-Controlled Cards for AI Agents</title>
<style>
  :root{--bg:#07090d;--panel:#0e1116;--panel2:#12161e;--line:#1e242e;--line2:#2a323f;
    --text:#f2f4f7;--muted:#98a2b3;--faint:#667085;--accent:#34d399;--accent-ink:#052e22;
    --warn:#f5b544;--bad:#f97066;--radius:16px}
  *{box-sizing:border-box}
  html{scroll-behavior:smooth}
  body{margin:0;color:var(--text);background:var(--bg);
    font-family:"Avenir Next","Segoe UI Variable Text","Trebuchet MS",ui-sans-system,system-ui,sans-serif;
    -webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
  body::before{content:"";position:fixed;inset:0;pointer-events:none;
    background:radial-gradient(720px 360px at 78% -120px,rgba(52,211,153,.14),transparent 65%),
               radial-gradient(560px 300px at 8% -80px,rgba(56,189,248,.07),transparent 60%)}
  .wrap{max-width:1120px;margin:0 auto;padding:0 24px;position:relative}
  /* nav */
  nav{display:flex;align-items:center;justify-content:space-between;padding:20px 0}
  .logo{display:flex;align-items:center;gap:10px;white-space:nowrap;font-weight:650;font-size:16px;letter-spacing:-.01em}
  .logo-mark{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;
    background:linear-gradient(145deg,#34d399,#0d9488);color:#04241b;flex:none}
  .nav-right{display:flex;align-items:center;gap:10px}
  .pill{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;
    font-size:11px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;white-space:nowrap}
  .pill .dot{width:6px;height:6px;border-radius:50%;background:currentColor}
  .pill.sandbox{color:var(--warn);border:1px solid rgba(245,181,68,.35);background:rgba(245,181,68,.07)}
  .pill.on{color:var(--accent);background:rgba(52,211,153,.14)}
  .pill.off{color:#fff;background:rgba(249,112,102,.85)}
  .pill.idle{color:#d0d5dd;background:rgba(255,255,255,.14)}
  /* hero */
  .hero{display:grid;grid-template-columns:1.05fr .95fr;gap:48px;align-items:center;padding:40px 0 48px}
  .eyebrow{font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);margin:0 0 16px}
  h1{margin:0;font-size:clamp(38px,5.4vw,58px);line-height:1.02;letter-spacing:-.035em;font-weight:800;font-family:"Avenir Next","Segoe UI Variable Display","Trebuchet MS",ui-sans-system,sans-serif}
  h1 em{font-style:normal;color:var(--accent)}
  .lede{margin:20px 0 0;font-size:17px;line-height:1.6;color:var(--muted);max-width:520px}
  .lede b{color:var(--text);font-weight:600}
  .hero-cta{display:flex;flex-wrap:wrap;gap:12px;margin-top:32px}
  .hero-note{margin-top:16px;font-size:13px;color:var(--faint);line-height:1.55;max-width:500px}
  .proof{display:flex;gap:32px;margin-top:36px;padding-top:24px;border-top:1px solid var(--line)}
  .proof b{display:block;font-size:20px;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
  .proof span{font-size:12px;color:var(--faint)}
  /* the card */
  .card-scene{perspective:1200px}
  .card{position:relative;aspect-ratio:1.586;border-radius:20px;padding:26px 28px;color:#fff;
    display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;
    background:
      radial-gradient(420px 240px at 88% -10%,rgba(94,234,212,.5),transparent 60%),
      radial-gradient(380px 260px at -10% 115%,rgba(13,148,136,.55),transparent 60%),
      linear-gradient(130deg,#0b3d2e 0%,#06231c 45%,#04120e 100%);
    border:1px solid rgba(94,234,212,.25);
    box-shadow:0 32px 64px -24px rgba(0,0,0,.75),0 12px 28px -12px rgba(4,36,27,.8),
               inset 0 1px 0 rgba(255,255,255,.14);
    transform:rotateY(-6deg) rotateX(3deg);transition:transform .5s ease,filter .4s ease}
  .card:hover{transform:rotateY(-2deg) rotateX(1deg)}
  .card::after{content:"";position:absolute;inset:0;
    background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.09) 45%,transparent 60%)}
  .card.frozen{filter:grayscale(.9) brightness(.72)}
  .card-top,.card-mid,.card-bottom{position:relative;z-index:1}
  .card-top{display:flex;justify-content:space-between;align-items:flex-start}
  .card-brand{font-weight:700;letter-spacing:.16em;font-size:13px}
  .card-brand small{display:block;margin-top:4px;font-weight:500;letter-spacing:.08em;
    font-size:10px;color:rgba(255,255,255,.55);text-transform:uppercase}
  .card-mid{display:flex;align-items:center;gap:16px}
  .chip{width:44px;height:33px;border-radius:7px;flex:none;position:relative;
    background:linear-gradient(145deg,#f6d365,#d4a017 55%,#a87c0a);
    box-shadow:inset 0 0 0 1px rgba(0,0,0,.25)}
  .chip::before,.chip::after{content:"";position:absolute;background:rgba(0,0,0,.28)}
  .chip::before{left:0;right:0;top:50%;height:1px}
  .chip::after{top:0;bottom:0;left:50%;width:1px}
  .contactless{color:rgba(255,255,255,.75)}
  .card-num{font-size:clamp(19px,2.6vw,25px);letter-spacing:.16em;font-weight:550;
    font-variant-numeric:tabular-nums;text-shadow:0 1px 2px rgba(0,0,0,.4)}
  .card-bottom{display:flex;justify-content:space-between;align-items:flex-end;gap:16px}
  .card-field span{display:block;font-size:9px;letter-spacing:.14em;text-transform:uppercase;
    color:rgba(255,255,255,.5);margin-bottom:4px}
  .card-field b{font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase}
  .frozen-stamp{position:absolute;inset:0;z-index:2;display:none;place-items:center;
    font-size:30px;font-weight:800;letter-spacing:.3em;color:rgba(255,255,255,.9);
    text-shadow:0 2px 18px rgba(0,0,0,.6)}
  .card.frozen .frozen-stamp{display:grid}
  .stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:16px}
  .stat{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px 14px}
  .stat b{display:block;font-size:16px;letter-spacing:-.01em;font-variant-numeric:tabular-nums;white-space:nowrap}
  .stat span{display:block;margin-top:3px;font-size:10px;font-weight:650;letter-spacing:.1em;
    text-transform:uppercase;color:var(--faint)}
  .card-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
  /* sections */
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;padding-bottom:16px}
  section{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:24px}
  .step{display:flex;align-items:baseline;gap:10px;margin:0 0 4px}
  .step-num{font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent)}
  h2{margin:0;font-size:18px;letter-spacing:-.015em;font-weight:650}
  .section-sub{margin:6px 0 8px;font-size:13.5px;line-height:1.55;color:var(--muted)}
  label{display:block;font-size:11px;font-weight:650;letter-spacing:.08em;text-transform:uppercase;
    color:var(--faint);margin:16px 0 6px}
  input,select{width:100%;padding:10px 12px;border-radius:10px;border:1px solid var(--line);
    background:var(--panel2);color:var(--text);font-size:15px;outline:none;transition:border-color .15s}
  input:focus,select:focus{border-color:var(--accent)}
  .row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
  .checks{display:flex;flex-wrap:wrap;gap:8px;margin-top:2px}
  .checks label{display:inline-flex;gap:7px;align-items:center;margin:0;padding:7px 12px;
    border:1px solid var(--line);border-radius:999px;color:var(--muted);cursor:pointer;
    font-size:13px;font-weight:550;letter-spacing:0;text-transform:none;transition:all .15s}
  .checks label:has(input:checked){color:var(--accent);border-color:rgba(52,211,153,.5);
    background:rgba(52,211,153,.08)}
  .checks input{width:auto;accent-color:var(--accent)}
  .forbidden{margin-top:10px;font-size:12.5px;color:var(--faint)}
  .forbidden b{color:var(--bad);font-weight:600}
  button{cursor:pointer;border:0;border-radius:10px;padding:11px 18px;font-size:14px;font-weight:650;
    font-family:inherit;transition:transform .1s,opacity .15s,background .15s}
  button:active{transform:translateY(1px)}
  button.primary{background:var(--accent);color:var(--accent-ink)}
  button.primary:hover{background:#4be0ac}
  button.ghost{background:transparent;color:var(--text);border:1px solid var(--line2)}
  button.ghost:hover{border-color:var(--faint)}
  button.danger{background:rgba(249,112,102,.12);color:var(--bad);border:1px solid rgba(249,112,102,.4)}
  button:disabled{opacity:.38;cursor:not-allowed;transform:none}
  .btnrow{display:flex;flex-wrap:wrap;gap:8px;margin-top:20px}
  .presets{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:16px}
  .presets button{text-align:left;background:var(--panel2);color:var(--text);
    border:1px solid var(--line);font-weight:600;padding:12px 14px}
  .presets button:hover{border-color:var(--line2)}
  .presets small{display:block;color:var(--faint);margin-top:3px;font-weight:500;
    font-variant-numeric:tabular-nums}
  #verdict{margin-top:16px;padding:14px 16px;border-radius:12px;display:none;line-height:1.55;font-size:14px}
  #verdict .v-title{display:flex;align-items:center;gap:8px;font-weight:700;margin-bottom:4px}
  #verdict .v-dot{width:8px;height:8px;border-radius:50%;background:currentColor;flex:none}
  #verdict.ok{display:block;background:rgba(52,211,153,.08);border:1px solid rgba(52,211,153,.45)}
  #verdict.ok .v-title{color:var(--accent)}
  #verdict.consent{display:block;background:rgba(245,181,68,.08);border:1px solid rgba(245,181,68,.45)}
  #verdict.consent .v-title{color:var(--warn)}
  #verdict.block{display:block;background:rgba(249,112,102,.08);border:1px solid rgba(249,112,102,.45)}
  #verdict.block .v-title{color:var(--bad)}
  /* audit */
  .audit{grid-column:1/-1}
  .table-wrap{overflow:auto;max-height:400px;margin-top:12px;border:1px solid var(--line);border-radius:12px}
  table{width:100%;border-collapse:collapse;font-size:13.5px}
  th{position:sticky;top:0;background:var(--panel2);text-align:left;padding:10px 14px;
    font-size:10.5px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--faint)}
  td{padding:11px 14px;border-top:1px solid var(--line);vertical-align:middle}
  td.num,th.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
  td.seq{color:var(--faint);font-variant-numeric:tabular-nums;width:44px}
  .chip-verdict{display:inline-block;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:650;white-space:nowrap}
  .chip-verdict.ok{color:var(--accent);background:rgba(52,211,153,.1)}
  .chip-verdict.consent{color:var(--warn);background:rgba(245,181,68,.1)}
  .chip-verdict.block{color:var(--bad);background:rgba(249,112,102,.1)}
  .chip-verdict.info{color:var(--muted);background:rgba(255,255,255,.06)}
  .muted{color:var(--muted);font-size:13.5px;line-height:1.6}
  footer{padding:8px 0 48px;color:var(--faint);font-size:13px;line-height:1.65;
    display:flex;justify-content:space-between;gap:24px;flex-wrap:wrap}
  @media(max-width:920px){
    .hero{grid-template-columns:1fr;gap:36px;padding:24px 0 40px}
    h1{font-size:40px}.grid{grid-template-columns:1fr}
  }
  @media(max-width:560px){
    .wrap{padding:0 16px}h1{font-size:34px}.lede{font-size:16px}
    .stats{grid-template-columns:1fr 1fr}.presets{grid-template-columns:1fr}
    .row{grid-template-columns:1fr 1fr}.proof{gap:20px}section{padding:20px}
    .card{transform:none;padding:22px}
  }

  /* ===== v3: glass, motion, hover (modern-web-design + motion-microinteraction skills) ===== */
  :root{--glass:rgba(13,18,26,.66);--glass-line:rgba(255,255,255,.09);
    --ease-out:cubic-bezier(.16,1,.3,1);--ease-pop:cubic-bezier(.2,.9,.25,1.25);
    --mono:ui-monospace,"SF Mono","Cascadia Mono","JetBrains Mono",Consolas,monospace}
  body::after{content:"";position:fixed;inset:0;pointer-events:none;opacity:.5;
    background:radial-gradient(900px 480px at 85% 110%,rgba(52,211,153,.08),transparent 60%),
               radial-gradient(700px 420px at -10% 55%,rgba(56,189,248,.05),transparent 60%)}
  nav{position:sticky;top:12px;z-index:20;margin-top:12px;padding:12px 16px;border-radius:16px;
    background:var(--glass);border:1px solid var(--glass-line);
    backdrop-filter:blur(16px) saturate(150%);-webkit-backdrop-filter:blur(16px) saturate(150%);
    box-shadow:0 18px 40px -24px rgba(0,0,0,.8),inset 0 1px 0 rgba(255,255,255,.08)}
  section,.stat{background:linear-gradient(165deg,rgba(255,255,255,.045),rgba(255,255,255,.012) 55%),var(--glass);
    border:1px solid var(--glass-line);
    backdrop-filter:blur(14px) saturate(140%);-webkit-backdrop-filter:blur(14px) saturate(140%);
    box-shadow:0 24px 48px -32px rgba(0,0,0,.85),inset 0 1px 0 rgba(255,255,255,.06)}
  @supports not (backdrop-filter:blur(1px)){nav,section,.stat{background:rgba(13,18,26,.94)}}
  .eyebrow,.step-num,label,.stat span,.card-field span,th{font-family:var(--mono)}
  .card-num,.proof b,.stat b{font-family:var(--mono);letter-spacing:.02em}
  .card-num{letter-spacing:.14em}
  /* entrance choreography */
  @keyframes rise{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
  @keyframes card-in{from{opacity:0;transform:rotateY(-16deg) rotateX(7deg) translateY(26px)}
    to{opacity:1;transform:rotateY(-6deg) rotateX(3deg)}}
  @keyframes sheen{from{transform:translateX(-130%) skewX(-18deg)}to{transform:translateX(240%) skewX(-18deg)}}
  @keyframes floaty{0%,100%{margin-top:0}50%{margin-top:-7px}}
  .hero>div:first-child>*{animation:rise .7s var(--ease-out) both}
  .hero>div:first-child>*:nth-child(2){animation-delay:.07s}
  .hero>div:first-child>*:nth-child(3){animation-delay:.14s}
  .hero>div:first-child>*:nth-child(4){animation-delay:.21s}
  .hero>div:first-child>*:nth-child(5){animation-delay:.28s}
  .hero>div:first-child>*:nth-child(6){animation-delay:.35s}
  .card-scene{animation:floaty 7s ease-in-out 1.2s infinite}
  .card{animation:card-in .9s var(--ease-out) .15s both;transform-style:preserve-3d;will-change:transform}
  .card::after{width:55%;animation:sheen 5.5s ease-in-out 1.6s infinite}
  .stats,.card-actions{animation:rise .7s var(--ease-out) .45s both}
  .grid section{animation:rise .7s var(--ease-out) both}
  .grid section:nth-child(2){animation-delay:.1s}.grid section:nth-child(3){animation-delay:.2s}
  /* hover / micro-interaction */
  button{position:relative;overflow:hidden;
    transition:transform .18s var(--ease-out),box-shadow .25s ease,background .18s,border-color .18s,opacity .15s}
  button:not(:disabled):hover{transform:translateY(-2px)}
  button.primary:not(:disabled):hover{box-shadow:0 12px 32px -10px rgba(52,211,153,.55)}
  button.primary::after{content:"";position:absolute;top:0;bottom:0;width:45%;
    background:linear-gradient(100deg,transparent,rgba(255,255,255,.45),transparent);
    transform:translateX(-160%) skewX(-18deg);transition:transform .6s ease}
  button.primary:not(:disabled):hover::after{transform:translateX(280%) skewX(-18deg)}
  button.ghost:not(:disabled):hover{box-shadow:0 10px 26px -14px rgba(255,255,255,.35)}
  button.danger:not(:disabled):hover{box-shadow:0 10px 26px -12px rgba(249,112,102,.6)}
  button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
  .presets button{transition:transform .18s var(--ease-out),border-color .18s,background .18s,box-shadow .25s}
  .presets button:hover{transform:translateY(-2px);border-color:rgba(52,211,153,.45);
    background:linear-gradient(160deg,rgba(52,211,153,.09),rgba(255,255,255,.02));
    box-shadow:0 14px 30px -18px rgba(52,211,153,.5)}
  .presets button:active{transform:translateY(0) scale(.99)}
  .checks label{transition:transform .15s var(--ease-out),border-color .15s,background .15s,color .15s}
  .checks label:hover{transform:translateY(-1px);border-color:var(--line2)}
  input,select{transition:border-color .18s,box-shadow .25s,background .18s}
  input:focus,select:focus{box-shadow:0 0 0 3px rgba(52,211,153,.18)}
  .stat{transition:transform .2s var(--ease-out),border-color .2s}
  .stat:hover{transform:translateY(-2px);border-color:rgba(255,255,255,.16)}
  /* verdict motion */
  @keyframes verdict-in{from{opacity:0;transform:translateY(8px) scale(.985)}to{opacity:1;transform:none}}
  @keyframes shake{0%,100%{transform:none}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
  @keyframes pulse-dot{0%,100%{box-shadow:0 0 0 0 rgba(245,181,68,.55)}50%{box-shadow:0 0 0 7px rgba(245,181,68,0)}}
  #verdict.ok,#verdict.consent,#verdict.block{animation:verdict-in .38s var(--ease-pop) both}
  #verdict.block{animation:verdict-in .38s var(--ease-pop) both,shake .3s ease .38s 2}
  #verdict.consent .v-dot{animation:pulse-dot 1.6s ease-in-out infinite}
  /* audit row entrance */
  @keyframes row-in{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}
  #audit-body tr:first-child{animation:row-in .45s var(--ease-out) both}
  tbody tr{transition:background .15s}tbody tr:hover{background:rgba(255,255,255,.025)}
  /* freeze stamp slam */
  @keyframes stamp{0%{opacity:0;transform:scale(1.7) rotate(-7deg)}
    60%{opacity:1;transform:scale(.94) rotate(-4deg)}100%{opacity:1;transform:scale(1) rotate(-4deg)}}
  .card.frozen .frozen-stamp{animation:stamp .45s var(--ease-pop) both;
    border:3px solid rgba(255,255,255,.75);border-radius:12px;padding:10px 26px 10px 34px;
    inset:auto;top:50%;left:50%;translate:-50% -50%;background:rgba(0,0,0,.28);
    backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px)}
  /* reduced motion: spatial motion off, states still complete */
  @media(max-width:560px){nav{padding:10px 12px}.logo{font-size:14px}.pill.sandbox{font-size:9.5px;padding:4px 8px}}
  @media (prefers-reduced-motion:reduce){
    *,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;
      transition-duration:.01ms!important;scroll-behavior:auto!important}
    .card{transform:none}.card-scene{animation:none}
    button:not(:disabled):hover,.presets button:hover,.stat:hover{transform:none}
  }
</style>
</head>
<body>
<div class="wrap">
<nav>
  <div class="logo">
    <span class="logo-mark"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg></span>
    AgentSpend Guard
  </div>
  <div class="nav-right">
    <span class="pill sandbox"><span class="dot"></span>Sandbox / Mock demo</span>
  </div>
</nav>

<header class="hero">
  <div>
    <p class="eyebrow">Policy-controlled cards for AI agents</p>
    <h1>Give your agent a card it <em>cannot abuse.</em></h1>
    <p class="lede">The owner sets the rules once. Every payment the agent attempts is
    <b>approved</b>, <b>blocked</b>, or <b>held for human consent</b> — before any money
    moves, with a full audit log. The agent never sees the card number.</p>
    <div class="hero-cta">
      <button id="btn-demo" class="primary">Run the 60-second demo</button>
      <button id="btn-create" class="ghost">Create a sandbox card</button>
    </div>
    <p class="hero-note">SANDBOX / MOCK DEMO. No real money, no real card numbers, no deposit.
    This page runs the open policy engine locally in your browser; it does not call the Vibed API yet.
    That wiring happens with sandbox keys. Nothing here is a live card product.</p>
    <div class="proof">
      <div><b>54</b><span>tests green</span></div>
      <div><b>3</b><span>verdicts, always</span></div>
      <div><b>0</b><span>card numbers exposed</span></div>
    </div>
  </div>
  <div>
    <div class="card-scene">
      <div class="card" id="card-visual">
        <div class="frozen-stamp">FROZEN</div>
        <div class="card-top">
          <div class="card-brand">AGENTSPEND<small>Guard · Virtual</small></div>
          <span class="pill idle" id="card-status">No card yet</span>
        </div>
        <div class="card-mid">
          <div class="chip"></div>
          <svg class="contactless" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 8.5a5 5 0 0 1 0 7"/><path d="M9.5 6a9 9 0 0 1 0 12"/><path d="M13 3.5a13 13 0 0 1 0 17"/></svg>
        </div>
        <div>
          <div class="card-num">••••&nbsp;&nbsp;••••&nbsp;&nbsp;••••&nbsp;&nbsp;4242</div>
          <div class="card-bottom" style="margin-top:16px">
            <div class="card-field"><span>Card holder</span><b id="card-name">—</b></div>
            <div class="card-field"><span>Expires</span><b>12 / 29</b></div>
            <div class="card-field"><span>Mode</span><b>Sandbox</b></div>
          </div>
        </div>
      </div>
    </div>
    <div class="stats">
      <div class="stat"><b id="s-balance">—</b><span>Balance</span></div>
      <div class="stat"><b id="s-spent">—</b><span>Spent today</span></div>
      <div class="stat"><b id="s-remaining">—</b><span>Daily left</span></div>
      <div class="stat"><b id="s-counts">—</b><span>OK / blocked</span></div>
    </div>
    <div class="card-actions">
      <button id="btn-freeze" class="danger" disabled>Freeze card</button>
      <button id="btn-unfreeze" class="ghost" disabled>Unfreeze</button>
      <button id="btn-topup" class="ghost" disabled>+50 sandbox top-up</button>
    </div>
  </div>
</header>

<main class="grid">
  <section>
    <p class="step"><span class="step-num">01</span></p>
    <h2>Owner sets the policy</h2>
    <p class="section-sub">Limits, categories, merchants. Forbidden categories can never be
    overridden — not by the agent, not by consent.</p>
    <label>Card name (the agent)</label>
    <input id="f-name" value="Shopping agent">
    <div class="row">
      <div><label>Per-transaction limit</label><input id="f-limit" type="number" value="25" min="1"></div>
      <div><label>Daily limit</label><input id="f-daily" type="number" value="60" min="1"></div>
    </div>
    <div class="row">
      <div><label>Sandbox balance</label><input id="f-balance" type="number" value="200" min="0"></div>
      <div><label>Currency</label>
        <select id="f-currency"><option>USDC</option><option>USD</option><option>IDR</option></select></div>
    </div>
    <label>Allowed categories</label>
    <div class="checks" id="f-cats">
      <label><input type="checkbox" value="cloud" checked> cloud</label>
      <label><input type="checkbox" value="ai-tools" checked> ai-tools</label>
      <label><input type="checkbox" value="saas"> saas</label>
      <label><input type="checkbox" value="shopping"> shopping</label>
      <label><input type="checkbox" value="food"> food</label>
      <label><input type="checkbox" value="travel"> travel</label>
    </div>
    <p class="forbidden">Always forbidden: <b>gambling · adult · cash-advance</b></p>
    <label>Merchant allowlist</label>
    <input id="f-merchants" placeholder="Optional, e.g. Hetzner, OpenAI">
  </section>

  <section>
    <p class="step"><span class="step-num">02</span></p>
    <h2>Agent tries to pay</h2>
    <p class="section-sub">Fire an attempt. Policy answers first — the issuer only ever
    sees approved payments.</p>
    <div class="presets">
      <button data-preset="cloud">Cloud server bill<small>12 USDC · Hetzner · cloud</small></button>
      <button data-preset="ai">AI API credits<small>20 USDC · OpenAI · ai-tools</small></button>
      <button data-preset="gamble">Gambling site<small>15 USDC · BetSite · gambling</small></button>
      <button data-preset="big">Big purchase<small>80 USDC · CloudCo · over limit</small></button>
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
      <button id="btn-pay" class="primary" disabled>Attempt payment</button>
      <button id="btn-consent" class="ghost" disabled>Owner: approve &amp; retry</button>
    </div>
    <div id="verdict" role="status"></div>
  </section>

  <section class="audit">
    <p class="step"><span class="step-num">03</span></p>
    <h2>Audit log — every attempt, nothing hidden</h2>
    <p class="section-sub">Hand an agent a card, then prove exactly what it tried,
    what was stopped, and why.</p>
    <div class="table-wrap">
    <table><thead><tr><th>#</th><th>Attempt</th><th>Verdict</th><th class="num">Balance after</th></tr></thead>
    <tbody id="audit-body"><tr><td colspan="4" class="muted">Create a card to start. Every approval, block, freeze and policy change lands here.</td></tr></tbody></table>
    </div>
  </section>
</main>

<footer>
  <span>AgentSpend Guard — Vibed $25K Hackathon, Cards API track. Applied as KartuAgen.
  Policy engine covered by <b>node --test</b>. AI-assisted build, disclosed.</span>
  <span>No token · no fee · no deposit in this demo</span>
</footer>
</div>

<script type="module">
import { createCard, pay, freezeCard, unfreezeCard, topUpSandbox } from './policy.mjs';
var $ = function (id) { return document.getElementById(id); };
var card = null;
function fmt(n) { return card ? n.toFixed(2) + ' ' + card.currency : '—'; }
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

function render(verdict) {
  if (!card) return;
  $('card-name').textContent = card.name;
  $('card-status').textContent = card.status === 'frozen' ? 'Frozen' : 'Active · Sandbox';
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
      ? '<b>' + a.amount + ' ' + a.currency + '</b> · ' + esc(a.merchant) + ' · ' + esc(a.category)
        + (a.humanApproved ? ' · owner-approved' : '')
      : a.type.replaceAll('_', ' ');
    var cls = a.verdict === 'approved' ? 'ok'
      : a.verdict.indexOf('consent') === 0 ? 'consent'
      : a.verdict.indexOf('info') === 0 ? 'info' : 'block';
    return '<tr><td class="seq">' + a.seq + '</td><td>' + attempt + '</td>'
      + '<td><span class="chip-verdict ' + cls + '">' + esc(a.verdict) + '</span></td>'
      + '<td class="num">' + (a.balanceAfter !== undefined ? fmt(a.balanceAfter) : '—') + '</td></tr>';
  }).join('');
}

function showVerdict(v, label) {
  var box = $('verdict');
  box.className = v.verdict === 'approved' ? 'ok' : v.code === 'consent_required' ? 'consent' : 'block';
  box.style.display = 'block'; box.style.animation = 'none'; void box.offsetWidth; box.style.animation = '';
  var title = v.verdict === 'approved' ? 'Approved by policy'
    : v.code === 'consent_required' ? 'Held for human consent' : 'Blocked by policy';
  box.innerHTML = '<div class="v-title"><span class="v-dot"></span>' + esc(label) + ' — ' + title + '</div>' + (
    v.verdict === 'approved'
      ? 'Balance ' + fmt(v.balance) + ' · spent today ' + fmt(v.spentToday)
        + ' · daily budget left ' + fmt(v.remainingDaily) + '.'
      : v.code === 'consent_required'
        ? 'Over the per-transaction limit. The agent cannot proceed alone — the owner approves and retries.'
        : 'Stopped before any money moved. The attempt is in the audit log.');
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
  document.querySelector('.grid').scrollIntoView({ behavior: 'smooth', block: 'start' });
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

// Card tilt follows pointer (max 6deg, lerped); off for touch and reduced-motion.
(function () {
  var el = $('card-visual');
  if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches
      || !matchMedia('(hover: hover)').matches) return;
  var tx = 3, ty = -6, cx = 3, cy = -6, raf = null;
  function loop() {
    cx += (tx - cx) * .12; cy += (ty - cy) * .12;
    el.style.transform = 'rotateY(' + cy.toFixed(2) + 'deg) rotateX(' + cx.toFixed(2) + 'deg)';
    if (Math.abs(tx - cx) > .05 || Math.abs(ty - cy) > .05) raf = requestAnimationFrame(loop);
    else raf = null;
  }
  el.parentElement.addEventListener('pointermove', function (e) {
    var r = el.getBoundingClientRect();
    ty = -6 + ((e.clientX - r.left) / r.width - .5) * 12;
    tx = 3 - ((e.clientY - r.top) / r.height - .5) * 10;
    if (!raf) raf = requestAnimationFrame(loop);
  });
  el.parentElement.addEventListener('pointerleave', function () {
    tx = 3; ty = -6; if (!raf) raf = requestAnimationFrame(loop);
  });
})();

if (new URLSearchParams(location.search).has('demo')) {
  document.getElementById('btn-demo').click();
}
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
