import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { formatNaira } from "@/lib/currency";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { LedgerBalanceMismatch } from "@/lib/ledger-balance";
import { MOBILENIG_GATEWAY_FUNCTION, mobilenigActions } from "@/lib/mobilenig-gateway";
import { invokeAuthedFunction } from "@/lib/invoke-authed-function";
import { UserBalanceReconcileDialog } from "@/components/UserBalanceReconcileDialog";
import { TreasuryFeesPanel } from "@/components/TreasuryFeesPanel";
import {
  TREASURY_DATE_PRESETS,
  type TreasuryAlert,
  type TreasuryBalanceStatus,
  type TreasuryDatePreset,
  type TreasuryLiquidityStatus,
  type TreasurySummaryResponse,
  type TreasuryVendorBalance,
} from "@/lib/treasury-summary";
import { format } from "date-fns";
import {
  AlertCircle,
  ArrowUpRight,
  Banknote,
  BarChart3,
  Cable,
  CreditCard,
  Dices,
  GraduationCap,
  History,
  Lightbulb,
  MinusCircle,
  PlusCircle,
  RefreshCw,
  Smartphone,
  Search,
  Settings2,
  Tv,
  TrendingUp,
  Users,
  Wallet,
  Wifi,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const TREASURY_THRESHOLD_KEY = "treasury_low_balance_threshold";
const TREASURY_LIQUIDITY_KEY = "treasury_liquidity_thresholds";

type VendorTxnKey = "smeplug" | "plustive" | "mobilenig" | "pairgate" | "flutterwave";

interface TreasuryTransaction {
  id: string;
  reference?: string | null;
  transaction_type?: string | null;
  amount?: number | null;
  created_at: string;
  profiles?: {
    full_name?: string | null;
    email?: string | null;
  } | null;
}

interface VendorTransaction {
  id: string;
  vendor: VendorTxnKey;
  reference: string;
  type: "debit" | "credit" | string;
  service?: string;
  description?: string;
  amount: number;
  balanceAfter?: number | null;
  status: string;
  createdAt: string;
  userId?: string | null;
  userName?: string | null;
  userEmail?: string | null;
}

interface TreasuryDashboardInsights {
  dailyVolume: Array<{ date: string; label: string; amount: number }>;
  servicePerformance: Array<{ key: string; label: string; amount: number; count: number }>;
  revenueByService: Array<{ name: string; value: number }>;
}

interface TreasuryRevenueResponse {
  success: boolean;
  error?: string;
  data?: Array<{
    revenue_amount: number;
    transaction_type: string;
    transaction_status?: string | null;
  }>;
}

interface VendorWalletHistoryResponse {
  success: boolean;
  error?: string;
  message?: string;
  transactions?: Record<string, unknown>[];
}

const TREASURY_SERVICE_LABELS: Record<string, string> = {
  airtime: "Airtime",
  data: "Data",
  electricity: "Electricity",
  cable_tv: "Cable TV",
  betting: "Betting",
  education: "Education",
  transfer: "Transfers",
  funding: "Fund Wallet",
  other: "Other",
};

const TREASURY_SERVICE_COLORS = [
  "hsl(var(--primary))",
  "hsl(var(--chart-2))",
  "hsl(var(--chart-3))",
  "hsl(var(--chart-4))",
  "hsl(var(--chart-5))",
  "hsl(142 76% 36%)",
  "hsl(28 92% 55%)",
  "hsl(200 80% 50%)",
  "hsl(var(--muted-foreground))",
];

function treasuryServiceKey(type: string | null | undefined): string {
  const normalized = (type || "").toLowerCase().replace(/-/g, "_");
  if (normalized.includes("airtime")) return "airtime";
  if (normalized.includes("data")) return "data";
  if (normalized.includes("electric")) return "electricity";
  if (normalized.includes("cable")) return "cable_tv";
  if (normalized.includes("betting")) return "betting";
  if (normalized.includes("education") || normalized.includes("exam")) return "education";
  if (normalized.includes("transfer")) return "transfer";
  if (normalized.includes("fund") || normalized.includes("wallet") || normalized.includes("deposit")) return "funding";
  return "other";
}

const VENDOR_LABELS: Record<VendorTxnKey, string> = {
  smeplug: "SMEPLUG",
  plustive: "Plustive Impact",
  mobilenig: "MobileNig",
  pairgate: "PairGate",
  flutterwave: "Flutterwave",
};

const VENDOR_BALANCE_CACHE_KEY = "netpay_treasury_vendor_balances";

function isCountedTreasuryVendor(vendor: { balance: number | null; status: TreasuryBalanceStatus }) {
  return vendor.balance != null && (vendor.status === "ok" || vendor.status === "low" || vendor.status === "critical");
}

function readCachedVendorBalances(): TreasuryVendorBalance[] {
  if (typeof sessionStorage === "undefined") return [];
  try {
    const parsed = JSON.parse(sessionStorage.getItem(VENDOR_BALANCE_CACHE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed as TreasuryVendorBalance[] : [];
  } catch {
    return [];
  }
}

function writeCachedVendorBalances(vendors: TreasuryVendorBalance[]) {
  if (typeof sessionStorage === "undefined") return;
  const live = vendors.filter(isCountedTreasuryVendor);
  if (!live.length) return;
  sessionStorage.setItem(VENDOR_BALANCE_CACHE_KEY, JSON.stringify(live));
}

function applyCachedVendorBalances(vendors: TreasuryVendorBalance[]): TreasuryVendorBalance[] {
  const cached = readCachedVendorBalances();
  return vendors.map((vendor) => {
    if (vendor.balance != null) return vendor;
    const previous = cached.find((item) => item.key === vendor.key);
    if (!previous || previous.balance == null) return vendor;
    return {
      ...vendor,
      balance: previous.balance,
      status: previous.status === "error" || previous.status === "unconfigured" ? "ok" : previous.status,
      syncError: vendor.syncError
        ? `${vendor.syncError} Showing last synced balance.`
        : "Showing last synced balance.",
    };
  });
}

function getEbillsServiceLabel(service: string): string {
  switch (service) {
    case "electricity":
      return "Electricity";
    case "betting":
      return "Betting";
    case "cable_tv":
      return "Cable TV";
    case "education":
      return "Education";
    case "data":
      return "Data";
    case "airtime":
      return "Airtime";
    default:
      return service;
  }
}

function mapWalletHistoryTx(
  vendor: VendorTxnKey,
  tx: Record<string, unknown>,
  index: number,
): VendorTransaction {
  const transId = String(tx.transaction_id || tx.trans_id || tx.id || tx.reference || `${vendor}-${index}`);
  const transType = String(tx.type || "CR");
  const isDebit = transType === "DR" || transType === "debit";
  const amount = Math.abs(parseFloat(String(tx.amount || "0")));
  const date = String(tx.date || tx.created_at || new Date().toISOString());
  const balanceRaw = tx.final_balance ?? tx.balance ?? tx.initial_balance;

  return {
    id: transId,
    vendor,
    reference: transId,
    type: isDebit ? "debit" : "credit",
    service: String(tx.service || ""),
    description: String(tx.description || "Wallet transaction"),
    amount,
    balanceAfter: balanceRaw != null ? parseFloat(String(balanceRaw)) : null,
    status: String(tx.status || "completed"),
    createdAt: date,
  };
}

const PROVIDER_SERVICE_TABLES = [
  { table: "airtime_transactions", service: "airtime" },
  { table: "data_transactions", service: "data" },
  { table: "electricity_transactions", service: "electricity" },
  { table: "cable_tv_transactions", service: "cable_tv" },
  { table: "betting_transactions", service: "betting" },
] as const;

function mapProviderPurchaseTx(
  tx: Record<string, unknown>,
  vendor: VendorTxnKey,
  service: string,
): VendorTransaction {
  const detail =
    tx.meter_number ||
    tx.phone_number ||
    tx.account_number ||
    tx.smartcard_number ||
    tx.customer_name ||
    tx.plan_name ||
    tx.network ||
    tx.betting_provider ||
    tx.provider;

  return {
    id: String(tx.id || tx.reference),
    vendor,
    reference: String(tx.reference || tx.id),
    type: "debit",
    service,
    description: detail ? String(detail) : getEbillsServiceLabel(service),
    amount: Math.abs(Number(tx.amount ?? tx.purchase_amount ?? 0)),
    balanceAfter: tx.balance_after != null ? Number(tx.balance_after) : null,
    status: String(tx.status || "unknown"),
    createdAt: String(tx.created_at || ""),
    userId: typeof tx.user_id === "string" ? tx.user_id : null,
    userName: null,
    userEmail: null,
  };
}

async function fetchProviderPurchaseTransactions(vendor: VendorTxnKey): Promise<VendorTransaction[]> {
  const dynamicClient = supabase as SupabaseClient;
  const results = await Promise.allSettled(
    PROVIDER_SERVICE_TABLES.map(async ({ table, service }) => {
      const { data, error } = await dynamicClient
        .from(table)
        .select("*")
        .eq("vending_provider", vendor)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw new Error(`${table} lookup failed: ${error.message}`);
      return (data || []).map((row) => mapProviderPurchaseTx(row as Record<string, unknown>, vendor, service));
    }),
  );

  const transactions = results.flatMap((result) => result.status === "fulfilled" ? result.value : [])
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  if (!transactions.length && results.every((result) => result.status === "rejected")) {
    const errors = results
      .filter((result): result is PromiseRejectedResult => result.status === "rejected")
      .map((result) => result.reason instanceof Error ? result.reason.message : String(result.reason));
    throw new Error(errors.join("; "));
  }

  if (!transactions.length) return transactions;

  const userIds = Array.from(new Set(
    transactions.map((transaction) => transaction.userId).filter((id): id is string => Boolean(id)),
  ));
  if (!userIds.length) return transactions;

  const { data: profiles, error: profilesError } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .in("id", userIds);
  if (profilesError) throw profilesError;

  const profileById = new Map(
    (profiles || []).map((profile) => [profile.id, profile]),
  );
  return transactions.map((transaction) => {
    const profile = transaction.userId ? profileById.get(transaction.userId) : undefined;
    return {
      ...transaction,
      userName: profile?.full_name,
      userEmail: profile?.email,
    };
  });
}

function mapFlutterwaveFundingTx(tx: Record<string, unknown>): VendorTransaction {
  const profiles = tx.profiles as { full_name?: string | null; email?: string | null } | null | undefined;

  return {
    id: String(tx.id),
    vendor: "flutterwave",
    reference: String(tx.reference || tx.id),
    type: "credit",
    service: "wallet_funding",
    description: tx.account_name ? String(tx.account_name) : "Flutterwave checkout",
    amount: Number(tx.amount ?? 0),
    balanceAfter: null,
    status: String(tx.status || "unknown"),
    createdAt: String(tx.created_at),
    userName: profiles?.full_name,
    userEmail: profiles?.email,
  };
}

async function fetchFlutterwaveVendorTransactions(): Promise<VendorTransaction[]> {
  const { data, error } = await supabase
    .from("funding_transactions")
    .select(`
      id,
      reference,
      amount,
      status,
      bank_name,
      account_name,
      account_number,
      created_at,
      profiles:user_id (
        full_name,
        email
      )
    `)
    .ilike("bank_name", "%flutterwave%")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) throw error;

  return (data || []).map((row) => mapFlutterwaveFundingTx(row as Record<string, unknown>));
}

function ledgerTypeLabel(type: string | null | undefined): string {
  return (type || "unknown").replace(/_/g, " ");
}

function activityStatusForType(type: string | null | undefined): { label: string; variant: "default" | "secondary" | "outline" } {
  const t = (type || "").toLowerCase();
  if (t.includes("refund")) return { label: "Refund", variant: "secondary" };
  if (t.includes("fee")) return { label: "Fee", variant: "outline" };
  if (t.includes("credit") || t.includes("funding") || t.includes("fund")) return { label: "Credit", variant: "default" };
  if (t.includes("debit") || t.includes("purchase") || t.includes("transfer")) return { label: "Debit", variant: "secondary" };
  return { label: "Recorded", variant: "outline" };
}

function balanceStatusBadge(status: TreasuryBalanceStatus) {
  switch (status) {
    case "ok":
      return <Badge className="bg-green-100 text-green-800 border-green-200">Healthy</Badge>;
    case "low":
      return <Badge className="bg-amber-100 text-amber-800 border-amber-200">Low Balance</Badge>;
    case "critical":
      return <Badge variant="destructive">Critical</Badge>;
    case "unconfigured":
      return <Badge variant="outline">Not Configured</Badge>;
    default:
      return <Badge variant="destructive">Unavailable</Badge>;
  }
}

function liquidityStatusBadge(status: TreasuryLiquidityStatus) {
  switch (status) {
    case "healthy":
      return <Badge className="bg-green-100 text-green-800 border-green-200">Healthy</Badge>;
    case "moderate":
      return <Badge className="bg-sky-100 text-sky-800 border-sky-200">Moderate</Badge>;
    case "low":
      return <Badge className="bg-amber-100 text-amber-800 border-amber-200">Low Liquidity</Badge>;
    case "critical":
      return <Badge variant="destructive">Critical Liquidity</Badge>;
    default:
      return <Badge variant="outline">Unknown</Badge>;
  }
}

export default function Treasury() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const [datePreset, setDatePreset] = useState<TreasuryDatePreset>("today");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");

  const [summary, setSummary] = useState<TreasurySummaryResponse | null>(null);
  const [alerts, setAlerts] = useState<TreasuryAlert[]>([]);
  const [vendors, setVendors] = useState<TreasuryVendorBalance[]>([]);
  const [ledgerMismatches, setLedgerMismatches] = useState<LedgerBalanceMismatch[]>([]);
  const [reconcileUserId, setReconcileUserId] = useState<string | null>(null);
  const [reconcileDialogOpen, setReconcileDialogOpen] = useState(false);
  const [lowThresholdInput, setLowThresholdInput] = useState("5000");
  const [criticalThresholdInput, setCriticalThresholdInput] = useState("2000");
  const [healthyMinInput, setHealthyMinInput] = useState("100");
  const [moderateMinInput, setModerateMinInput] = useState("75");
  const [lowMinInput, setLowMinInput] = useState("50");
  const [savingSettings, setSavingSettings] = useState(false);

  const [transactions, setTransactions] = useState<TreasuryTransaction[]>([]);
  const [loadingTransactions, setLoadingTransactions] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [dashboardInsights, setDashboardInsights] = useState<TreasuryDashboardInsights>({
    dailyVolume: [],
    servicePerformance: [],
    revenueByService: [],
  });
  const [loadingDashboardInsights, setLoadingDashboardInsights] = useState(false);

  const [selectedVendor, setSelectedVendor] = useState<VendorTxnKey>("smeplug");
  const [vendorTransactions, setVendorTransactions] = useState<VendorTransaction[]>([]);
  const [loadingVendorTransactions, setLoadingVendorTransactions] = useState(false);
  const [vendorTransactionError, setVendorTransactionError] = useState<string | null>(null);
  const [vendorTransactionSource, setVendorTransactionSource] = useState<
    "provider_history" | "provider_account" | "platform_purchases" | null
  >(null);
  const [vendorSearchQuery, setVendorSearchQuery] = useState("");
  const [vendorStatusFilter, setVendorStatusFilter] = useState("all");
  const [vendorServiceFilter, setVendorServiceFilter] = useState("all");
  const [vendorPage, setVendorPage] = useState(1);
  const [vendorTransIdSearch, setVendorTransIdSearch] = useState("");
  const [activeTab, setActiveTab] = useState("overview");

  const metrics = summary?.metrics;
  const bankGateway = summary?.bank_gateway;
  const bands = summary?.settings?.liquidity_bands;

  const fetchRecentTransactions = useCallback(async () => {
    setLoadingTransactions(true);
    try {
      const { data, error } = await supabase
        .from("user_transactions")
        .select(`
          id,
          reference,
          transaction_type,
          amount,
          created_at,
          profiles:user_id (
            full_name,
            email
          )
        `)
        .order("created_at", { ascending: false })
        .limit(100);

      if (error) throw error;
      setTransactions((data as TreasuryTransaction[]) || []);
    } catch (error) {
      console.error("Error fetching treasury transactions:", error);
      toast({
        title: "Activity unavailable",
        description: error instanceof Error ? error.message : "Failed to load recent ledger activity",
        variant: "destructive",
      });
    } finally {
      setLoadingTransactions(false);
    }
  }, [toast]);

  const fetchDashboardInsights = useCallback(async () => {
    setLoadingDashboardInsights(true);
    try {
      const end = new Date();
      const start = new Date(end);
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - 6);

      const ledgerRows: Array<{ amount: number | null; transaction_type: string | null; created_at: string }> = [];
      let ledgerOffset = 0;
      while (true) {
        const { data, error } = await supabase
          .from("user_transactions")
          .select("amount, transaction_type, created_at")
          .gte("created_at", start.toISOString())
          .lte("created_at", end.toISOString())
          .order("created_at", { ascending: true })
          .range(ledgerOffset, ledgerOffset + 999);
        if (error) throw error;

        const page = data || [];
        ledgerRows.push(...page);
        if (page.length < 1000) break;
        ledgerOffset += 1000;
      }

      const { data: revenuePayload, error: revenueError } = await supabase.functions.invoke<TreasuryRevenueResponse>(
        "fetch-admin-platform-revenue",
        { body: { typeFilter: "all", dateFilter: "week", limit: 5000 } },
      );
      if (revenueError) throw revenueError;
      if (!revenuePayload?.success) {
        throw new Error(revenuePayload?.error || "Failed to fetch service revenue");
      }
      const revenueRows = revenuePayload.data || [];

      const dailyTotals = new Map<string, number>();
      const serviceTotals = new Map<string, { amount: number; count: number }>();
      for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
        const day = new Date(start);
        day.setDate(start.getDate() + dayOffset);
        dailyTotals.set(format(day, "yyyy-MM-dd"), 0);
      }
      for (const row of ledgerRows) {
        const amount = Math.abs(Number(row.amount || 0));
        const dayKey = format(new Date(row.created_at), "yyyy-MM-dd");
        dailyTotals.set(dayKey, (dailyTotals.get(dayKey) || 0) + amount);

        const key = treasuryServiceKey(row.transaction_type);
        const current = serviceTotals.get(key) || { amount: 0, count: 0 };
        current.amount += amount;
        current.count += 1;
        serviceTotals.set(key, current);
      }

      const revenueTotals = new Map<string, number>();
      for (const row of revenueRows) {
        if (row.transaction_status && row.transaction_status !== "completed") continue;
        const key = treasuryServiceKey(row.transaction_type);
        revenueTotals.set(key, (revenueTotals.get(key) || 0) + Number(row.revenue_amount || 0));
      }

      const serviceKeys = ["airtime", "data", "electricity", "cable_tv", "betting", "education", "transfer", "funding"];
      setDashboardInsights({
        dailyVolume: Array.from(dailyTotals, ([date, amount]) => ({
          date,
          label: format(new Date(`${date}T12:00:00`), "MMM d"),
          amount,
        })),
        servicePerformance: serviceKeys.map((key) => ({
          key,
          label: TREASURY_SERVICE_LABELS[key],
          amount: serviceTotals.get(key)?.amount || 0,
          count: serviceTotals.get(key)?.count || 0,
        })),
        revenueByService: Array.from(revenueTotals, ([key, value]) => ({
          name: TREASURY_SERVICE_LABELS[key] || TREASURY_SERVICE_LABELS.other,
          value,
        })).filter((row) => row.value > 0),
      });
    } catch (error) {
      console.error("Treasury dashboard insights failed:", error);
      toast({
        title: "Dashboard trends unavailable",
        description: error instanceof Error ? error.message : "Could not load service and volume trends",
        variant: "destructive",
      });
      setDashboardInsights({ dailyVolume: [], servicePerformance: [], revenueByService: [] });
    } finally {
      setLoadingDashboardInsights(false);
    }
  }, [toast]);

  const fetchTreasurySummary = useCallback(async () => {
    const body: Record<string, string> = { preset: datePreset };
    if (datePreset === "custom") {
      if (customStart) body.startDate = new Date(customStart).toISOString();
      if (customEnd) body.endDate = new Date(`${customEnd}T23:59:59`).toISOString();
    }

    const { data, error } = await invokeAuthedFunction("get-treasury-summary", { body });
    if (error) {
      let detail = error.message || "Could not load treasury summary";
      const context = (error as { context?: Response }).context;
      if (context && typeof context.json === "function") {
        try {
          const payload = await context.json();
          if (payload?.error) detail = String(payload.error);
        } catch {
          // keep status text
        }
      }
      throw new Error(detail);
    }
    if (!data?.success) throw new Error(data?.error || "Failed to load treasury summary");

    const payload = data as TreasurySummaryResponse;
    const incomingVendors = (payload.vendors || []) as Array<TreasuryVendorBalance & { key: string }>;
    let nextVendors = incomingVendors.filter(
      (vendor): vendor is TreasuryVendorBalance =>
        vendor.key === "smeplug" ||
        vendor.key === "plustive" ||
        vendor.key === "mobilenig" ||
        vendor.key === "pairgate",
    );

    if (!nextVendors.some((vendor) => vendor.key === "pairgate")) {
      nextVendors = [
        ...nextVendors,
        {
          key: "pairgate",
          label: "PairGate",
          balance: null,
          status: "error",
          role: "Betting wallet float",
          detailPath: "/betting",
          estimatedDaysRemaining: null,
        },
      ];
    }

    if (!nextVendors.some((vendor) => vendor.key === "plustive")) {
      const plustiveResult = await invokeAuthedFunction("fetch-plustive-balance");
      const plustiveError = plustiveResult.error
        ? plustiveResult.error.message
        : plustiveResult.data?.success === false
          ? String(plustiveResult.data.error || "Plustive balance unavailable")
          : "";
      const amount = Number(plustiveResult.data?.data?.balance);
      const hasAmount = !plustiveError && Number.isFinite(amount);
      const lowThreshold = Number(payload.settings?.low_balance_threshold ?? 5000);
      const criticalThreshold = Number(payload.settings?.critical_balance_threshold ?? 2000);
      const plustiveStatus: TreasuryBalanceStatus = !hasAmount
        ? /not configured|missing/i.test(plustiveError) ? "unconfigured" : "error"
        : amount <= criticalThreshold
          ? "critical"
          : amount <= lowThreshold
            ? "low"
            : "ok";
      nextVendors = [
        ...nextVendors,
        {
          key: "plustive",
          label: "Plustive Impact",
          balance: hasAmount ? amount : null,
          status: plustiveStatus,
          role: "Airtime, data, and bill vending",
          detailPath: "/plustive",
          estimatedDaysRemaining: null,
        },
      ];
    }

    nextVendors = applyCachedVendorBalances(nextVendors);
    writeCachedVendorBalances(nextVendors);

    if (payload.metrics) {
      const vendorWalletTotal = nextVendors.filter(isCountedTreasuryVendor).reduce((sum, vendor) => sum + Number(vendor.balance), 0);
      const bank = payload.metrics.bank_gateway_balance ?? 0;
      payload.metrics.vendor_wallet_total = vendorWalletTotal;
      payload.metrics.total_treasury_assets = (Number.isFinite(bank) ? bank : 0) + vendorWalletTotal;
    }

    setSummary(payload);
    setVendors(nextVendors);
    setAlerts(
      (payload.alerts || []).filter((alert) => {
        if (alert.vendor === "ebills" || alert.vendor === "payvessel") return false;
        if (alert.vendor === "pairgate" && alert.code === "vendor_sync") {
          const pairgate = nextVendors.find((vendor) => vendor.key === "pairgate");
          return !pairgate || pairgate.balance == null;
        }
        return true;
      }),
    );
    setLedgerMismatches((payload.mismatches as LedgerBalanceMismatch[]) || []);

    if (payload.settings) {
      setLowThresholdInput(String(payload.settings.low_balance_threshold));
      setCriticalThresholdInput(String(payload.settings.critical_balance_threshold));
      setHealthyMinInput(String(payload.settings.liquidity_bands.healthy_min_pct));
      setModerateMinInput(String(payload.settings.liquidity_bands.moderate_min_pct));
      setLowMinInput(String(payload.settings.liquidity_bands.low_min_pct));
    }

    setLastSyncedAt(payload.synced_at ? new Date(payload.synced_at) : new Date());
  }, [customEnd, customStart, datePreset]);

  const fetchVendorTransactions = useCallback(async () => {
    setLoadingVendorTransactions(true);
    setVendorTransactionError(null);
    setVendorTransactionSource(null);
    try {
      if (selectedVendor === "flutterwave") {
        const rows = await fetchFlutterwaveVendorTransactions();
        setVendorTransactions(rows);
        setVendorTransactionSource("provider_account");
        return;
      }

      if (selectedVendor === "plustive" || selectedVendor === "pairgate") {
        setVendorTransactions(await fetchProviderPurchaseTransactions(selectedVendor));
        setVendorTransactionSource("platform_purchases");
        return;
      }

      let historyRows: VendorTransaction[] = [];
      let historyError: Error | null = null;
      try {
        const functionName = selectedVendor === "smeplug"
          ? "fetch-smeplug-wallet-history"
          : MOBILENIG_GATEWAY_FUNCTION;
        const payload = selectedVendor === "mobilenig"
          ? mobilenigActions.walletHistory(
              vendorTransIdSearch.trim()
                ? { trans_id: vendorTransIdSearch.trim() }
                  : { page: vendorPage, per_page: 10 },
            )
          : vendorTransIdSearch.trim()
            ? { trans_id: vendorTransIdSearch.trim() }
            : { page: vendorPage, per_page: 10 };

        const { data, error } = await invokeAuthedFunction<VendorWalletHistoryResponse>(functionName, {
          body: payload,
        });
        if (error) throw error;
        if (!data?.success) {
          throw new Error(data?.error || data?.message || "Provider wallet history request failed");
        }
        historyRows = (data.transactions || []).map((tx, index) =>
          mapWalletHistoryTx(selectedVendor, tx, index),
        );
      } catch (error) {
        historyError = error instanceof Error ? error : new Error(String(error));
        console.error(`${VENDOR_LABELS[selectedVendor]} wallet history failed:`, error);
      }

      if (historyRows.length) {
        setVendorTransactions(historyRows);
        setVendorTransactionSource("provider_history");
        return;
      }

      try {
        const searchId = vendorTransIdSearch.trim().toLowerCase();
        const purchaseRows = (await fetchProviderPurchaseTransactions(selectedVendor)).filter((row) =>
          !searchId || row.reference.toLowerCase().includes(searchId) || row.id.toLowerCase().includes(searchId),
        );
        if (!purchaseRows.length && historyError) throw historyError;
        setVendorTransactions(purchaseRows);
        setVendorTransactionSource("platform_purchases");
      } catch (error) {
        if (historyError) {
          const purchaseError = error instanceof Error ? error.message : String(error);
          throw new Error(`${historyError.message}. Platform purchase fallback failed: ${purchaseError}`);
        }
        throw error;
      }
    } catch (error) {
      console.error("Error fetching vendor transactions:", error);
      setVendorTransactions([]);
      setVendorTransactionError(error instanceof Error ? error.message : "Failed to fetch vendor transactions");
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to fetch vendor transactions",
        variant: "destructive",
      });
    } finally {
      setLoadingVendorTransactions(false);
    }
  }, [selectedVendor, toast, vendorPage, vendorTransIdSearch]);

  useEffect(() => {
    if (activeTab === "vendor-txns") {
      void fetchVendorTransactions();
    }
  }, [activeTab, fetchVendorTransactions]);

  const loadTreasury = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        await Promise.all([
          fetchTreasurySummary(),
          fetchRecentTransactions(),
          fetchDashboardInsights(),
        ]);
      } catch (error) {
        console.error("Treasury load failed:", error);
        toast({
          title: "Error",
          description: error instanceof Error ? error.message : "Failed to load treasury data",
          variant: "destructive",
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [fetchDashboardInsights, fetchRecentTransactions, fetchTreasurySummary, toast],
  );

  useEffect(() => {
    const init = async () => {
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

      await loadTreasury();
    };

    void init();
  }, [loadTreasury, navigate, toast]);

  const skipNextDateEffect = useRef(true);
  useEffect(() => {
    if (skipNextDateEffect.current) {
      skipNextDateEffect.current = false;
      return;
    }
    void fetchTreasurySummary().catch((error) => {
      console.error(error);
      toast({
        title: "Summary refresh failed",
        description: error instanceof Error ? error.message : "Could not refresh period metrics",
        variant: "destructive",
      });
    });
  }, [datePreset, customStart, customEnd, fetchTreasurySummary, toast]);

  const saveTreasurySettings = async () => {
    const low = Number(lowThresholdInput);
    const critical = Number(criticalThresholdInput);
    const healthy = Number(healthyMinInput);
    const moderate = Number(moderateMinInput);
    const lowBand = Number(lowMinInput);

    if (![low, critical, healthy, moderate, lowBand].every((n) => Number.isFinite(n) && n >= 0)) {
      toast({
        title: "Invalid settings",
        description: "Enter valid non-negative numbers",
        variant: "destructive",
      });
      return;
    }
    if (!(healthy >= moderate && moderate >= lowBand)) {
      toast({
        title: "Invalid liquidity bands",
        description: "Require Healthy ≥ Moderate ≥ Low (percentage floors)",
        variant: "destructive",
      });
      return;
    }

    setSavingSettings(true);
    try {
      const { error: thresholdError } = await supabase.from("app_settings").upsert(
        {
          setting_key: TREASURY_THRESHOLD_KEY,
          setting_value: { threshold: low, critical_threshold: critical },
          setting_category: "system",
          description: "Vendor wallet low/critical balance alerts (NGN). Flutterwave is bank/gateway, not vending float.",
        },
        { onConflict: "setting_key" },
      );
      if (thresholdError) throw thresholdError;

      const { error: liquidityError } = await supabase.from("app_settings").upsert(
        {
          setting_key: TREASURY_LIQUIDITY_KEY,
          setting_value: {
            healthy_min_pct: healthy,
            moderate_min_pct: moderate,
            low_min_pct: lowBand,
            bank_gateway_source: "flutterwave",
          },
          setting_category: "system",
          description: "Liquidity coverage bands (%). Bank/gateway balance is read from Flutterwave API.",
        },
        { onConflict: "setting_key" },
      );
      if (liquidityError) throw liquidityError;

      toast({ title: "Saved", description: "Treasury thresholds updated" });
      await fetchTreasurySummary();
    } catch (error) {
      console.error("Failed to save treasury settings:", error);
      toast({
        title: "Error",
        description: "Failed to save treasury settings",
        variant: "destructive",
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const filteredTransactions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return transactions.filter((txn) => {
      const matchesType = typeFilter === "all" || txn.transaction_type === typeFilter;
      if (!matchesType) return false;
      if (!query) return true;
      return (
        txn.reference?.toLowerCase().includes(query) ||
        txn.transaction_type?.toLowerCase().includes(query) ||
        txn.profiles?.full_name?.toLowerCase().includes(query) ||
        txn.profiles?.email?.toLowerCase().includes(query)
      );
    });
  }, [transactions, searchQuery, typeFilter]);

  const transactionTypes = useMemo(() => {
    const types = new Set<string>();
    for (const txn of transactions) {
      if (txn.transaction_type) types.add(txn.transaction_type);
    }
    return Array.from(types).sort();
  }, [transactions]);

  const showVendorUserColumn =
    selectedVendor === "flutterwave" || vendorTransactionSource === "platform_purchases";
  const vendorTableColSpan = showVendorUserColumn ? 9 : 8;

  const vendorServiceTypes = useMemo(() => {
    const types = new Set<string>();
    for (const txn of vendorTransactions) {
      if (txn.service) types.add(txn.service);
    }
    return Array.from(types).sort();
  }, [vendorTransactions]);

  const filteredVendorTransactions = useMemo(() => {
    const query = vendorSearchQuery.trim().toLowerCase();
    return vendorTransactions.filter((txn) => {
      const matchesStatus =
        vendorStatusFilter === "all" || txn.status.toLowerCase() === vendorStatusFilter.toLowerCase();
      const matchesService = vendorServiceFilter === "all" || txn.service === vendorServiceFilter;
      if (!matchesStatus || !matchesService) return false;
      if (!query) return true;
      return (
        txn.reference.toLowerCase().includes(query) ||
        txn.description?.toLowerCase().includes(query) ||
        txn.service?.toLowerCase().includes(query) ||
        txn.userName?.toLowerCase().includes(query) ||
        txn.userEmail?.toLowerCase().includes(query)
      );
    });
  }, [vendorTransactions, vendorSearchQuery, vendorStatusFilter, vendorServiceFilter]);

  const vendorTransactionsPerPage = 10;
  const serverPaginatedVendorHistory = vendorTransactionSource === "provider_history";
  const vendorTotalPages = serverPaginatedVendorHistory
    ? 10
    : Math.max(1, Math.ceil(filteredVendorTransactions.length / vendorTransactionsPerPage));
  const visibleVendorTransactions = serverPaginatedVendorHistory
    ? filteredVendorTransactions
    : filteredVendorTransactions.slice(
        (vendorPage - 1) * vendorTransactionsPerPage,
        vendorPage * vendorTransactionsPerPage,
      );

  const coveragePct = metrics?.liquidity_coverage_pct ?? null;
  const gaugeValue = coveragePct == null ? 0 : Math.max(0, Math.min(150, coveragePct));
  const gaugeProgress = (gaugeValue / 150) * 100;

  const legacyOverviewCards = (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-lg font-semibold">Financial overview</h2>
          <p className="text-sm text-muted-foreground">
            Bank/gateway float from Flutterwave · vendor float excludes failed syncs
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label className="text-xs">Period</Label>
            <Select value={datePreset} onValueChange={(v) => setDatePreset(v as TreasuryDatePreset)}>
              <SelectTrigger className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TREASURY_DATE_PRESETS.map((preset) => (
                  <SelectItem key={preset.value} value={preset.value}>
                    {preset.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {datePreset === "custom" && (
            <>
              <div className="space-y-1">
                <Label className="text-xs">Start</Label>
                <Input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">End</Label>
                <Input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
              </div>
            </>
          )}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Treasury Assets</CardDescription>
            <CardTitle className="text-2xl">
              {loading ? <Skeleton className="h-8 w-28" /> : formatNaira(metrics?.total_treasury_assets || 0)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              FLW + synced vendors · updated {lastSyncedAt ? format(lastSyncedAt, "HH:mm") : "—"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <Banknote className="h-4 w-4" /> Bank / Gateway (Flutterwave)
            </CardDescription>
            <CardTitle className="text-2xl">
              {loading ? (
                <Skeleton className="h-8 w-28" />
              ) : bankGateway?.available != null && bankGateway.status !== "error" ? (
                formatNaira(bankGateway.available)
              ) : (
                "—"
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {bankGateway && balanceStatusBadge(bankGateway.status)}
            <Link to="/flutterwave" className="text-sm text-primary inline-flex items-center gap-1 hover:underline">
              Open Flutterwave <ArrowUpRight className="h-3 w-3" />
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <Wallet className="h-4 w-4" /> Vendor Wallet Total
            </CardDescription>
            <CardTitle className="text-2xl">
              {loading ? <Skeleton className="h-8 w-28" /> : formatNaira(metrics?.vendor_wallet_total || 0)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">Only successfully synced provider balances</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <Users className="h-4 w-4" /> Customer Wallet Liability
            </CardDescription>
            <CardTitle className="text-2xl">
              {loading ? <Skeleton className="h-8 w-28" /> : formatNaira(metrics?.customer_wallet_liability || 0)}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-sm text-muted-foreground">
              {(metrics?.wallet_count || 0).toLocaleString()} wallets (ledger)
            </p>
            {!loading && (metrics?.ledger_mismatch_count || 0) > 0 && (
              <Alert variant="destructive" className="py-2">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription className="text-xs space-y-2">
                  <p>
                    {metrics?.ledger_mismatch_count} profile cache mismatch
                    {metrics?.ledger_mismatch_count === 1 ? "" : "es"}.{" "}
                    <Link to="/ledger#balance-drift" className="underline font-medium">
                      Review in Ledger
                    </Link>
                  </p>
                  {ledgerMismatches.slice(0, 2).map((row) => (
                    <div key={row.user_id} className="flex items-center justify-between gap-2">
                      <span>
                        {row.full_name || row.email || row.user_id.slice(0, 8)} · drift {formatNaira(row.drift)}
                      </span>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => {
                          setReconcileUserId(row.user_id);
                          setReconcileDialogOpen(true);
                        }}
                      >
                        View
                      </Button>
                    </div>
                  ))}
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Available Liquidity</CardDescription>
            <CardTitle className="text-2xl">
              {loading ? <Skeleton className="h-8 w-28" /> : formatNaira(metrics?.available_liquidity || 0)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Assets − (liability + pending refunds {formatNaira(metrics?.pending_refund_obligations || 0)})
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardDescription>Liquidity Coverage</CardDescription>
              {!loading && metrics && liquidityStatusBadge(metrics.liquidity_status)}
            </div>
            <CardTitle className="text-2xl">
              {loading ? (
                <Skeleton className="h-8 w-28" />
              ) : coveragePct != null ? (
                `${coveragePct.toFixed(1)}%`
              ) : (
                "—"
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <Progress value={gaugeProgress} className="h-2" />
            <p className="text-xs text-muted-foreground">
              Bands: Healthy ≥{bands?.healthy_min_pct ?? 100}% · Moderate ≥{bands?.moderate_min_pct ?? 75}% · Low ≥
              {bands?.low_min_pct ?? 50}%
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4" /> Platform Revenue (period)
            </CardDescription>
            <CardTitle className="text-2xl">
              {loading ? <Skeleton className="h-8 w-28" /> : formatNaira(metrics?.platform_revenue_period || 0)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Link to="/platform-revenue" className="text-sm text-primary inline-flex items-center gap-1 hover:underline">
              All-time {formatNaira(metrics?.platform_revenue_all_time || 0)} <ArrowUpRight className="h-3 w-3" />
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Net Profit (period)</CardDescription>
            <CardTitle className="text-2xl">
              {loading ? <Skeleton className="h-8 w-28" /> : formatNaira(metrics?.net_profit_period || 0)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Revenue − tracked expenses ({formatNaira(metrics?.platform_expenses_period || 0)})
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Transactions (period)</CardDescription>
            <CardTitle className="text-2xl">
              {loading ? <Skeleton className="h-8 w-20" /> : (metrics?.txn_count_period || 0).toLocaleString()}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">Volume {formatNaira(metrics?.txn_volume_period || 0)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Funding (completed)</CardDescription>
            <CardTitle className="text-2xl">
              {loading ? <Skeleton className="h-8 w-28" /> : formatNaira(metrics?.funding_volume_period || 0)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              {(metrics?.funding_count_period || 0).toLocaleString()} completed fundings
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Vendor spend (period)</CardDescription>
            <CardTitle className="text-2xl">
              {loading ? <Skeleton className="h-8 w-28" /> : formatNaira(metrics?.vendor_spend_volume_period || 0)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              {(metrics?.vendor_spend_count_period || 0).toLocaleString()} successful purchases
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>7-day avg daily spend</CardDescription>
            <CardTitle className="text-2xl">
              {loading ? <Skeleton className="h-8 w-28" /> : formatNaira(metrics?.avg_daily_vendor_spend_7d || 0)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">Used for vendor runway estimates</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );

  const serviceIcons = {
    airtime: Smartphone,
    data: Wifi,
    electricity: Zap,
    cable_tv: Cable,
    betting: Dices,
    education: GraduationCap,
    transfer: ArrowUpRight,
    funding: Wallet,
  };

  const overviewCards = (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-lg font-semibold">Treasury Overview</h2>
          <p className="text-sm text-muted-foreground">
            {lastSyncedAt ? `Updated ${format(lastSyncedAt, "h:mm a")}` : "Financial operations and liquidity"}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label className="text-xs">Period</Label>
            <Select value={datePreset} onValueChange={(value) => setDatePreset(value as TreasuryDatePreset)}>
              <SelectTrigger className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TREASURY_DATE_PRESETS.map((preset) => (
                  <SelectItem key={preset.value} value={preset.value}>{preset.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {datePreset === "custom" && (
            <>
              <div className="space-y-1">
                <Label className="text-xs">Start</Label>
                <Input type="date" value={customStart} onChange={(event) => setCustomStart(event.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">End</Label>
                <Input type="date" value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} />
              </div>
            </>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { label: "Total Platform Volume", value: metrics?.txn_volume_period || 0, icon: BarChart3, detail: `${(metrics?.txn_count_period || 0).toLocaleString()} transactions` },
          { label: "Total Revenue", value: metrics?.platform_revenue_period || 0, icon: Wallet, detail: `All-time ${formatNaira(metrics?.platform_revenue_all_time || 0)}` },
          { label: "Net Profit", value: metrics?.net_profit_period || 0, icon: TrendingUp, detail: `Tracked expenses ${formatNaira(metrics?.platform_expenses_period || 0)}` },
          { label: "Customer Wallet Liability", value: metrics?.customer_wallet_liability || 0, icon: Users, detail: `${(metrics?.wallet_count || 0).toLocaleString()} customer wallets` },
          { label: "Available Treasury Liquidity", value: metrics?.available_liquidity || 0, icon: Banknote, detail: `Coverage ${coveragePct == null ? "—" : `${coveragePct.toFixed(1)}%`}` },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label} className="relative overflow-hidden border-primary/15 bg-gradient-to-br from-card to-primary/5">
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center gap-2">
                  <Icon className="h-4 w-4 text-primary" />
                  {item.label}
                </CardDescription>
                <CardTitle className="text-xl xl:text-2xl">
                  {loading ? <Skeleton className="h-7 w-28" /> : formatNaira(item.value)}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">{item.detail}</CardContent>
            </Card>
          );
        })}
      </div>

      {!loading && metrics && !metrics.ledger_summary_available && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            Ledger summary unavailable — showing profile cache totals. Open{" "}
            <Link to="/ledger" className="underline font-medium">Ledger</Link> or redeploy{" "}
            <code className="text-xs">get-ledger-summary</code>.
          </AlertDescription>
        </Alert>
      )}
      {!loading && (metrics?.ledger_mismatch_count || 0) > 0 && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{metrics?.ledger_mismatch_count} wallet balance mismatch(es) need review.</span>
            <div className="flex flex-wrap gap-2">
              <Link to="/ledger#balance-drift" className="self-center font-medium underline">Open Ledger</Link>
              {ledgerMismatches.slice(0, 2).map((row) => (
                <Button
                  key={row.user_id}
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setReconcileUserId(row.user_id);
                    setReconcileDialogOpen(true);
                  }}
                >
                  Reconcile {row.full_name || row.email || row.user_id.slice(0, 8)}
                </Button>
              ))}
            </div>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-6">
          <CardHeader>
            <CardTitle>Transaction Volume</CardTitle>
            <CardDescription>Daily wallet ledger activity over the last 7 days</CardDescription>
          </CardHeader>
          <CardContent>
            {loadingDashboardInsights ? (
              <Skeleton className="h-[230px] w-full" />
            ) : dashboardInsights.dailyVolume.length ? (
              <ResponsiveContainer width="100%" height={230}>
                <AreaChart data={dashboardInsights.dailyVolume} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="treasuryVolumeFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} />
                  <YAxis width={76} tickLine={false} axisLine={false} tickFormatter={(value: number) => formatNaira(value)} />
                  <Tooltip formatter={(value) => formatNaira(Number(value))} />
                  <Area
                    type="monotone"
                    dataKey="amount"
                    name="Volume"
                    stroke="hsl(var(--primary))"
                    strokeWidth={2.5}
                    fill="url(#treasuryVolumeFill)"
                    activeDot={{ r: 5 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-[230px] items-center justify-center text-sm text-muted-foreground">
                No transaction volume available for the last 7 days.
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-4">
          <CardHeader>
            <CardTitle>Revenue by Service</CardTitle>
            <CardDescription>Completed platform revenue over the last 7 days</CardDescription>
          </CardHeader>
          <CardContent>
            {loadingDashboardInsights ? (
              <Skeleton className="h-[230px] w-full" />
            ) : dashboardInsights.revenueByService.length ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(130px,1fr)_1fr] xl:grid-cols-1 2xl:grid-cols-[minmax(130px,1fr)_1fr]">
                <div className="relative h-[210px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={dashboardInsights.revenueByService}
                        dataKey="value"
                        nameKey="name"
                        innerRadius="57%"
                        outerRadius="88%"
                        paddingAngle={2}
                      >
                        {dashboardInsights.revenueByService.map((row, index) => (
                          <Cell key={row.name} fill={TREASURY_SERVICE_COLORS[index % TREASURY_SERVICE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value) => formatNaira(Number(value))} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-lg font-bold">
                      {formatNaira(dashboardInsights.revenueByService.reduce((sum, row) => sum + row.value, 0))}
                    </span>
                    <span className="text-xs text-muted-foreground">Revenue</span>
                  </div>
                </div>
                <div className="space-y-2 self-center">
                  {dashboardInsights.revenueByService.map((row, index) => (
                    <div key={row.name} className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: TREASURY_SERVICE_COLORS[index % TREASURY_SERVICE_COLORS.length] }}
                        />
                        <span className="truncate">{row.name}</span>
                      </span>
                      <span className="font-medium">{formatNaira(row.value)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex h-[230px] items-center justify-center text-sm text-muted-foreground">
                No completed service revenue in the last 7 days.
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Lightbulb className="h-4 w-4 text-primary" /> Quick Actions
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {[
              { label: "Credit Customer Wallet", path: "/wallets", icon: PlusCircle },
              { label: "Debit Customer Wallet", path: "/wallets", icon: MinusCircle },
              { label: "Review Transactions", path: "/transactions", icon: RefreshCw },
              { label: "Manage Flutterwave", path: "/flutterwave", icon: Banknote },
              { label: "Set Data Pricing", path: "/data-plans", icon: Settings2 },
              { label: "Generate Financial Report", path: "/transactions", icon: BarChart3 },
            ].map((action) => {
              const Icon = action.icon;
              return (
                <Button key={action.label} asChild variant="outline" className="h-auto w-full justify-start gap-2 px-3 py-2 text-left">
                  <Link to={action.path}>
                    <Icon className="h-4 w-4 shrink-0 text-primary" />
                    <span className="truncate text-xs">{action.label}</span>
                    <ArrowUpRight className="ml-auto h-3 w-3 shrink-0" />
                  </Link>
                </Button>
              );
            })}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle>Service Treasury Performance</CardTitle>
            <CardDescription>Ledger activity over the last 7 days</CardDescription>
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link to="/transactions">View details <ArrowUpRight className="ml-1 h-3 w-3" /></Link>
          </Button>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-8">
            {dashboardInsights.servicePerformance.map((service) => {
              const Icon = serviceIcons[service.key as keyof typeof serviceIcons] || Wallet;
              return (
                <div key={service.key} className="rounded-lg border bg-card p-3">
                  <div className="mb-2 flex items-center gap-2 text-xs font-medium">
                    <Icon className="h-4 w-4 text-primary" />
                    <span className="truncate">{service.label}</span>
                  </div>
                  <p className="text-base font-semibold">{formatNaira(service.amount)}</p>
                  <p className="text-xs text-muted-foreground">{service.count.toLocaleString()} ledger entries</p>
                </div>
              );
            })}
            {loadingDashboardInsights && <Skeleton className="h-24 w-full" />}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>Treasury Accounts &amp; Liquidity</CardTitle>
              <CardDescription>Provider balances and available platform liquidity</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setActiveTab("vendors")}>
              View all accounts <ArrowUpRight className="ml-1 h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {bankGateway && (
              <div className="flex items-center justify-between gap-3 rounded-md border p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{bankGateway.label}</p>
                  <p className="text-xs text-muted-foreground">{bankGateway.role}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-sm font-semibold">
                    {bankGateway.available == null || bankGateway.status === "error" ? "Unavailable" : formatNaira(bankGateway.available)}
                  </span>
                  {balanceStatusBadge(bankGateway.status)}
                </div>
              </div>
            )}
            {vendors.map((account) => (
              <div key={account.key} className="flex items-center justify-between gap-3 rounded-md border p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{account.label}</p>
                  <p className="text-xs text-muted-foreground">{account.role}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-sm font-semibold">
                    {account.balance == null ? "Unavailable" : formatNaira(account.balance)}
                  </span>
                  {balanceStatusBadge(account.status)}
                </div>
              </div>
            ))}
            <div className="flex items-center justify-between rounded-md bg-primary px-4 py-3 text-primary-foreground">
              <span className="text-sm font-medium">Available Treasury Liquidity</span>
              <span className="font-bold">{formatNaira(metrics?.available_liquidity || 0)}</span>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Liquidity coverage</span>
                <span>{coveragePct == null ? "—" : `${coveragePct.toFixed(1)}%`}</span>
              </div>
              <Progress value={gaugeProgress} className="h-2" />
              <p className="text-xs text-muted-foreground">
                Assets less wallet liability and pending refunds ({formatNaira(metrics?.pending_refund_obligations || 0)})
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>Recent Treasury Transactions</CardTitle>
              <CardDescription>Latest platform wallet ledger entries</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/transactions">View all <ArrowUpRight className="ml-1 h-3 w-3" /></Link>
            </Button>
          </CardHeader>
          <CardContent>
            {loadingTransactions ? (
              <div className="space-y-3">
                {Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-10 w-full" />)}
              </div>
            ) : transactions.length ? (
              <div className="space-y-2">
                {transactions.slice(0, 5).map((transaction) => (
                  <div key={transaction.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {transaction.reference || transaction.id.slice(0, 12)}
                      </p>
                      <p className="truncate text-xs capitalize text-muted-foreground">
                        {ledgerTypeLabel(transaction.transaction_type)} · {transaction.profiles?.full_name || transaction.profiles?.email || "Customer"}
                      </p>
                    </div>
                    <span className="text-sm font-semibold">{formatNaira(Number(transaction.amount || 0))}</span>
                    <span className="hidden text-right text-xs text-muted-foreground sm:block">
                      {format(new Date(transaction.created_at), "h:mm a")}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-10 text-center text-sm text-muted-foreground">No recent transactions found.</div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 text-primary" /> Treasury Alerts
            {alerts.length > 0 && <Badge variant="destructive">{alerts.length}</Badge>}
          </CardTitle>
          <CardDescription>Provider balance and reconciliation notices</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {alerts.length ? alerts.slice(0, 5).map((alert, index) => (
            <Alert
              key={`${alert.code}-${index}`}
              variant={alert.severity === "critical" ? "destructive" : "default"}
              className="py-3"
            >
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{alert.message}</AlertDescription>
            </Alert>
          )) : <p className="text-sm text-muted-foreground">No active treasury alerts.</p>}
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card><CardHeader className="pb-2"><CardDescription>Total Treasury Assets</CardDescription><CardTitle className="text-xl">{formatNaira(metrics?.total_treasury_assets || 0)}</CardTitle></CardHeader><CardContent className="text-xs text-muted-foreground">Flutterwave, synced vendors, and recorded PairGate float</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Vendor Wallet Total</CardDescription><CardTitle className="text-xl">{formatNaira(metrics?.vendor_wallet_total || 0)}</CardTitle></CardHeader><CardContent className="text-xs text-muted-foreground">Synced provider balances plus recorded PairGate float</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Completed Funding</CardDescription><CardTitle className="text-xl">{formatNaira(metrics?.funding_volume_period || 0)}</CardTitle></CardHeader><CardContent className="text-xs text-muted-foreground">{(metrics?.funding_count_period || 0).toLocaleString()} completed fundings in period</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Vendor Spend</CardDescription><CardTitle className="text-xl">{formatNaira(metrics?.vendor_spend_volume_period || 0)}</CardTitle></CardHeader><CardContent className="text-xs text-muted-foreground">{(metrics?.vendor_spend_count_period || 0).toLocaleString()} successful purchases · daily 7d avg {formatNaira(metrics?.avg_daily_vendor_spend_7d || 0)}</CardContent></Card>
      </div>

      <details className="rounded-lg border bg-card p-4">
        <summary className="cursor-pointer text-sm font-medium">Detailed treasury metrics</summary>
        <div className="pt-4">{legacyOverviewCards}</div>
      </details>
    </div>
  );

  const vendorWalletGrid = (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {bankGateway && (
        <Card className="border-primary/30">
          <CardHeader>
            <div className="flex items-start justify-between gap-2">
              <div>
                <CardTitle className="text-lg">{bankGateway.label}</CardTitle>
                <CardDescription>{bankGateway.role}</CardDescription>
              </div>
              {balanceStatusBadge(bankGateway.status)}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {loading ? (
              <Skeleton className="h-10 w-full" />
            ) : bankGateway.available != null && bankGateway.status !== "error" ? (
              <p className="text-3xl font-bold text-primary">{formatNaira(bankGateway.available)}</p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {bankGateway.status === "unconfigured" ? "Credentials not configured" : "Balance unavailable"}
              </p>
            )}
            <p className="text-xs text-muted-foreground">Counted as bank/gateway assets · not in vendor float</p>
            <Button asChild variant="outline" size="sm" className="w-full">
              <Link to={bankGateway.detail_path}>Manage Flutterwave</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {vendors.map((wallet) => (
        <Card key={wallet.key}>
          <CardHeader>
            <div className="flex items-start justify-between gap-2">
              <div>
                <CardTitle className="text-lg">{wallet.label}</CardTitle>
                <CardDescription>{wallet.role}</CardDescription>
              </div>
              {balanceStatusBadge(wallet.status)}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {loading ? (
              <Skeleton className="h-10 w-full" />
            ) : wallet.balance != null ? (
              <p className="text-3xl font-bold text-primary">{formatNaira(wallet.balance)}</p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {wallet.key === "pairgate" && wallet.status === "unconfigured"
                  ? "PairGate API credentials not configured"
                  : wallet.status === "unconfigured"
                    ? "Credentials not configured"
                    : "Balance unavailable"}
              </p>
            )}
            {wallet.key === "pairgate" && wallet.syncError && (
              <p className={`text-xs ${wallet.balance != null ? "text-muted-foreground" : "text-destructive"}`}>
                {wallet.syncError}
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              {wallet.key === "pairgate"
                ? "Live balance from PairGate API; included in treasury liquidity"
                : wallet.estimatedDaysRemaining != null
                  ? `~${wallet.estimatedDaysRemaining} days of runway at 7-day avg spend`
                  : `Alert below ${formatNaira(summary?.settings?.low_balance_threshold || 5000)}`}
            </p>
            <Button asChild variant="outline" size="sm" className="w-full">
              <Link to={wallet.detailPath}>Manage {wallet.label}</Link>
            </Button>
          </CardContent>
        </Card>
      ))}
    </div>
  );

  const activityTable = (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <CardTitle>Recent Platform Activity</CardTitle>
            <CardDescription>Latest wallet ledger movements across user accounts</CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={fetchRecentTransactions}
            disabled={loadingTransactions}
            className="gap-2"
          >
            <RefreshCw className={`h-4 w-4 ${loadingTransactions ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-3 sm:flex-row mb-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search reference, user, type..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-[220px]">
              <SelectValue placeholder="Transaction type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              {transactionTypes.map((type) => (
                <SelectItem key={type} value={type}>
                  {ledgerTypeLabel(type)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Reference</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loadingTransactions ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                    Loading activity...
                  </TableCell>
                </TableRow>
              ) : filteredTransactions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                    No transactions found
                  </TableCell>
                </TableRow>
              ) : (
                filteredTransactions.slice(0, 25).map((txn) => {
                  const status = activityStatusForType(txn.transaction_type);
                  return (
                    <TableRow key={txn.id}>
                      <TableCell className="font-mono text-xs">{txn.reference || txn.id.slice(0, 8)}</TableCell>
                      <TableCell>
                        <div className="font-medium">{txn.profiles?.full_name || "User"}</div>
                        {txn.profiles?.email && (
                          <div className="text-xs text-muted-foreground">{txn.profiles.email}</div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{ledgerTypeLabel(txn.transaction_type)}</Badge>
                      </TableCell>
                      <TableCell className="text-right font-medium">{formatNaira(Number(txn.amount || 0))}</TableCell>
                      <TableCell>
                        <Badge variant={status.variant}>{status.label}</Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {format(new Date(txn.created_at), "MMM d, yyyy HH:mm")}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );

  const vendorTransactionsPanel = (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <History className="h-5 w-5" /> Vendor Transactions
            </CardTitle>
            <CardDescription>
              {vendorTransactionSource === "platform_purchases"
                ? "Showing NetPay purchases tagged to this provider"
                : "Provider wallet activity; platform purchase records are used when wallet history is empty"}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={selectedVendor}
              onValueChange={(value) => {
                setSelectedVendor(value as VendorTxnKey);
                setVendorPage(1);
                setVendorTransIdSearch("");
                setVendorSearchQuery("");
                setVendorStatusFilter("all");
                setVendorServiceFilter("all");
              }}
            >
              <SelectTrigger className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(VENDOR_LABELS) as VendorTxnKey[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {VENDOR_LABELS[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="sm"
              onClick={fetchVendorTransactions}
              disabled={loadingVendorTransactions}
              className="gap-2"
            >
              <RefreshCw className={`h-4 w-4 ${loadingVendorTransactions ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link
                to={
                  selectedVendor === "flutterwave"
                    ? "/flutterwave"
                    : selectedVendor === "pairgate"
                      ? "/betting"
                      : vendors.find((w) => w.key === selectedVendor)?.detailPath || "/treasury"
                }
              >
                Open {VENDOR_LABELS[selectedVendor]} <ArrowUpRight className="h-3 w-3 ml-1" />
              </Link>
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-3 lg:flex-row mb-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search reference, user, service..."
              value={vendorSearchQuery}
              onChange={(e) => {
                setVendorSearchQuery(e.target.value);
                setVendorPage(1);
              }}
              className="pl-10"
            />
          </div>
          {selectedVendor !== "plustive" && selectedVendor !== "pairgate" && selectedVendor !== "flutterwave" && (
            <div className="flex gap-2 max-w-md">
              <Input
                placeholder="Search by transaction ID..."
                value={vendorTransIdSearch}
                onChange={(e) => {
                  setVendorTransIdSearch(e.target.value);
                  setVendorPage(1);
                }}
                onKeyDown={(e) => e.key === "Enter" && void fetchVendorTransactions()}
              />
              <Button variant="outline" size="icon" onClick={() => void fetchVendorTransactions()}>
                <Search className="h-4 w-4" />
              </Button>
            </div>
          )}
          <Select
            value={vendorStatusFilter}
            onValueChange={(value) => {
              setVendorStatusFilter(value);
              setVendorPage(1);
            }}
          >
            <SelectTrigger className="w-[160px]">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="success">Success</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="processing">Processing</SelectItem>
              <SelectItem value="failed">Failed</SelectItem>
            </SelectContent>
          </Select>
          {(selectedVendor === "plustive" || selectedVendor === "pairgate") && (
            <Select
              value={vendorServiceFilter}
              onValueChange={(value) => {
                setVendorServiceFilter(value);
                setVendorPage(1);
              }}
            >
              <SelectTrigger className="w-[160px]">
                <SelectValue placeholder="Service" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Services</SelectItem>
                {vendorServiceTypes.map((service) => (
                  <SelectItem key={service} value={service}>
                    {getEbillsServiceLabel(service)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        {vendorTransactionError && (
          <Alert variant="destructive" className="mb-4">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              Could not load {VENDOR_LABELS[selectedVendor]} transactions: {vendorTransactionError}
            </AlertDescription>
          </Alert>
        )}

        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Service</TableHead>
                <TableHead>Description</TableHead>
                {showVendorUserColumn && <TableHead>User</TableHead>}
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Balance After</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loadingVendorTransactions ? (
                <TableRow>
                  <TableCell colSpan={vendorTableColSpan} className="text-center py-8 text-muted-foreground">
                    Loading vendor transactions...
                  </TableCell>
                </TableRow>
              ) : vendorTransactionError ? (
                <TableRow>
                  <TableCell colSpan={vendorTableColSpan} className="text-center py-8 text-destructive">
                    Transaction history is unavailable. Use Refresh to try again.
                  </TableCell>
                </TableRow>
              ) : filteredVendorTransactions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={vendorTableColSpan} className="text-center py-8 text-muted-foreground">
                    No vendor transactions found
                  </TableCell>
                </TableRow>
              ) : (
                visibleVendorTransactions.map((txn) => {
                  const isDebit = txn.type === "debit";
                  return (
                    <TableRow key={`${txn.vendor}-${txn.id}`}>
                      <TableCell className="text-sm whitespace-nowrap">
                        {format(new Date(txn.createdAt), "MMM d, yyyy HH:mm")}
                      </TableCell>
                      <TableCell className="font-mono text-xs max-w-[120px] truncate">{txn.reference}</TableCell>
                      <TableCell>
                        <Badge variant={isDebit ? "destructive" : "default"}>
                          {isDebit ? "Debit" : "Credit"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm">
                        {txn.service === "wallet_funding"
                          ? "Wallet Funding"
                          : txn.service
                            ? getEbillsServiceLabel(txn.service)
                            : "—"}
                      </TableCell>
                      <TableCell className="text-sm max-w-[200px] truncate">{txn.description || "—"}</TableCell>
                      {showVendorUserColumn && (
                        <TableCell>
                          <div className="text-sm font-medium">{txn.userName || "User"}</div>
                          {txn.userEmail && (
                            <div className="text-xs text-muted-foreground">{txn.userEmail}</div>
                          )}
                        </TableCell>
                      )}
                      <TableCell className={`text-right font-medium ${isDebit ? "text-red-600" : "text-green-600"}`}>
                        {isDebit ? "-" : "+"}
                        {formatNaira(txn.amount)}
                      </TableCell>
                      <TableCell className="text-right text-sm">
                        {txn.balanceAfter != null ? formatNaira(txn.balanceAfter) : "—"}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            ["completed", "success", "completed-api"].includes(txn.status.toLowerCase())
                              ? "default"
                              : txn.status.toLowerCase() === "failed"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {txn.status}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {vendorTransactions.length > 0 && !vendorTransIdSearch && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {serverPaginatedVendorHistory
                ? `Page ${vendorPage} of 10`
                : `Showing ${(vendorPage - 1) * vendorTransactionsPerPage + 1}–${Math.min(
                    vendorPage * vendorTransactionsPerPage,
                    filteredVendorTransactions.length,
                  )} of ${filteredVendorTransactions.length}`}
            </p>
            <div className="flex flex-wrap items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setVendorPage((page) => Math.max(1, page - 1))}
                disabled={vendorPage === 1 || loadingVendorTransactions}
              >
                Previous
              </Button>
              {Array.from({ length: vendorTotalPages }, (_, index) => index + 1).map((page) => (
                <Button
                  key={page}
                  variant={vendorPage === page ? "default" : "outline"}
                  size="sm"
                  className="h-9 min-w-9 px-2"
                  onClick={() => setVendorPage(page)}
                  disabled={loadingVendorTransactions}
                  aria-current={vendorPage === page ? "page" : undefined}
                >
                  {page}
                </Button>
              ))}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setVendorPage((page) => Math.min(vendorTotalPages, page + 1))}
                disabled={vendorPage >= vendorTotalPages || loadingVendorTransactions}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-background">
        <AppSidebar />
        <main className="flex-1 overflow-auto">
          <header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
            <div className="flex h-16 items-center gap-4 px-6">
              <SidebarTrigger />
              <div className="flex-1">
                <h1 className="text-2xl font-bold">Treasury Management</h1>
                <p className="text-sm text-muted-foreground">
                  Real-time floats, liquidity, and vendor monitoring.
                </p>
              </div>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                {lastSyncedAt && <span>Synced {format(lastSyncedAt, "h:mm a")}</span>}
                <Button onClick={() => loadTreasury(true)} disabled={refreshing} variant="outline" className="gap-2">
                  <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
                  Refresh All
                </Button>
              </div>
            </div>
          </header>

          <div className="p-6 space-y-6">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
              <TabsList className="flex h-auto flex-wrap">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="vendors">Vendor Wallets</TabsTrigger>
                <TabsTrigger value="vendor-txns">Vendor Transactions</TabsTrigger>
                <TabsTrigger value="fees">Fees</TabsTrigger>
                <TabsTrigger value="settings">Settings</TabsTrigger>
                <TabsTrigger value="activity">Activity</TabsTrigger>
              </TabsList>

              <TabsContent value="overview" className="space-y-6">
                {overviewCards}
              </TabsContent>

              <TabsContent value="vendors" className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle>Balances</CardTitle>
                    <CardDescription>
                      Flutterwave is bank/gateway. SMEPLUG, Plustive Impact, MobileNig, and PairGate balances sync
                      automatically.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>{vendorWalletGrid}</CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="vendor-txns">{vendorTransactionsPanel}</TabsContent>

              <TabsContent value="fees" className="space-y-6">
                <TreasuryFeesPanel />
              </TabsContent>

              <TabsContent value="settings" className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Settings2 className="h-5 w-5" /> Treasury Thresholds
                    </CardTitle>
                    <CardDescription>
                      Vendor balance alerts and liquidity coverage bands. Balances sync from provider APIs;
                      PairGate is included in treasury liquidity.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6 max-w-2xl">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="low-balance-threshold">Vendor low balance (₦)</Label>
                        <Input
                          id="low-balance-threshold"
                          type="number"
                          min={0}
                          value={lowThresholdInput}
                          onChange={(e) => setLowThresholdInput(e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="critical-balance-threshold">Vendor critical balance (₦)</Label>
                        <Input
                          id="critical-balance-threshold"
                          type="number"
                          min={0}
                          value={criticalThresholdInput}
                          onChange={(e) => setCriticalThresholdInput(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-3">
                      <div className="space-y-2">
                        <Label>Healthy ≥ %</Label>
                        <Input type="number" min={0} value={healthyMinInput} onChange={(e) => setHealthyMinInput(e.target.value)} />
                      </div>
                      <div className="space-y-2">
                        <Label>Moderate ≥ %</Label>
                        <Input type="number" min={0} value={moderateMinInput} onChange={(e) => setModerateMinInput(e.target.value)} />
                      </div>
                      <div className="space-y-2">
                        <Label>Low ≥ %</Label>
                        <Input type="number" min={0} value={lowMinInput} onChange={(e) => setLowMinInput(e.target.value)} />
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Coverage below the Low floor is Critical. Failed vendor syncs are excluded from float totals.
                    </p>
                    <Button onClick={saveTreasurySettings} disabled={savingSettings}>
                      {savingSettings ? "Saving..." : "Save settings"}
                    </Button>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="activity">{activityTable}</TabsContent>
            </Tabs>
          </div>
        </main>
      </div>

      <UserBalanceReconcileDialog
        userId={reconcileUserId}
        open={reconcileDialogOpen}
        onOpenChange={setReconcileDialogOpen}
        onReconciled={() => void loadTreasury(true)}
      />
    </SidebarProvider>
  );
}
