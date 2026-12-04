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
  </style>
</head>
<body>
  <div class="brand"><img class="brand-logo" src="${NETPAY_LOGO_DATA_URI}" alt="NetPay logo" /><div class="brand-name">NetPay</div></div>
  ${body}
  <script>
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
  .fallback { margin-top:12px; }
  .fallback a { color:#FF7F00; font-weight:700; font-size:13px; }
</style>
<script>
async function sha256Hex(text) {
  const data = new TextEncoder().encode(String(text));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
window.__netpayRender = (root, data) => {
  const esc = (v) => String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const rows = data.summary_rows || [];
  const htmlRows = rows.map(r => '<div class="row"><span class="muted">' + esc(r.label) + '</span><span>' + esc(r.value) + '</span></div>').join('');
  const confirmId = String(data.confirmation_id || '');
  const authorizeUrl = String(data.authorize_url || '');
  root.innerHTML = '<div class="label">Confirm</div><div class="value">' + esc(data.title || 'Confirm transaction') + '</div>' +
    htmlRows +
    '<p class="secure-note">Tap your 4-digit NetPay PIN on the keypad. The PIN is hashed on this device. ChatGPT never receives it.</p>' +
    '<div class="dots" id="pinDots" aria-hidden="true"></div>' +
    '<div class="pin-error" id="pinError" role="status"></div>' +
    '<div class="keypad" id="pinPad"></div>' +
    (authorizeUrl ? '<p class="fallback">Cannot tap keys here? <a id="openAuthorize" href="' + esc(authorizeUrl) + '" target="_blank" rel="noopener">Authorize on NetPay</a></p>' : '');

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
    setError('');
    try {
      const pinHash = await sha256Hex(pin);
      pin = '';
      paintDots();
      const openai = window.openai;
      if (!openai || typeof openai.callTool !== 'function') {
        setError('This ChatGPT card cannot send the PIN. Use Authorize on NetPay below.');
        return;
      }
      await openai.callTool('confirm_transaction', {
        confirmation_id: confirmId,
        pin_hash: pinHash,
      });
    } catch (e) {
      setError((e && e.message) ? String(e.message) : 'PIN was not accepted. Try again.');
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
  const isSuccessful = ['SUCCESS', 'SUCCESSFUL', 'COMPLETED', 'COMPLETE', 'PAID'].includes(st);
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
        '<div class="pdf-status">' + esc(st) + '</div>' +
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
      '<div class="muted">' + esc(tx.status || '') + ' · ' + esc(tx.created_at || tx.formattedDateTime || '') + '</div>' +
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
