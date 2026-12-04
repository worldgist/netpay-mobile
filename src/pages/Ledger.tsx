import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { formatNaira } from "@/lib/currency";
import {
  isLedgerCreditEntry,
  formatLedgerTypeLabel,
  parseLedgerSummary,
  type LedgerBalanceSummary,
  type LedgerBalanceMismatch,
} from "@/lib/ledger-balance";
import { UserBalanceReconcileDialog } from "@/components/UserBalanceReconcileDialog";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  Calendar,
  Download,
  RefreshCw,
  Search,
  ShieldCheck,
  Eye,
} from "lucide-react";

const LEDGER_TYPES = [
  "credit",
  "debit",
  "purchase",
  "refund",
  "transfer_fee",
  "funding_fee",
  "airtime_purchase",
  "data_purchase",
  "electricity_purchase",
  "cable_purchase",
  "cable_tv",
  "education_purchase",
  "betting_purchase",
  "referral_withdrawal",
] as const;

interface LedgerEntry {
  id: string;
  user_id: string;
  amount: number;
  balance_before: number;
  balance_after: number;
  transaction_type: string;
  description: string | null;
  reference: string | null;
  performed_by: string | null;
  created_at: string;
  profiles?: {
    full_name?: string | null;
    email?: string | null;
  } | null;
}

function isCreditEntry(entry: Pick<LedgerEntry, "transaction_type" | "balance_before" | "balance_after">): boolean {
  return isLedgerCreditEntry(entry);
}

function profileFromJoin(raw: unknown): LedgerEntry["profiles"] {
  if (!raw) return null;
  const row = Array.isArray(raw) ? raw[0] : raw;
  if (!row || typeof row !== "object") return null;
  const data = row as { full_name?: string | null; email?: string | null };
  return { full_name: data.full_name ?? null, email: data.email ?? null };
}

function formatLedgerType(type: string): string {
  return formatLedgerTypeLabel(type);
}

export default function Ledger() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [directionFilter, setDirectionFilter] = useState<"all" | "credit" | "debit">("all");
  const [dateRange, setDateRange] = useState<{ from: Date; to: Date }>({
    from: new Date(new Date().setDate(new Date().getDate() - 30)),
    to: new Date(),
  });
  const [authorized, setAuthorized] = useState(false);
  const [ledgerSummary, setLedgerSummary] = useState<LedgerBalanceSummary | null>(null);
  const [mismatches, setMismatches] = useState<LedgerBalanceMismatch[]>([]);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [reconcileUserId, setReconcileUserId] = useState<string | null>(null);
  const [reconcileDialogOpen, setReconcileDialogOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const openReconcileDialog = (userId: string) => {
    setReconcileUserId(userId);
    setReconcileDialogOpen(true);
  };

  const fetchLedger = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setLoadingSummary(true);

    const endOfDay = new Date(dateRange.to);
    endOfDay.setHours(23, 59, 59, 999);
    const startDate = dateRange.from.toISOString();
    const endDate = endOfDay.toISOString();

    const loadEntries = async (): Promise<LedgerEntry[]> => {
      const applyFilters = <T extends { eq: Function; gte: Function; lte: Function }>(query: T) => {
        let next = query.gte("created_at", startDate).lte("created_at", endDate);
        if (typeFilter !== "all") {
          next = next.eq("transaction_type", typeFilter);
        }
        return next;
      };

      let { data, error } = await applyFilters(
        supabase
          .from("user_transactions")
          .select(`
            id,
            user_id,
            amount,
            balance_before,
            balance_after,
            transaction_type,
            description,
            reference,
            performed_by,
            created_at,
            profiles:user_id (full_name, email)
          `)
          .order("created_at", { ascending: false })
          .limit(1000),
      );

      if (error) {
        const fallback = await applyFilters(
          supabase
            .from("user_transactions")
            .select(`
              id,
              user_id,
              amount,
              balance_before,
              balance_after,
              transaction_type,
              description,
              reference,
              performed_by,
              created_at
            `)
            .order("created_at", { ascending: false })
            .limit(1000),
        );
        if (fallback.error) throw fallback.error;
        data = fallback.data;
        error = null;

        const userIds = [...new Set((data || []).map((row: { user_id: string }) => row.user_id).filter(Boolean))];
        const profileMap = new Map<string, { full_name?: string | null; email?: string | null }>();
        if (userIds.length > 0) {
          const { data: profiles } = await supabase
            .from("profiles")
            .select("id, full_name, email")
            .in("id", userIds);
          for (const profile of profiles || []) {
            profileMap.set(profile.id, { full_name: profile.full_name, email: profile.email });
          }
        }
        return ((data || []) as LedgerEntry[]).map((row) => ({
          ...row,
          amount: Number(row.amount) || 0,
          balance_before: Number(row.balance_before) || 0,
          balance_after: Number(row.balance_after) || 0,
          profiles: profileMap.get(row.user_id) || null,
        }));
      }

      return ((data || []) as Array<LedgerEntry & { profiles?: unknown }>).map((row) => ({
        ...row,
        amount: Number(row.amount) || 0,
        balance_before: Number(row.balance_before) || 0,
        balance_after: Number(row.balance_after) || 0,
        profiles: profileFromJoin(row.profiles),
      }));
    };

    const loadSummary = async () => {
      const { data, error } = await supabase.functions.invoke("get-ledger-summary", {
        body: { limit: 50, include_entries: false },
      });
      if (!error && data?.success) {
        setLedgerSummary(parseLedgerSummary(data.summary));
        setMismatches((data.mismatches as LedgerBalanceMismatch[]) || []);
        return;
      }

      const { data: rpcSummary, error: rpcError } = await supabase.rpc("get_ledger_balance_summary");
      if (!rpcError && rpcSummary) {
        setLedgerSummary(parseLedgerSummary(rpcSummary));
      }
    };

    try {
      const [entriesResult] = await Promise.allSettled([loadEntries(), loadSummary()]);
      if (entriesResult.status === "fulfilled") {
        setEntries(entriesResult.value);
      } else {
        throw entriesResult.reason;
      }
    } catch (error) {
      console.error("Ledger fetch failed:", error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to load ledger entries",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingSummary(false);
    }
  }, [dateRange.from, dateRange.to, toast, typeFilter]);

  useEffect(() => {
    const checkAuth = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        navigate("/auth");
        return;
      }

      const { data: roles } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", session.user.id)
        .eq("role", "admin")
        .maybeSingle();

      if (!roles) {
        toast({
          title: "Access Denied",
          description: "You don't have permission to access this page",
          variant: "destructive",
        });
        navigate("/dashboard");
        return;
      }

      setAuthorized(true);
    };

    void checkAuth();
  }, [navigate, toast]);

  useEffect(() => {
    if (authorized) {
      void fetchLedger();
    }
  }, [authorized, fetchLedger]);

  useEffect(() => {
    if (authorized && window.location.hash === "#balance-drift") {
      window.requestAnimationFrame(() => {
        document.getElementById("balance-drift")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }, [authorized, mismatches.length]);

  const filteredEntries = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      const isCredit = isCreditEntry(entry);
      if (directionFilter === "credit" && !isCredit) return false;
      if (directionFilter === "debit" && isCredit) return false;

      if (!query) return true;
      return (
        entry.reference?.toLowerCase().includes(query) ||
        entry.description?.toLowerCase().includes(query) ||
        entry.transaction_type.toLowerCase().includes(query) ||
        entry.profiles?.full_name?.toLowerCase().includes(query) ||
        entry.profiles?.email?.toLowerCase().includes(query)
      );
    });
  }, [entries, searchQuery, directionFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, directionFilter, typeFilter, dateRange]);

  const totalFilteredCount = filteredEntries.length;
  const totalPages = Math.max(1, Math.ceil(totalFilteredCount / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedEntries = filteredEntries.slice(
    (safeCurrentPage - 1) * pageSize,
    safeCurrentPage * pageSize,
  );
  const pageStart = totalFilteredCount === 0 ? 0 : (safeCurrentPage - 1) * pageSize + 1;
  const pageEnd = Math.min(safeCurrentPage * pageSize, totalFilteredCount);

  const stats = useMemo(() => {
    let totalCredits = 0;
    let totalDebits = 0;
    let creditCount = 0;
    let debitCount = 0;

    for (const entry of filteredEntries) {
      const amount = Number(entry.amount || 0);
      if (isCreditEntry(entry)) {
        totalCredits += amount;
        creditCount += 1;
      } else {
        totalDebits += amount;
        debitCount += 1;
      }
    }

    return {
      totalCredits,
      totalDebits,
      netFlow: totalCredits - totalDebits,
      creditCount,
      debitCount,
      totalEntries: filteredEntries.length,
    };
  }, [filteredEntries]);

  const exportLedger = () => {
    const csv = [
      ["Date", "Reference", "User", "Email", "Type", "Description", "Debit", "Credit", "Balance Before", "Balance After", "Admin Action"].join(","),
      ...filteredEntries.map((entry) => {
        const isCredit = isCreditEntry(entry);
        return [
          format(new Date(entry.created_at), "yyyy-MM-dd HH:mm:ss"),
          entry.reference || "",
          entry.profiles?.full_name || "",
          entry.profiles?.email || "",
          entry.transaction_type,
          `"${(entry.description || "").replace(/"/g, '""')}"`,
          isCredit ? "" : entry.amount,
          isCredit ? entry.amount : "",
          entry.balance_before,
          entry.balance_after,
          entry.performed_by ? "yes" : "no",
        ].join(",");
      }),
    ].join("\n");

    const blob = new Blob([csv], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `ledger-${format(new Date(), "yyyy-MM-dd")}.csv`;
    anchor.click();
    window.URL.revokeObjectURL(url);
  };

  if (!authorized) {
    return (
      <SidebarProvider>
        <div className="min-h-screen flex w-full bg-background">
          <AppSidebar />
          <main className="flex-1 flex items-center justify-center">
            <p className="text-muted-foreground">Checking admin access…</p>
          </main>
        </div>
      </SidebarProvider>
    );
  }

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-background">
        <AppSidebar />
        <main className="flex-1 overflow-auto">
          <header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
            <div className="flex h-16 items-center gap-4 px-6">
              <SidebarTrigger />
              <div className="flex-1">
                <h1 className="text-2xl font-bold flex items-center gap-2">
                  <BookOpen className="h-6 w-6" /> Admin Ledger
                </h1>
                <p className="text-sm text-muted-foreground">
                  Authoritative wallet record — profile cache auto-syncs from the latest{" "}
                  <code className="text-xs">balance_after</code> entry
                </p>
              </div>
              <Button
                variant="outline"
                className="gap-2"
                onClick={() => fetchLedger(true)}
                disabled={refreshing}
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
                Refresh
              </Button>
              <Button variant="outline" className="gap-2" onClick={exportLedger} disabled={filteredEntries.length === 0}>
                <Download className="h-4 w-4" />
                Export CSV
              </Button>
            </div>
          </header>

          <div className="p-6 space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <Card className="border-primary/30 bg-primary/5">
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1">
                    <ShieldCheck className="h-4 w-4 text-primary" /> Ledger Liability
                  </CardDescription>
                  <CardTitle className="text-3xl">
                    {loadingSummary ? (
                      <Skeleton className="h-9 w-32" />
                    ) : (
                      formatNaira(ledgerSummary?.total_ledger_liability ?? 0)
                    )}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">Source of truth — sum of latest ledger balances</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Profile Cache Total</CardDescription>
                  <CardTitle className="text-3xl">
                    {loadingSummary ? (
                      <Skeleton className="h-9 w-32" />
                    ) : (
                      formatNaira(ledgerSummary?.total_profile_balance ?? 0)
                    )}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">
                    {ledgerSummary?.mismatch_count
                      ? `${ledgerSummary.mismatch_count} user(s) pending auto-sync`
                      : "Auto-synced from ledger"}
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Ledger Entries</CardDescription>
                  <CardTitle className="text-3xl">
                    {loading ? <Skeleton className="h-9 w-20" /> : stats.totalEntries.toLocaleString()}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">
                    {stats.creditCount} credits · {stats.debitCount} debits
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1">
                    <ArrowDownLeft className="h-4 w-4 text-green-600" /> Total Credits
                  </CardDescription>
                  <CardTitle className="text-3xl text-green-600">
                    {loading ? <Skeleton className="h-9 w-32" /> : formatNaira(stats.totalCredits)}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">Funding, refunds, admin credits</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1">
                    <ArrowUpRight className="h-4 w-4 text-red-600" /> Total Debits
                  </CardDescription>
                  <CardTitle className="text-3xl text-red-600">
                    {loading ? <Skeleton className="h-9 w-32" /> : formatNaira(stats.totalDebits)}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">Purchases, fees, admin debits</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Net Flow</CardDescription>
                  <CardTitle className={`text-3xl ${stats.netFlow >= 0 ? "text-green-600" : "text-red-600"}`}>
                    {loading ? <Skeleton className="h-9 w-32" /> : formatNaira(stats.netFlow)}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Link to="/treasury" className="text-sm text-primary hover:underline inline-flex items-center gap-1">
                    View treasury <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </CardContent>
              </Card>
            </div>

            {mismatches.length > 0 && (
              <Card id="balance-drift">
                <CardHeader>
                  <CardTitle>Balance Drift</CardTitle>
                  <CardDescription>
                    Users where profile cache still differs after auto-sync — inspect the profile to investigate.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="rounded-md border overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>User</TableHead>
                          <TableHead className="text-right">Ledger Balance</TableHead>
                          <TableHead className="text-right">Profile Cache</TableHead>
                          <TableHead className="text-right">Drift</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {mismatches.map((row) => (
                          <TableRow key={row.user_id}>
                            <TableCell>
                              <div className="font-medium">{row.full_name || "User"}</div>
                              {row.email && <div className="text-xs text-muted-foreground">{row.email}</div>}
                            </TableCell>
                            <TableCell className="text-right font-medium">{formatNaira(row.ledger_balance)}</TableCell>
                            <TableCell className="text-right">{formatNaira(row.profile_balance)}</TableCell>
                            <TableCell className="text-right text-amber-600 font-medium">
                              {formatNaira(row.drift)}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                variant="outline"
                                size="sm"
                                className="gap-1"
                                onClick={() => openReconcileDialog(row.user_id)}
                              >
                                <Eye className="h-3.5 w-3.5" />
                                View profile
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            )}

            <UserBalanceReconcileDialog
              userId={reconcileUserId}
              open={reconcileDialogOpen}
              onOpenChange={setReconcileDialogOpen}
              onReconciled={() => {
                void fetchLedger(true);
              }}
            />

            <Card>
              <CardHeader>
                <CardTitle>Wallet Ledger</CardTitle>
                <CardDescription>
                  {loading
                    ? "Loading ledger entries..."
                    : totalFilteredCount === 0
                      ? "No ledger entries found for this period"
                      : `Showing ${pageStart}–${pageEnd} of ${totalFilteredCount} entr${totalFilteredCount !== 1 ? "ies" : "y"} — `}
                  {!loading && totalFilteredCount > 0 && (
                    <>
                      <span className="font-medium text-foreground">balance after</span> is the authoritative user balance
                    </>
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center mb-4">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search reference, user, description..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-10"
                    />
                  </div>

                  <Select value={directionFilter} onValueChange={(v) => setDirectionFilter(v as typeof directionFilter)}>
                    <SelectTrigger className="w-[140px]">
                      <SelectValue placeholder="Direction" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All</SelectItem>
                      <SelectItem value="credit">Credits</SelectItem>
                      <SelectItem value="debit">Debits</SelectItem>
                    </SelectContent>
                  </Select>

                  <Select value={typeFilter} onValueChange={setTypeFilter}>
                    <SelectTrigger className="w-[200px]">
                      <SelectValue placeholder="Type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Types</SelectItem>
                      {LEDGER_TYPES.map((type) => (
                        <SelectItem key={type} value={type}>
                          {formatLedgerType(type)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="gap-2">
                        <Calendar className="h-4 w-4" />
                        {format(dateRange.from, "MMM dd")} – {format(dateRange.to, "MMM dd, yyyy")}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="end">
                      <div className="p-4 space-y-4">
                        <div>
                          <p className="text-sm font-medium mb-2">From</p>
                          <CalendarComponent
                            mode="single"
                            selected={dateRange.from}
                            onSelect={(date) => date && setDateRange({ ...dateRange, from: date })}
                          />
                        </div>
                        <div>
                          <p className="text-sm font-medium mb-2">To</p>
                          <CalendarComponent
                            mode="single"
                            selected={dateRange.to}
                            onSelect={(date) => date && setDateRange({ ...dateRange, to: date })}
                          />
                        </div>
                        <Button className="w-full" size="sm" onClick={() => fetchLedger(true)}>
                          Apply range
                        </Button>
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>

                <div className="rounded-md border overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>User</TableHead>
                        <TableHead>Details</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead className="text-right">Balance After</TableHead>
                        <TableHead>Source</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {loading ? (
                        Array.from({ length: 8 }).map((_, i) => (
                          <TableRow key={i}>
                            <TableCell colSpan={6}>
                              <Skeleton className="h-8 w-full" />
                            </TableCell>
                          </TableRow>
                        ))
                      ) : filteredEntries.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center py-10 text-muted-foreground">
                            No ledger entries found for this period
                          </TableCell>
                        </TableRow>
                      ) : (
                        paginatedEntries.map((entry) => {
                          const isCredit = isCreditEntry(entry);
                          return (
                            <TableRow key={entry.id}>
                              <TableCell className="text-sm whitespace-nowrap">
                                {format(new Date(entry.created_at), "MMM d, yyyy HH:mm")}
                              </TableCell>
                              <TableCell>
                                <div className="font-medium text-sm">{entry.profiles?.full_name || "User"}</div>
                                {entry.profiles?.email && (
                                  <div className="text-xs text-muted-foreground">{entry.profiles.email}</div>
                                )}
                              </TableCell>
                              <TableCell className="min-w-[180px]">
                                <div className="flex items-center gap-2">
                                  <Badge variant="outline">{formatLedgerType(entry.transaction_type)}</Badge>
                                </div>
                                <div className="text-sm truncate max-w-[280px]" title={entry.description || undefined}>
                                  {entry.description || "—"}
                                </div>
                                <div className="font-mono text-xs text-muted-foreground truncate max-w-[280px]">
                                  {entry.reference || entry.id.slice(0, 8)}
                                </div>
                              </TableCell>
                              <TableCell className={`text-right font-medium whitespace-nowrap ${isCredit ? "text-green-600" : "text-red-600"}`}>
                                {isCredit ? "+" : "−"}{formatNaira(entry.amount)}
                              </TableCell>
                              <TableCell className="text-right text-sm font-medium whitespace-nowrap">
                                {formatNaira(entry.balance_after)}
                              </TableCell>
                              <TableCell>
                                {entry.performed_by ? (
                                  <Badge variant="secondary">Admin</Badge>
                                ) : (
                                  <Badge variant="outline">System</Badge>
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>

                {!loading && totalFilteredCount > 0 && (
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between pt-4 border-t mt-4">
                    <div className="flex items-center gap-3 text-sm text-muted-foreground">
                      <span>
                        Page {safeCurrentPage} of {totalPages}
                      </span>
                      <Select
                        value={String(pageSize)}
                        onValueChange={(value) => {
                          setPageSize(Number(value));
                          setCurrentPage(1);
                        }}
                      >
                        <SelectTrigger className="w-[110px] h-8">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="10">10 / page</SelectItem>
                          <SelectItem value="25">25 / page</SelectItem>
                          <SelectItem value="50">50 / page</SelectItem>
                          <SelectItem value="100">100 / page</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {totalPages > 1 && (
                      <Pagination>
                        <PaginationContent>
                          <PaginationItem>
                            <PaginationPrevious
                              href="#"
                              onClick={(e) => {
                                e.preventDefault();
                                setCurrentPage((page) => Math.max(1, page - 1));
                              }}
                              className={safeCurrentPage <= 1 ? "pointer-events-none opacity-50" : "cursor-pointer"}
                            />
                          </PaginationItem>
                          {Array.from({ length: Math.min(totalPages, 7) }, (_, index) => {
                            let pageNumber = index + 1;
                            if (totalPages > 7) {
                              if (safeCurrentPage <= 4) pageNumber = index + 1;
                              else if (safeCurrentPage >= totalPages - 3) pageNumber = totalPages - 6 + index;
                              else pageNumber = safeCurrentPage - 3 + index;
                            }
                            return (
                              <PaginationItem key={pageNumber}>
                                <PaginationLink
                                  href="#"
                                  isActive={pageNumber === safeCurrentPage}
                                  onClick={(e) => {
                                    e.preventDefault();
                                    setCurrentPage(pageNumber);
                                  }}
                                  className="cursor-pointer"
                                >
                                  {pageNumber}
                                </PaginationLink>
                              </PaginationItem>
                            );
                          })}
                          <PaginationItem>
                            <PaginationNext
                              href="#"
                              onClick={(e) => {
                                e.preventDefault();
                                setCurrentPage((page) => Math.min(totalPages, page + 1));
                              }}
                              className={safeCurrentPage >= totalPages ? "pointer-events-none opacity-50" : "cursor-pointer"}
                            />
                          </PaginationItem>
                        </PaginationContent>
                      </Pagination>
                    )}
                  </div>
                )}

                {!loading && filteredEntries.length >= 1000 && (
                  <p className="text-xs text-muted-foreground mt-3">
                    Showing the most recent 1,000 entries. Narrow the date range to see more.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </main>
      </div>
    </SidebarProvider>
  );
}
