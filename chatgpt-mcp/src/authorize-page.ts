import type { Express, Request, Response } from "express";
import { confirmTransaction } from "./tools/confirm.js";
import { sessionForUserId } from "./oauth/tokens.js";
import { getServiceClient } from "./lib/supabase.js";

function authorizeHtml(confirmationId: string): string {
  const id = JSON.stringify(confirmationId);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Authorize NetPay payment</title>
  <style>
    body { margin:0; font-family: system-ui, sans-serif; background:#F8F9FC; color:#1A2B4A; padding:20px; }
    .card { max-width:380px; margin:24px auto; background:#FFF6EE; border:1.5px solid #FF7F00; border-radius:28px; padding:20px; }
    h1 { font-size:20px; margin:0 0 8px; }
    p { color:#666; font-size:14px; line-height:1.4; }
    .dots { display:flex; justify-content:center; gap:10px; margin:16px 0; }
    .dot { width:14px; height:14px; border-radius:50%; border:2px solid #FF7F00; }
    .dot.filled { background:#FF7F00; }
    .keypad { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; }
    button { appearance:none; border:0; border-radius:16px; padding:16px 0; font-size:20px; font-weight:700; background:#FF7F00; color:#fff; cursor:pointer; }
    button.ghost { background:#fff; color:#1A2B4A; border:1.5px solid #E0E0E0; }
    .err { color:#d32f2f; min-height:18px; font-size:13px; margin-top:8px; }
    .ok { color:#15803d; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Enter NetPay PIN</h1>
    <p>Authorize this ChatGPT payment. Your PIN is hashed on this device and is never sent as digits.</p>
    <div class="dots" id="dots"></div>
    <div class="err" id="err"></div>
    <div class="keypad" id="pad"></div>
  </div>
  <script>
    const confirmationId = ${id};
    let pin = '';
    let busy = false;
    const dots = document.getElementById('dots');
    const err = document.getElementById('err');
    const pad = document.getElementById('pad');
    async function sha256Hex(text) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2,'0')).join('');
    }
    function paint() {
      dots.innerHTML = [0,1,2,3].map((i) => '<span class="dot' + (i < pin.length ? ' filled' : '') + '"></span>').join('');
    }
    async function submit() {
      if (busy || !/^[0-9]{4}$/.test(pin)) { err.textContent = 'Enter your 4-digit PIN.'; return; }
      busy = true;
      err.textContent = '';
      try {
        const pinHash = await sha256Hex(pin);
        pin = '';
        paint();
        const res = await fetch('/authorize', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ confirmation_id: confirmationId, pin_hash: pinHash }),
        });
        const data = await res.json();
        if (!res.ok || data.success === false) throw new Error(data.error || 'Authorization failed');
        err.className = 'err ok';
        err.textContent = data.message || 'Payment authorized. You can return to ChatGPT.';
      } catch (e) {
        err.className = 'err';
        err.textContent = e.message || 'Authorization failed';
      } finally { busy = false; }
    }
    pad.innerHTML = ['1','2','3','4','5','6','7','8','9','del','0','ok'].map((key) => {
      const label = key === 'del' ? '⌫' : key === 'ok' ? 'OK' : key;
      const cls = (key === 'del' || key === 'ok') ? ' ghost' : '';
      return '<button type="button" class="' + cls.trim() + '" data-key="' + key + '">' + label + '</button>';
    }).join('');
    pad.onclick = (ev) => {
      const btn = ev.target.closest('button[data-key]');
      if (!btn || busy) return;
      const key = btn.getAttribute('data-key');
      if (key === 'del') pin = pin.slice(0, -1);
      else if (key === 'ok') return void submit();
      else if (/^[0-9]$/.test(key) && pin.length < 4) pin += key;
      paint();
      if (pin.length === 4) void submit();
    };
    paint();
  </script>
</body>
</html>`;
}

export function mountAuthorizeRoutes(app: Express): void {
  app.get("/authorize", (req: Request, res: Response) => {
    const confirmationId = String(req.query.confirmation_id || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(confirmationId)) {
      res.status(400).type("html").send("<p>Missing confirmation. Ask ChatGPT to prepare the payment again.</p>");
      return;
    }
    res.type("html").send(authorizeHtml(confirmationId));
  });

  app.post("/authorize", async (req: Request, res: Response) => {
    try {
      const confirmationId = String(req.body?.confirmation_id || "").trim();
      const pinHash = String(req.body?.pin_hash || "").trim();
      if (!confirmationId || !pinHash) {
        res.status(400).json({ success: false, error: "confirmation_id and pin_hash are required" });
        return;
      }
      const db = getServiceClient();
      const { data: row } = await db
        .from("chatgpt_tool_confirmations")
        .select("id, user_id, status")
        .eq("id", confirmationId)
        .maybeSingle();
      if (!row?.user_id || row.status !== "pending") {
        res.status(400).json({ success: false, error: "This payment is no longer waiting for a PIN." });
        return;
      }
      const session = await sessionForUserId(row.user_id);
      const result = await confirmTransaction({ session, ip: req.ip }, {
        confirmation_id: confirmationId,
        pin_hash: pinHash,
      });
      const structured = (result as { structuredContent?: { error?: string; success?: boolean; status?: string } }).structuredContent;
      if ((result as { isError?: boolean }).isError) {
        res.status(400).json({ success: false, error: structured?.error || "PIN was not accepted" });
        return;
      }
      res.json({
        success: true,
        message: structured?.status === "SUCCESS" ? "Payment successful." : "Payment submitted.",
        status: structured?.status,
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error instanceof Error ? error.message : "Authorization failed",
      });
    }
  });
}
