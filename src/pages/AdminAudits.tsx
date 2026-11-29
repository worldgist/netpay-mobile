import { useCallback, useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { ClipboardList, Download, RefreshCw } from "lucide-react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { formatNaira } from "@/lib/currency";

type AuditRow = {
  id: string;
  actor: string;
  action: string;
  detail: string;
  target: string;
  reference: string;
  ip: string;
  createdAt: string;
};

type LooseAudit = {
  id?: string;
  actor?: string;
  user_id?: string | null;
  action?: string;
  selected_action_type?: string | null;
  detected_intent?: string | null;
  detail?: string;
  blocked_reason?: string | null;
  selected_action_route?: string | null;
  target?: string;
  reference?: string | null;
  ip?: string;
  createdAt?: string;
  created_at?: string;
};

type AuditPayload = {
  success?: boolean;
  error?: string;
  logs?: LooseAudit[];
  staff?: AuditRow[];
  ai?: AuditRow[];
  chatgpt?: AuditRow[];
};

const EMPTY = {
  transactions: [] as AuditRow[],
  users: [] as AuditRow[],
  staff: [] as AuditRow[],
  ai: [] as AuditRow[],
  chatgpt: [] as AuditRow[],
};

function safeDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : format(date, "dd MMM yyyy, h:mm a");
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const AUDIT_SECTIONS = [
  {
    key: "transactions" as const,
    title: "Transactions",
    purpose: "Wallet credits, debits, purchase payments, and the balance before and after each entry.",
  },
  {
    key: "users" as const,
    title: "Users",
    purpose: "Account creation, profile updates, PIN status, and account deletion requests.",
  },
  {
    key: "staff" as const,
    title: "Staff",
    purpose: "Actions taken by NetPay staff, including the target record and source address.",
  },
  {
    key: "ai" as const,
    title: "AI chat",
    purpose: "Assistant intents, the action that was selected, and any request that was blocked.",
  },
  {
    key: "chatgpt" as const,
    title: "ChatGPT",
    purpose: "ChatGPT integration tool calls, their outcome, and the related reference.",
  },
];

export default function AdminAudits() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [logs, setLogs] = useState(EMPTY);

  const loadAudits = useCallback(async () => {
    setLoading(true);

    const [transactionResult, profileResult, deletedResult, staffResult, aiResult, chatgptResult] = await Promise.all([
      supabase
        .from("user_transactions")
        .select("id, user_id, amount, transaction_type, description, reference, balance_before, balance_after, created_at, profiles(full_name, email)")
        .order("created_at", { ascending: false })
        .limit(150),
      supabase
        .from("profiles")
        .select("id, full_name, email, phone, status, pin_enabled, created_at, updated_at")
        .order("updated_at", { ascending: false })
        .limit(150),
      supabase
        .from("deleted_accounts")
        .select("id, full_name, email, phone, status, deletion_reason, requested_at")
        .order("requested_at", { ascending: false })
        .limit(150),
      supabase.functions.invoke<{
        success?: boolean;
        activityLogs?: Array<{
          id: string;
          activity_type: string;
          activity_description: string;
          target_type?: string | null;
          target_id?: string | null;
          ip_address?: string | null;
          created_at: string;
          staff_members?:
            | { profiles?: { full_name?: string | null } | { full_name?: string | null }[] | null }
            | { profiles?: { full_name?: string | null } | { full_name?: string | null }[] | null }[]
            | null;
        }>;
      }>("fetch-staff-overview"),
      supabase.functions.invoke<AuditPayload>("fetch-ai-audit-logs"),
      supabase.functions.invoke<AuditPayload>("fetch-admin-audits"),
    ]);

    const transactions = (transactionResult.data ?? []).map((row) => {
      const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      return {
        id: row.id,
        actor: profile?.full_name || profile?.email || "User",
        action: row.transaction_type.replace(/_/g, " "),
        detail: [
          formatNaira(Number(row.amount)),
          row.description,
          `Balance ${formatNaira(Number(row.balance_before))} to ${formatNaira(Number(row.balance_after))}`,
        ]
          .filter(Boolean)
          .join(" · "),
        target: "",
        reference: row.reference || "",
        ip: "",
        createdAt: row.created_at,
      };
    });

    const users = [
      ...(profileResult.data ?? []).flatMap((profile) => {
        const name = profile.full_name || profile.email || "User";
        const created: AuditRow = {
          id: `${profile.id}-created`,
          actor: name,
          action: "account created",
          detail: [profile.email, profile.phone, profile.status].filter(Boolean).join(" · "),
          target: profile.status,
          reference: profile.email || "",
          ip: "",
          createdAt: profile.created_at,
        };
        const updatedAt = new Date(profile.updated_at).getTime();
        const createdAt = new Date(profile.created_at).getTime();
        if (!Number.isFinite(updatedAt) || updatedAt - createdAt < 60_000) {
          return [created];
        }
        return [
          {
            id: `${profile.id}-updated`,
            actor: name,
            action: "account updated",
            detail: [
              profile.email,
              profile.phone,
              `Status ${profile.status}`,
              profile.pin_enabled ? "PIN enabled" : "PIN off",
            ]
              .filter(Boolean)
              .join(" · "),
            target: profile.status,
            reference: profile.email || "",
            ip: "",
            createdAt: profile.updated_at,
          },
          created,
        ];
      }),
      ...(deletedResult.data ?? []).map((record) => ({
        id: record.id,
        actor: record.full_name || record.email || "User",
        action: "account deletion",
        detail: [record.status, record.deletion_reason, record.email, record.phone].filter(Boolean).join(" · "),
        target: record.status,
        reference: record.email || "",
        ip: "",
        createdAt: record.requested_at,
      })),
    ]
      .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
      .slice(0, 150);

    const staff = (staffResult.data?.activityLogs ?? []).map((row) => {
      const member = Array.isArray(row.staff_members) ? row.staff_members[0] : row.staff_members;
      const profile = member && (Array.isArray(member.profiles) ? member.profiles[0] : member.profiles);
      return {
        id: row.id,
        actor: profile?.full_name || "Staff member",
        action: row.activity_type,
        detail: row.activity_description,
        target: row.target_type || "",
        reference: row.target_id || "",
        ip: row.ip_address || "",
        createdAt: row.created_at,
      };
    });

    const aiPayload = aiResult.data;
    const aiLogs = Array.isArray(aiPayload?.logs) ? aiPayload.logs : aiPayload?.ai ?? [];
    const ai = aiLogs.map((row) => ({
      id: String(row.id),
      actor: String(row.actor || row.user_id || "User"),
      action: String(row.action || row.selected_action_type || row.detected_intent || "chat"),
      detail: String(row.detail || (row.blocked_reason ? `Blocked: ${row.blocked_reason}` : row.selected_action_route || "Allowed")),
      target: String(row.target || row.selected_action_route || ""),
      reference: String(row.reference || ""),
      ip: String(row.ip || ""),
      createdAt: String(row.createdAt || row.created_at || ""),
    }));

    const chatgpt = chatgptResult.data?.success ? chatgptResult.data.chatgpt ?? [] : [];

    setLogs({ transactions, users, staff, ai, chatgpt });
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAudits();
  }, [loadAudits]);

  const filterRows = useCallback(
    (rows: AuditRow[]) => {
      const needle = query.trim().toLowerCase();
      if (!needle) return rows;
      return rows.filter((row) =>
        [row.actor, row.action, row.detail, row.target, row.reference, row.ip]
          .join(" ")
          .toLowerCase()
          .includes(needle),
      );
    },
    [query],
  );

  const transactionRows = useMemo(() => filterRows(logs.transactions), [filterRows, logs.transactions]);
  const userRows = useMemo(() => filterRows(logs.users), [filterRows, logs.users]);
  const staffRows = useMemo(() => filterRows(logs.staff), [filterRows, logs.staff]);
  const aiRows = useMemo(() => filterRows(logs.ai), [filterRows, logs.ai]);
  const chatgptRows = useMemo(() => filterRows(logs.chatgpt), [filterRows, logs.chatgpt]);

  const exportAudit = () => {
    const sections = [
      { ...AUDIT_SECTIONS[0], rows: transactionRows },
      { ...AUDIT_SECTIONS[1], rows: userRows },
      { ...AUDIT_SECTIONS[2], rows: staffRows },
      { ...AUDIT_SECTIONS[3], rows: aiRows },
      { ...AUDIT_SECTIONS[4], rows: chatgptRows },
    ];
    const total = sections.reduce((sum, section) => sum + section.rows.length, 0);
    const generatedAt = format(new Date(), "dd MMM yyyy, h:mm a");
    const logoUrl = `${window.location.origin}/logo.png`;
    const filterNote = query.trim()
      ? `<p class="meta">Search applied: ${escapeHtml(query.trim())}</p>`
      : "";

    const body = sections
      .map((section) => {
        const rows =
          section.rows.length === 0
            ? `<tr><td colspan="5" class="empty">No records in this log.</td></tr>`
            : section.rows
                .map(
                  (row) => `<tr>
                    <td>${escapeHtml(safeDate(row.createdAt))}</td>
                    <td>${escapeHtml(row.actor)}</td>
                    <td>${escapeHtml(row.action)}</td>
                    <td>${escapeHtml(row.detail || "—")}</td>
                    <td>${escapeHtml(row.reference || row.target || row.ip || "—")}</td>
                  </tr>`,
                )
                .join("");
        return `<section>
          <h2>${escapeHtml(section.title)} <span>${section.rows.length}</span></h2>
          <p class="purpose">${escapeHtml(section.purpose)}</p>
          <table>
            <thead>
              <tr>
                <th>When</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Detail</th>
                <th>Reference</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </section>`;
      })
      .join("");

    const printWindow = window.open("", "_blank", "width=1100,height=800");
    if (!printWindow) {
      toast({
        title: "Popup blocked",
        description: "Allow popups to export the audit report.",
        variant: "destructive",
      });
      return;
    }

    printWindow.document.write(`<!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>NetPay Audit Report</title>
          <style>
            @page { margin: 16mm 14mm; }
            * { box-sizing: border-box; }
            body { margin: 0; color: #1a1a1a; font-family: "Segoe UI", Arial, sans-serif; }
            header { display: flex; align-items: center; justify-content: space-between; gap: 24px; padding-bottom: 18px; border-bottom: 3px solid #FF7F00; }
            .brand { display: flex; align-items: center; gap: 16px; }
            .logo { width: 168px; height: 58px; overflow: hidden; display: flex; align-items: center; justify-content: center; }
            img { height: 168px; width: auto; max-width: none; }
            .kicker { margin: 0; font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; color: #FF7F00; font-weight: 700; }
            h1 { margin: 4px 0 0; font-size: 26px; line-height: 1.1; }
            .issued { text-align: right; font-size: 12px; color: #666; line-height: 1.6; }
            .about { margin: 18px 0 8px; padding: 16px 18px; background: #FFF6EE; border: 1px solid #FF7F00; border-radius: 16px; }
            .about h2 { margin: 0 0 6px; font-size: 13px; letter-spacing: 0.04em; text-transform: uppercase; color: #FF7F00; }
            .about p { margin: 0; font-size: 13px; line-height: 1.55; }
            .meta { margin: 10px 0 0; font-size: 12px; color: #666; }
            section { margin-top: 26px; break-inside: avoid; }
            section h2 { margin: 0; font-size: 16px; }
            section h2 span { margin-left: 8px; font-size: 12px; color: #FF7F00; }
            .purpose { margin: 4px 0 10px; font-size: 12px; color: #666; }
            table { width: 100%; border-collapse: collapse; font-size: 11px; }
            th { text-align: left; padding: 8px; background: #FFF6EE; border-bottom: 1px solid #FF7F00; }
            td { padding: 8px; border-bottom: 1px solid #f0e6dc; vertical-align: top; }
            .empty { color: #888; text-align: center; padding: 14px; }
            footer { margin-top: 28px; padding-top: 12px; border-top: 1px solid #f0e6dc; font-size: 11px; color: #888; }
          </style>
        </head>
        <body>
          <header>
            <div class="brand">
              <div class="logo"><img src="${logoUrl}" alt="NetPay" /></div>
              <div>
                <p class="kicker">Internal audit</p>
                <h1>Audit report</h1>
              </div>
            </div>
            <div class="issued">
              <div>NetPay Admin</div>
              <div>Generated ${escapeHtml(generatedAt)}</div>
              <div>${total} record${total === 1 ? "" : "s"}</div>
            </div>
          </header>
          <div class="about">
            <h2>What this audit is for</h2>
            <p>This report is NetPay’s record of wallet activity, user account changes, staff actions, and assistant or ChatGPT integration calls. It is prepared for internal review, compliance checks, dispute follow-up, and operational accountability.</p>
            ${filterNote}
          </div>
          ${body}
          <footer>Confidential. Prepared by NetPay Admin for internal use. Figures reflect the latest 150 events loaded in each log at the time of export.</footer>
          <script>
            const logo = document.querySelector("img");
            const printReport = () => setTimeout(() => window.print(), 200);
            if (logo && !logo.complete) logo.addEventListener("load", printReport, { once: true });
            else printReport();
          </script>
        </body>
      </html>`);
    printWindow.document.close();
  };

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar />
        <main className="flex-1 p-6">
          <div className="mb-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <SidebarTrigger />
              <div>
                <h1 className="flex items-center gap-2 text-2xl font-bold">
                  <ClipboardList className="h-6 w-6 text-primary" />
                  Audits
                </h1>
                <p className="text-sm text-muted-foreground">
                  Transaction activity, user account changes, staff actions, and integration calls.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={exportAudit} disabled={loading}>
                <Download className="mr-2 h-4 w-4" />
                Export
              </Button>
              <Button variant="outline" onClick={() => void loadAudits()} disabled={loading}>
                <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </Button>
            </div>
          </div>

          <Card>
            <CardHeader className="gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <CardTitle>Audit trail</CardTitle>
                <CardDescription>Latest 150 events in each log.</CardDescription>
              </div>
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search actor, action, or reference"
                className="md:max-w-sm"
              />
            </CardHeader>
            <CardContent>
              <Tabs defaultValue="transactions">
                <TabsList>
                  <TabsTrigger value="transactions">Transactions ({transactionRows.length})</TabsTrigger>
                  <TabsTrigger value="users">Users ({userRows.length})</TabsTrigger>
                  <TabsTrigger value="staff">Staff ({staffRows.length})</TabsTrigger>
                  <TabsTrigger value="ai">AI chat ({aiRows.length})</TabsTrigger>
                  <TabsTrigger value="chatgpt">ChatGPT ({chatgptRows.length})</TabsTrigger>
                </TabsList>
                <TabsContent value="transactions">
                  <AuditTable rows={transactionRows} loading={loading} emptyLabel="No transaction audits yet." />
                </TabsContent>
                <TabsContent value="users">
                  <AuditTable rows={userRows} loading={loading} emptyLabel="No user audits yet." />
                </TabsContent>
                <TabsContent value="staff">
                  <AuditTable rows={staffRows} loading={loading} emptyLabel="No staff activity yet." />
                </TabsContent>
                <TabsContent value="ai">
                  <AuditTable rows={aiRows} loading={loading} emptyLabel="No AI chat audits yet." />
                </TabsContent>
                <TabsContent value="chatgpt">
                  <AuditTable rows={chatgptRows} loading={loading} emptyLabel="No ChatGPT audits yet." />
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </main>
      </div>
    </SidebarProvider>
  );
}

function AuditTable({
  rows,
  loading,
  emptyLabel,
}: {
  rows: AuditRow[];
  loading: boolean;
  emptyLabel: string;
}) {
  if (loading) {
    return <p className="py-8 text-sm text-muted-foreground">Loading audits…</p>;
  }

  if (rows.length === 0) {
    return <p className="py-8 text-sm text-muted-foreground">{emptyLabel}</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>When</TableHead>
          <TableHead>Actor</TableHead>
          <TableHead>Action</TableHead>
          <TableHead>Detail</TableHead>
          <TableHead>Reference</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell className="whitespace-nowrap text-sm">
              {safeDate(row.createdAt)}
            </TableCell>
            <TableCell className="text-sm">{row.actor}</TableCell>
            <TableCell>
              <Badge variant="outline">{row.action}</Badge>
            </TableCell>
            <TableCell className="max-w-md text-sm text-muted-foreground">{row.detail}</TableCell>
            <TableCell className="max-w-[180px] truncate text-xs text-muted-foreground">
              {row.reference || row.target || row.ip || "—"}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
