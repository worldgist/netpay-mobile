/** NetPay-branded ChatGPT Apps SDK widgets (inline HTML + skybridge). */

import { NETPAY_LOGO_DATA_URI } from "./netpay-logo.js";

const BRAND = "#FF7F00";
const BG = "#F8F9FC";
const CARD = "#FFFFFF";
const TEXT = "#1A2B4A";
const MUTED = "#666666";
function shell(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root { color-scheme: light; --brand:${BRAND}; --bg:${BG}; --card:${CARD}; --text:${TEXT}; --muted:${MUTED}; }
    * { box-sizing: border-box; }
    body { margin:0; font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: radial-gradient(900px 320px at 0% -10%, rgba(255,127,0,0.16), transparent 55%), var(--bg); color: var(--text); padding: 16px; }
    .brand { display:flex; align-items:center; gap:10px; margin-bottom:14px; }
    .brand-logo { width:32px; height:32px; border-radius:8px; object-fit:contain; background:#fff; }
    .brand-name { font-size:18px; font-weight:700; letter-spacing:-0.02em; color:#1A2B4A; }
    .panel { background: #FFF6EE; border: 1.5px solid var(--brand); border-radius: 28px; padding: 16px; }
    .label { color: var(--brand); font-size:12px; text-transform:uppercase; letter-spacing:0.06em; margin-bottom:4px; font-weight:700; }
    .value { font-size:22px; font-weight:700; color:#1A2B4A; }
    .row { display:flex; justify-content:space-between; gap:12px; padding:8px 0; border-bottom:1px solid rgba(255,127,0,0.18); }
    .row:last-child { border-bottom:none; }
    .muted { color: var(--muted); font-size:13px; }
    .status { display:inline-block; padding:4px 10px; border-radius:999px; font-size:12px; font-weight:600; background:#FFF6EE; color: var(--brand); }
    .status.ok { background:rgba(34,197,94,0.15); color:#15803d; }
    .status.fail { background:rgba(239,68,68,0.12); color:#b91c1c; }
    .status.pending { background:rgba(234,179,8,0.18); color:#a16207; }
    button { appearance:none; border:0; border-radius:32px; padding:14px 16px; font-weight:700; cursor:pointer; background: var(--brand); color:#fff; width:100%; margin-top:12px; }
    button.secondary { background: #fff; border:1.5px solid #E0E0E0; color:#1A2B4A; }
    .list-item { padding:12px 0; border-bottom:1px solid rgba(255,127,0,0.18); }
    .np-modal { position:fixed; inset:0; background:rgba(26,43,74,0.5); display:flex; align-items:flex-end; justify-content:center; padding:16px; z-index:80; }
    .np-modal[hidden] { display:none !important; }
    .np-sheet { background:#fff; border-radius:24px 24px 20px 20px; padding:24px 20px 20px; width:100%; max-width:380px; text-align:center; box-shadow:0 16px 48px rgba(26,43,74,0.22); }
    .np-icon { width:68px; height:68px; border-radius:50%; display:flex; align-items:center; justify-content:center; margin:0 auto 12px; font-size:34px; font-weight:800; line-height:1; }
    .np-icon.ok { background:rgba(34,197,94,0.16); color:#15803d; }
    .np-icon.fail { background:rgba(239,68,68,0.12); color:#b91c1c; }
    .np-sheet h2 { margin:0 0 8px; font-size:20px; color:#1A2B4A; }
    .np-sheet p { margin:0; color:#666; font-size:14px; line-height:1.45; }
    .np-sheet .amt { font-size:22px; font-weight:800; color:#1A2B4A; margin:10px 0 4px; }
  </style>
</head>
<body>
  <div class="brand"><img class="brand-logo" src="${NETPAY_LOGO_DATA_URI}" alt="NetPay logo" /><div class="brand-name">NetPay</div></div>
  ${body}
  <div id="npModal" class="np-modal" hidden role="dialog" aria-modal="true" aria-labelledby="npModalTitle"></div>
  <script>
    function npEsc(v) {
      return String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }
    window.__npHideModal = function() {
      const el = document.getElementById('npModal');
      if (!el) return;
      el.hidden = true;
      el.innerHTML = '';
    };
    window.__npShowModal = function(opts) {
      const el = document.getElementById('npModal');
      if (!el) return;
      const kind = opts && opts.kind === 'fail' ? 'fail' : 'ok';
      const icon = kind === 'ok' ? '✓' : '!';
      const title = npEsc((opts && opts.title) || (kind === 'ok' ? 'Transaction successful' : 'Incorrect PIN'));
      const message = npEsc((opts && opts.message) || '');
      const amount = opts && opts.amount ? npEsc(opts.amount) : '';
      const action = npEsc((opts && opts.action) || 'OK');
      el.innerHTML = '<div class="np-sheet">' +
        '<div class="np-icon ' + kind + '" aria-hidden="true">' + icon + '</div>' +
        '<h2 id="npModalTitle">' + title + '</h2>' +
        (amount ? '<div class="amt">' + amount + '</div>' : '') +
        (message ? '<p>' + message + '</p>' : '') +
        '<button type="button" id="npModalOk">' + action + '</button>' +
        '</div>';
      el.hidden = false;
      const btn = document.getElementById('npModalOk');
      if (btn) btn.onclick = function() {
        window.__npHideModal();
        if (typeof opts.onClose === 'function') opts.onClose();
      };
    };
    function readOutput() {
      try { return window.openai?.toolOutput || {}; } catch { return {}; }
    }
    function render() {
      const data = readOutput();
      const root = document.getElementById('root');
      if (!root || typeof window.__netpayRender !== 'function') return;
      window.__netpayRender(root, data);
    }
    window.addEventListener('openai:set_globals', render);
    document.addEventListener('DOMContentLoaded', render);
  </script>
</body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export const WIDGETS = {
  connect: {
    uri: "ui://widget/netpay-connect.html",
    name: "NetPay Connect",
    html: shell(
      "Connect NetPay",
      `<div class="panel" id="root"></div>
<script>
window.__netpayRender = (root, data) => {
  const connected = Boolean(data.connected);
  root.innerHTML = connected
    ? '<div class="label">Account</div><div class="value">Connected</div><p class="muted">Your NetPay wallet is linked to ChatGPT.</p>'
    : '<div class="label">Account</div><div class="value">Connect NetPay</div><p class="muted">Link NetPay to check your balance, view receipts, and prepare airtime, data, electricity, cable TV, education, or a transfer. Payments wait for your PIN.</p>';
};
</script>`,
    ),
  },
  balance: {
    uri: "ui://widget/netpay-balance.html",
    name: "Wallet Balance",
    html: shell(
      "NetPay Balance",
      `<div class="panel" id="root"></div>
<script>
window.__netpayRender = (root, data) => {
  const bal = Number(data.balance ?? data.wallet_balance ?? 0);
  const name = String(data.full_name || data.email || 'Wallet').replace(/[<>&]/g, '');
  root.innerHTML = '<div class="label">Available balance</div><div class="value">₦' + bal.toLocaleString('en-NG', { minimumFractionDigits: 2 }) + '</div><p class="muted">' + String(name) + '</p>';
};
</script>`,
    ),
  },
  confirmation: {
    uri: "ui://widget/netpay-confirmation.html",
    name: "Confirm Transaction",
    html: shell(
      "Confirm Payment",
      `<div class="panel" id="root"></div>
<style>
  .pin-error { color:#d32f2f; font-size:13px; margin-top:8px; min-height:18px; }
  .secure-note { margin-top:10px; color: var(--muted); font-size:12px; line-height:1.4; }
  .dots { display:flex; justify-content:center; gap:10px; margin:14px 0 10px; }
  .dot { width:14px; height:14px; border-radius:50%; border:2px solid #FF7F00; background:transparent; }
  .dot.filled { background:#FF7F00; }
  .keypad { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; margin-top:8px; }
  .keypad button { margin-top:0; padding:16px 0; font-size:20px; border-radius:16px; }
  .keypad button.ghost { background:#fff; color:#1A2B4A; border:1.5px solid #E0E0E0; }
</style>
<script>
function toHex(bytes) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}
function sha256HexFallback(message) {
  function rotr(n, x) { return (x >>> n) | (x << (32 - n)); }
  const k = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ];
  const msg = unescape(encodeURIComponent(message));
  const len = msg.length;
  const bitLenHi = Math.floor((len * 8) / 0x100000000);
  const bitLenLo = (len * 8) >>> 0;
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  for (let i = 0; i < len; i++) padded[i] = msg.charCodeAt(i) & 0xff;
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, bitLenHi, false);
  view.setUint32(padded.length - 4, bitLenLo, false);
  let h0=0x6a09e667,h1=0xbb67ae85,h2=0x3c6ef372,h3=0xa54ff53a,h4=0x510e527f,h5=0x9b05688c,h6=0x1f83d9ab,h7=0x5be0cd19;
  const w = new Uint32Array(64);
  for (let i = 0; i < padded.length; i += 64) {
    for (let t = 0; t < 16; t++) w[t] = view.getUint32(i + t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(7, w[t-15]) ^ rotr(18, w[t-15]) ^ (w[t-15] >>> 3);
      const s1 = rotr(17, w[t-2]) ^ rotr(19, w[t-2]) ^ (w[t-2] >>> 10);
      w[t] = (w[t-16] + s0 + w[t-7] + s1) >>> 0;
    }
    let a=h0,b=h1,c=h2,d=h3,e=h4,f=h5,g=h6,h=h7;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + k[t] + w[t]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h=g; g=f; f=e; e=(d + t1) >>> 0; d=c; c=b; b=a; a=(t1 + t2) >>> 0;
    }
    h0=(h0+a)>>>0; h1=(h1+b)>>>0; h2=(h2+c)>>>0; h3=(h3+d)>>>0;
    h4=(h4+e)>>>0; h5=(h5+f)>>>0; h6=(h6+g)>>>0; h7=(h7+h)>>>0;
  }
  const out = new Uint8Array(32);
  const hv = new DataView(out.buffer);
  hv.setUint32(0,h0); hv.setUint32(4,h1); hv.setUint32(8,h2); hv.setUint32(12,h3);
  hv.setUint32(16,h4); hv.setUint32(20,h5); hv.setUint32(24,h6); hv.setUint32(28,h7);
  return toHex(out);
}
async function sha256Hex(text) {
  const data = new TextEncoder().encode(String(text));
  try {
    if (globalThis.crypto && crypto.subtle && typeof crypto.subtle.digest === 'function') {
      const digest = await crypto.subtle.digest('SHA-256', data);
      return toHex(new Uint8Array(digest));
    }
  } catch (_) {}
  return sha256HexFallback(String(text));
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
async function waitForOpenAi(timeoutMs) {
  const deadline = Date.now() + (timeoutMs || 8000);
  while (Date.now() < deadline) {
    const o = window.openai;
    if (o && typeof o.callTool === 'function') return o;
    await sleep(40);
  }
  return window.openai || null;
}
async function expandCard() {
  const o = window.openai;
  if (!o || typeof o.requestDisplayMode !== 'function') return;
  try { await o.requestDisplayMode({ mode: 'expanded' }); } catch (_) {}
}
async function callConfirmTool(args) {
  const openai = await waitForOpenAi(8000);
  await expandCard();
  if (!openai || typeof openai.callTool !== 'function') {
    throw new Error('Stay in this ChatGPT card, expand it if it is collapsed, then tap your PIN again.');
  }
  try {
    return await openai.callTool('confirm_transaction', args);
  } catch (first) {
    try {
      return await openai.callTool({ name: 'confirm_transaction', arguments: args });
    } catch (_) {
      throw first;
    }
  }
}
function pickStatus(data) {
  const receipt = data && data.receipt ? data.receipt : {};
  return String(data.status || receipt.status || '').toUpperCase();
}
function isPinErrorPayload(data) {
  if (!data) return false;
  const code = String(data.code || '').toUpperCase();
  if (['INVALID_PIN', 'PIN_INVALID', 'INVALID_INPUT'].includes(code)) return true;
  const msg = String(data.error || data.message || '');
  return /incorrect pin|wrong pin|invalid pin/i.test(msg);
}
function showSuccessModal(data) {
  const receipt = (data && data.receipt) || data || {};
  const amount = receipt.amount_display || receipt.amountText || (data && data.amount_display) || '';
  window.__npShowModal({
    kind: 'ok',
    title: 'Transaction successful',
    amount: amount,
    message: (data && (data.message || receipt.message)) || 'Your payment completed. You can find it in Recent transactions.',
    action: 'Done',
  });
}
function showWrongPinModal(data) {
  const remaining = data && (data.attempts_remaining ?? data.attemptsRemaining);
  const code = String((data && data.code) || '').toUpperCase();
  const locked = code === 'ACCOUNT_SUSPENDED' || remaining === 0;
  const fallback = locked
    ? 'Too many incorrect PIN attempts. Your account is suspended.'
    : (typeof remaining === 'number'
      ? ('Incorrect PIN. You have ' + remaining + ' attempt' + (remaining === 1 ? '' : 's') + ' remaining.')
      : 'Incorrect PIN. Please try again.');
  window.__npShowModal({
    kind: 'fail',
    title: locked ? 'Account suspended' : 'Incorrect PIN',
    message: (data && (data.error || data.message)) || fallback,
    action: locked ? 'OK' : 'Try again',
  });
}
function isFinishedPayload(data) {
  if (!data || data.requires_pin || data.requires_pin_modal || data.requires_confirmation) return false;
  if (isPinErrorPayload(data)) return false;
  const st = pickStatus(data);
  if (['SUCCESS','SUCCESSFUL','COMPLETED','COMPLETE','PAID','FAILED','PENDING'].includes(st)) return true;
  return data.success === true || data.success === false;
}
function renderFinished(root, data) {
  const esc = (v) => String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const receipt = data.receipt || data;
  const st = pickStatus(data);
  const ok = data.success === true || ['SUCCESS','SUCCESSFUL','COMPLETED','COMPLETE','PAID'].includes(st);
  const pending = !ok && (st === 'PENDING' || st === 'PROCESSING');
  const badge = ok ? 'Successful' : pending ? 'Pending' : 'Failed';
  const cls = ok ? 'ok' : pending ? 'pending' : 'fail';
  const rows = Array.isArray(receipt.rows) ? receipt.rows
    : Array.isArray(receipt.summary_rows) ? receipt.summary_rows
    : Array.isArray(data.summary_rows) ? data.summary_rows
    : [];
  const htmlRows = rows.map((r) => '<div class="row"><span class="muted">' + esc(r.label) + '</span><span>' + esc(r.value) + '</span></div>').join('');
  const amount = receipt.amount_display || receipt.amountText || data.amount_display || '';
  root.dataset.mode = 'done';
  root.innerHTML = '<div class="label">Transaction</div><div class="value">' + esc(receipt.title || data.title || 'Transaction') + '</div>' +
    '<p><span class="status ' + cls + '">' + esc(badge) + '</span></p>' +
    (amount ? '<div class="value" style="margin-top:8px">' + esc(amount) + '</div>' : '') +
    htmlRows +
    (data.message || receipt.message ? '<p class="secure-note">' + esc(data.message || receipt.message) + '</p>' : '') +
    (ok ? '<p class="secure-note">This payment is complete. You can also find it in Recent transactions.</p>' : '');
  if (ok && root.dataset.shownSuccess !== '1') {
    root.dataset.shownSuccess = '1';
    showSuccessModal(data);
  }
}
window.__netpayRender = (root, data) => {
  const esc = (v) => String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  if (isPinErrorPayload(data) || (data && data.success === false && data.requires_pin)) {
    showWrongPinModal(data);
    if (root.dataset.mode === 'pin') return;
  }
  if (isFinishedPayload(data)) {
    renderFinished(root, data);
    return;
  }
  const confirmId = String(data.confirmation_id || '');
  if (root.dataset.mode === 'pin' && root.dataset.confirmId === confirmId) return;
  const rows = data.summary_rows || [];
  const htmlRows = rows.map(r => '<div class="row"><span class="muted">' + esc(r.label) + '</span><span>' + esc(r.value) + '</span></div>').join('');
  root.dataset.mode = 'pin';
  root.dataset.confirmId = confirmId;
  void expandCard();
  root.innerHTML = '<div class="label">Confirm</div><div class="value">' + esc(data.title || 'Confirm transaction') + '</div>' +
    htmlRows +
    '<p class="secure-note">Stay in ChatGPT. Tap your 4-digit NetPay PIN on this keypad to authorize. The PIN is hashed here and is never sent as digits.</p>' +
    '<div class="dots" id="pinDots" aria-hidden="true"></div>' +
    '<div class="pin-error" id="pinError" role="status"></div>' +
    '<div class="keypad" id="pinPad"></div>';

  let pin = '';
  let busy = false;
  const dots = document.getElementById('pinDots');
  const errorEl = document.getElementById('pinError');
  const pad = document.getElementById('pinPad');

  const paintDots = () => {
    if (!dots) return;
    dots.innerHTML = [0,1,2,3].map((i) => '<span class="dot' + (i < pin.length ? ' filled' : '') + '"></span>').join('');
  };
  const setError = (msg) => { if (errorEl) errorEl.textContent = msg || ''; };

  const submit = async () => {
    if (busy) return;
    if (!/^[0-9]{4}$/.test(pin)) {
      setError('Enter your 4-digit NetPay PIN.');
      return;
    }
    if (!confirmId) {
      setError('Missing confirmation. Ask ChatGPT to prepare the payment again.');
      return;
    }
    busy = true;
    setError('Authorizing…');
    try {
      const pinHash = await sha256Hex(pin);
      pin = '';
      paintDots();
      const result = await callConfirmTool({
        confirmation_id: confirmId,
        pin_hash: pinHash,
      });
      const payload = (result && (result.structuredContent || result.structured_content || result.result || result)) || (window.openai && window.openai.toolOutput) || {};
      if (isPinErrorPayload(payload) || payload.code === 'INVALID_PIN' || (payload.success === false && payload.requires_pin)) {
        showWrongPinModal(payload);
        setError('');
        return;
      }
      if (payload.isError || payload.success === false || payload.error) {
        const msg = payload.error || payload.message || 'PIN was not accepted. Try again.';
        if (/incorrect pin|wrong pin|invalid pin/i.test(String(msg))) {
          showWrongPinModal(payload);
          setError('');
          return;
        }
        setError(msg);
        return;
      }
      if (isFinishedPayload(payload) || payload.success === true || payload.status) {
        renderFinished(root, payload);
        return;
      }
      window.__npShowModal({
        kind: 'ok',
        title: 'Payment submitted',
        message: 'Your payment was sent. Check the receipt in this chat.',
        action: 'OK',
      });
    } catch (e) {
      const msg = (e && e.message) ? String(e.message) : 'PIN was not accepted. Try again.';
      if (/incorrect pin|wrong pin|invalid pin/i.test(msg)) {
        showWrongPinModal({ error: msg });
      } else {
        setError(msg);
      }
      pin = '';
      paintDots();
    } finally {
      busy = false;
    }
  };

  const press = (key) => {
    if (busy) return;
    setError('');
    if (key === 'del') {
      pin = pin.slice(0, -1);
      paintDots();
      return;
    }
    if (key === 'ok') {
      void submit();
      return;
    }
    if (/^[0-9]$/.test(key) && pin.length < 4) {
      pin += key;
      paintDots();
      if (pin.length === 4) void submit();
    }
  };

  if (pad) {
    const keys = ['1','2','3','4','5','6','7','8','9','del','0','ok'];
    pad.innerHTML = keys.map((key) => {
      const label = key === 'del' ? '⌫' : key === 'ok' ? 'OK' : key;
      const cls = (key === 'del' || key === 'ok') ? ' ghost' : '';
      return '<button type="button" class="' + cls.trim() + '" data-key="' + key + '">' + label + '</button>';
    }).join('');
    pad.onclick = (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest('button[data-key]') : null;
      if (!btn) return;
      press(btn.getAttribute('data-key'));
    };
  }
  paintDots();
};
</script>`,
    ),
  },
  receipt: {
    uri: "ui://widget/netpay-receipt.html",
    name: "Receipt",
    html: shell(
      "NetPay Receipt",
      `<div id="root"></div>
<style>
  .pdf-receipt { background:#fff; color:#1a2b4a; border-radius:12px; overflow:hidden; border:1px solid rgba(255,127,0,0.25); }
  .pdf-header { background:#FF7F00; color:#fff; padding:20px 16px; text-align:center; }
  .pdf-header .brand { font-size:18px; font-weight:800; letter-spacing:0.04em; }
  .pdf-header .sub { margin-top:4px; font-size:11px; letter-spacing:0.08em; text-transform:uppercase; opacity:0.95; }
  .pdf-header .ttl { margin-top:10px; font-size:17px; font-weight:700; }
  .pdf-body { padding:16px; }
  .pdf-amount { font-size:24px; font-weight:800; color:#1a2b4a; }
  .pdf-status { margin-top:6px; color:#FF7F00; font-size:12px; font-weight:700; text-transform:uppercase; }
  .pdf-row { display:flex; justify-content:space-between; gap:12px; padding:10px 0; border-bottom:1px solid #eee8e2; }
  .pdf-row .k { color:#FF7F00; font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; min-width:100px; }
  .pdf-row .v { text-align:right; font-size:13px; font-weight:600; word-break:break-word; color:#1a2b4a; white-space:pre-wrap; }
  .pdf-actions { display:grid; gap:8px; margin-top:12px; }
  .pdf-actions button { margin-top:0; }
  @media print {
    body { background:#fff !important; padding:0 !important; }
    .brand, .pdf-actions { display:none !important; }
    .pdf-receipt { border:none !important; border-radius:0 !important; }
  }
</style>
<script>
function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function openReceiptHtml(html, fileName) {
  if (!html) return;
  try {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    if (win) {
      const trigger = () => { try { win.focus(); win.print(); } catch (_) {} };
      setTimeout(trigger, 500);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return;
    }
  } catch (_) {}
  // Fallback: download HTML (user can Print → Save as PDF)
  try {
    const a = document.createElement('a');
    a.href = 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
    a.download = String(fileName || 'NetPay-Receipt.html').replace(/\\.pdf$/i, '.html');
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch (_) {}
}
window.__netpayRender = (root, data) => {
  const receipt = data.receipt || data;
  const st = String(receipt.status || data.status || 'PENDING').toUpperCase();
  const isSuccessful = data.success === true || ['SUCCESS', 'SUCCESSFUL', 'COMPLETED', 'COMPLETE', 'PAID'].includes(st);
  const title = receipt.title || data.title || 'Transaction';
  const amountText = receipt.amount_display || receipt.amount_text || receipt.amountText || data.amount_display || data.amount_text ||
    (typeof data.amount === 'number' ? ('₦' + Number(data.amount || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })) : (data.amount || '₦0.00'));
  const rows = Array.isArray(receipt.rows) ? receipt.rows
    : Array.isArray(receipt.summary_rows) ? receipt.summary_rows
    : Array.isArray(data.rows) ? data.rows
    : Array.isArray(data.summary_rows) ? data.summary_rows
    : [];
  const fallbackRows = rows.length ? rows : [
    { label: 'Reference', value: receipt.reference || data.reference || '—' },
    { label: 'Provider ref', value: receipt.provider_reference || data.provider_reference || '—' },
    { label: 'When', value: receipt.datetime || data.datetime || new Date().toLocaleString() },
  ];
  const rowsHtml = fallbackRows
    .filter((r) => String(r && r.value || '').trim())
    .map((r) => '<div class="pdf-row"><span class="k">' + esc(r.label) + '</span><span class="v">' + esc(r.value) + '</span></div>')
    .join('');
  root.innerHTML =
    '<div class="pdf-receipt">' +
      '<div class="pdf-header">' +
        '<div class="brand">NETPAY</div>' +
        '<div class="sub">Transaction Receipt</div>' +
        '<div class="ttl">' + esc(title) + '</div>' +
      '</div>' +
      '<div class="pdf-body">' +
        '<div class="pdf-amount">' + esc(amountText) + '</div>' +
        '<div class="pdf-status">' + esc(isSuccessful ? 'SUCCESSFUL' : st) + '</div>' +
        '<div style="margin-top:12px">' + rowsHtml + '</div>' +
        (data.message || receipt.message ? '<p class="muted" style="margin-top:12px;color:#6b7280">' + esc(data.message || receipt.message) + '</p>' : '') +
      '</div>' +
    '</div>' +
    '<div class="pdf-actions">' +
      (isSuccessful ? '<button type="button" class="secondary" id="shareReceiptBtn">Share receipt</button><p id="shareReceiptStatus" class="muted" role="status" aria-live="polite"></p><textarea id="shareReceiptText" rows="8" readonly aria-label="Receipt text to copy" style="display:none;width:100%;margin-top:8px;padding:10px;border:1px solid #E0E0E0;border-radius:12px;font:inherit;color:#1A2B4A;resize:vertical"></textarea>' : '') +
      '<button type="button" id="printPdfBtn">Save / print PDF receipt</button>' +
      '<button type="button" class="secondary" id="downloadHtmlBtn">Download HTML receipt</button>' +
    '</div>';
  const html = data.receipt_html || receipt.receipt_html || '';
  const fileName = data.file_name || receipt.file_name || 'NetPay-Receipt.pdf';
  const shareBtn = document.getElementById('shareReceiptBtn');
  const shareStatus = document.getElementById('shareReceiptStatus');
  const shareTextArea = document.getElementById('shareReceiptText');
  if (shareBtn) shareBtn.onclick = async () => {
    const shareText = String(receipt.receipt_text || data.receipt_text || [
      'NetPay Transaction Receipt',
      title,
      amountText,
      'Status: ' + st,
      ...fallbackRows.filter((row) => String(row.value || '').trim()).map((row) => row.label + ': ' + row.value),
    ].join('\\n'));
    shareBtn.disabled = true;
    if (shareStatus) shareStatus.textContent = '';
    try {
      if (typeof navigator.share === 'function') {
        try {
          await navigator.share({ title: 'NetPay Transaction Receipt', text: shareText });
          if (shareStatus) shareStatus.textContent = 'Receipt shared.';
          return;
        } catch (error) {
          if (error && error.name === 'AbortError') return;
        }
      }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          await navigator.clipboard.writeText(shareText);
          if (shareStatus) shareStatus.textContent = 'Receipt copied. Paste it into the app you want to share with.';
          return;
        } catch (_) {}
      }
      if (shareTextArea) {
        shareTextArea.value = shareText;
        shareTextArea.style.display = 'block';
        shareTextArea.focus();
        shareTextArea.select();
        if (shareStatus) shareStatus.textContent = 'Sharing is unavailable here. Copy the selected receipt text, then paste it into the app you want to share with.';
      }
    } finally {
      shareBtn.disabled = false;
    }
  };
  if (isSuccessful && root.dataset.shownSuccess !== '1') {
    root.dataset.shownSuccess = '1';
    window.__npShowModal({
      kind: 'ok',
      title: 'Transaction successful',
      amount: amountText,
      message: data.message || receipt.message || 'Your payment completed successfully.',
      action: 'Done',
    });
  }
  const printBtn = document.getElementById('printPdfBtn');
  if (printBtn) printBtn.onclick = () => {
    if (html) openReceiptHtml(html, fileName);
    else window.print();
  };
  const dlBtn = document.getElementById('downloadHtmlBtn');
  if (dlBtn) dlBtn.onclick = () => {
    if (!html) { window.print(); return; }
    try {
      const a = document.createElement('a');
      a.href = 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
      a.download = String(fileName).replace(/\\.pdf$/i, '.html');
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (_) { openReceiptHtml(html, fileName); }
  };
};
</script>`,
    ),
  },
  transactions: {
    uri: "ui://widget/netpay-transactions.html",
    name: "Transactions",
    html: shell(
      "Recent Transactions",
      `<div class="panel" id="root"></div>
<script>
window.__netpayRender = (root, data) => {
  const esc = (v) => String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const items = Array.isArray(data.transactions) ? data.transactions : [];
  if (!items.length) {
    root.innerHTML = '<div class="label">Activity</div><div class="value">No recent transactions</div>';
    return;
  }
  root.innerHTML = '<div class="label">Recent activity</div>' + items.slice(0, 8).map((tx, i) =>
    '<div class="list-item" data-idx="' + i + '" style="cursor:pointer">' +
      '<div style="display:flex;justify-content:space-between;gap:8px"><strong>' + esc(tx.description || tx.category || 'Transaction') + '</strong><span>₦' + Number(tx.amount||0).toLocaleString('en-NG') + '</span></div>' +
      '<div class="muted">' + esc((function(s){s=String(s||'').toUpperCase(); if(['SUCCESS','SUCCESSFUL','COMPLETED','COMPLETE','PAID'].includes(s)) return 'Successful'; if(s==='FAILED') return 'Failed'; if(!s) return ''; return s.charAt(0)+s.slice(1).toLowerCase();})(tx.status)) + ' · ' + esc(tx.created_at || tx.formattedDateTime || '') + '</div>' +
      '<div class="muted" style="margin-top:4px;color:var(--brand)">View receipt</div>' +
    '</div>'
  ).join('');
  root.querySelectorAll('.list-item').forEach((el) => {
    el.onclick = async () => {
      const idx = Number(el.getAttribute('data-idx'));
      const tx = items[idx];
      if (!tx || !tx.id) return;
      try {
        await window.openai?.callTool('get_transaction_receipt', { id: tx.id, category: tx.category });
      } catch (_) {}
    };
  });
};
</script>`,
    ),
  },
} as const;

export type WidgetKey = keyof typeof WIDGETS;
