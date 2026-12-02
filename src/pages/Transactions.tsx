import { useState, useEffect, useMemo } from "react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, Download, Calendar, CreditCard, CalendarDays, CalendarRange, Eye } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { format } from "date-fns";
import { formatNaira } from "@/lib/currency";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface Transaction {
  id: string;
  reference: string;
  user: string;
  email?: string;
  type: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  description?: string;
  status: string;
  date: string;
  category: string;
  token?: string | null;
}

export default function Transactions() {
  const [searchQuery, setSearchQuery] = useState("");
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [dateRange, setDateRange] = useState<{ from: Date; to: Date }>({
    from: new Date(new Date().setDate(new Date().getDate() - 30)),
    to: new Date(),
  });
  const [statusFilter, setStatusFilter] = useState("all");
  const [processingPending, setProcessingPending] = useState(false);
  const [updatingNullTokens, setUpdatingNullTokens] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null);
  const { toast } = useToast();

  const fetchTransactions = async () => {
    try {
      setLoading(true);
      const endOfDay = new Date(dateRange.to);
      endOfDay.setHours(23, 59, 59, 999);

      const { data, error } = await supabase.functions.invoke('fetch-admin-transactions', {
        body: {
          startDate: dateRange.from.toISOString(),
          endDate: endOfDay.toISOString(),
          status: statusFilter === 'all' ? null : statusFilter,
          limit: 2000,
        },
      });

      if (error) throw error;

      if (!data.success) {
        throw new Error(data.error || 'Failed to fetch transactions');
      }

      setTransactions(data.data || []);
    } catch (error: any) {
      console.error('Fetch transactions error:', error);
      toast({
        title: "Error",
        description: error.message || "Failed to fetch transactions",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTransactions();
  }, [dateRange, statusFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, dateRange]);

  const filteredTransactions = useMemo(() => {
    const searchLower = searchQuery.toLowerCase();
    return transactions.filter((txn) =>
      txn.reference?.toLowerCase().includes(searchLower) ||
      txn.user?.toLowerCase().includes(searchLower) ||
      txn.email?.toLowerCase().includes(searchLower) ||
      txn.type?.toLowerCase().includes(searchLower) ||
      txn.description?.toLowerCase().includes(searchLower)
    );
  }, [transactions, searchQuery]);

  const totalFilteredCount = filteredTransactions.length;
  const totalPages = Math.max(1, Math.ceil(totalFilteredCount / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedTransactions = filteredTransactions.slice(
    (safeCurrentPage - 1) * pageSize,
    safeCurrentPage * pageSize,
  );
  const pageStart = totalFilteredCount === 0 ? 0 : (safeCurrentPage - 1) * pageSize + 1;
  const pageEnd = Math.min(safeCurrentPage * pageSize, totalFilteredCount);

  const transactionStats = useMemo(() => {
    const now = new Date();
    const weekAgo = new Date(now);
    weekAgo.setDate(now.getDate() - 7);

    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const yearStart = new Date(now.getFullYear(), 0, 1);

    let weekly = 0;
    let monthly = 0;
    let yearly = 0;
    let totalAmount = 0;

    for (const txn of transactions) {
      if (!txn.date) continue;
      const txDate = new Date(txn.date);
      if (Number.isNaN(txDate.getTime())) continue;

      totalAmount += Number(txn.amount || 0);

      if (txDate >= weekAgo) weekly += 1;
      if (txDate >= monthStart) monthly += 1;
      if (txDate >= yearStart) yearly += 1;
    }

    return {
      total: transactions.length,
      totalAmount,
      weekly,
      monthly,
      yearly,
    };
  }, [transactions]);

  const getStatusBadgeVariant = (status: string) => {
    switch (status.toLowerCase()) {
      case 'completed':
      case 'success':
        return 'default';
      case 'pending':
        return 'secondary';
      case 'failed':
        return 'destructive';
      default:
        return 'secondary';
    }
  };

  const exportTransactions = async () => {
    try {
      const pdf = await PDFDocument.create();
      const regularFont = await pdf.embedFont(StandardFonts.Helvetica);
      const boldFont = await pdf.embedFont(StandardFonts.HelveticaBold);
      const logoResponse = await fetch(`${window.location.origin}/logo.png`);
      if (!logoResponse.ok) {
        throw new Error("Unable to load the NetPay logo for the report.");
      }
      const logo = await pdf.embedPng(await logoResponse.arrayBuffer());
      const pageSize: [number, number] = [841.89, 595.28];
      const margin = 30;
      const columnWidths = [90, 112, 170, 76, 125, 68, 132];
      const columns = ["Reference", "User", "Type / Description", "Amount (NGN)", "Balance (NGN)", "Status", "Date"];
      const rows = filteredTransactions;
      const totalAmount = rows.reduce((total, txn) => total + Number(txn.amount || 0), 0);
      const statusCounts = rows.reduce(
        (counts, txn) => {
          const status = String(txn.status || "").toLowerCase();
          if (status === "completed" || status === "success") counts.completed += 1;
          else if (status === "pending") counts.pending += 1;
          else if (status === "failed") counts.failed += 1;
          return counts;
        },
        { completed: 0, pending: 0, failed: 0 },
      );
      const orange = rgb(0.94, 0.35, 0.08);
      const dark = rgb(0.12, 0.14, 0.17);
      const muted = rgb(0.38, 0.41, 0.45);
      const paleOrange = rgb(1, 0.96, 0.92);
      const border = rgb(0.88, 0.89, 0.91);
      const pdfText = (value: unknown) =>
        String(value ?? "")
          .replace(/[→➜]/g, "->")
          .replace(/[–—]/g, "-")
          .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ")
          .replace(/\s+/g, " ")
          .trim();
      const wrapText = (value: unknown, fontSize: number, maxWidth: number, maxLines = 4) => {
        const words = pdfText(value).split(/\s+/).filter(Boolean);
        const lines: string[] = [];
        let line = "";

        for (const word of words) {
          const candidate = line ? `${line} ${word}` : word;
          if (regularFont.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
            line = candidate;
            continue;
          }
          if (line) lines.push(line);
          line = word;
          if (lines.length === maxLines) break;
        }

        if (line && lines.length < maxLines) lines.push(line);
        if (lines.length === maxLines && words.join(" ") !== lines.join(" ")) {
          const lastLine = lines[maxLines - 1] || "";
          lines[maxLines - 1] = `${lastLine.slice(0, Math.max(0, lastLine.length - 3))}...`;
        }
        return lines.length ? lines : ["-"];
      };
      const formatAmount = (value: number) =>
        `NGN ${Number(value || 0).toLocaleString("en-NG", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`;
      const formatTransactionDate = (value: string) => {
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? "Unknown date" : format(date, "dd MMM yyyy, HH:mm");
      };
      const drawText = (
        page: ReturnType<typeof pdf.addPage>,
        text: string,
        x: number,
        y: number,
        size: number,
        font = regularFont,
        color = dark,
      ) => page.drawText(pdfText(text), { x, y, size, font, color });

      const drawTableHeader = (page: ReturnType<typeof pdf.addPage>, top: number) => {
        const headerHeight = 24;
        page.drawRectangle({
          x: margin,
          y: top - headerHeight,
          width: columnWidths.reduce((sum, width) => sum + width, 0),
          height: headerHeight,
          color: paleOrange,
        });
        let x = margin;
        columns.forEach((column, index) => {
          drawText(page, column, x + 5, top - 16, 7.5, boldFont, orange);
          x += columnWidths[index];
        });
        return top - headerHeight;
      };

      const createPage = (firstPage: boolean) => {
        const page = pdf.addPage(pageSize);
        const [width, height] = pageSize;
        page.drawImage(logo, { x: margin, y: height - 95, width: 76, height: 76 });
        drawText(page, "NetPay", 116, height - 43, 21, boldFont, orange);
        drawText(page, "PAYMENTS & DIGITAL SERVICES | NIGERIA", 116, height - 59, 8, boldFont, muted);
        drawText(page, "support@netppay.com  |  +234 706 739 8399", 116, height - 74, 8, regularFont, muted);
        drawText(page, "https://netppay.com", 116, height - 87, 8, regularFont, muted);

        drawText(page, "TRANSACTION REPORT", width - margin - 194, height - 43, 13, boldFont, dark);
        drawText(page, `Generated: ${format(new Date(), "dd MMM yyyy, HH:mm")}`, width - margin - 194, height - 60, 8, regularFont, muted);
        drawText(page, `Records: ${rows.length.toLocaleString()}`, width - margin - 194, height - 74, 8, regularFont, muted);
        page.drawLine({
          start: { x: margin, y: height - 101 },
          end: { x: width - margin, y: height - 101 },
          thickness: 2,
          color: orange,
        });

        if (firstPage) {
          drawText(
            page,
            `Date range: ${format(dateRange.from, "dd MMM yyyy")} - ${format(dateRange.to, "dd MMM yyyy")}`,
            margin,
            height - 119,
            8.5,
            boldFont,
          );
          drawText(
            page,
            `Status: ${statusFilter === "all" ? "All statuses" : statusFilter}  |  Search: ${searchQuery.trim() || "None"}`,
            margin,
            height - 133,
            8,
            regularFont,
            muted,
          );

          const summaryTop = height - 146;
          const summaryHeight = 42;
          const gap = 8;
          const summaryWidth = (width - margin * 2 - gap * 3) / 4;
          const summaries = [
            ["TRANSACTIONS", rows.length.toLocaleString()],
            ["TOTAL AMOUNT", formatAmount(totalAmount)],
            ["COMPLETED", statusCounts.completed.toLocaleString()],
            ["PENDING / FAILED", `${statusCounts.pending} / ${statusCounts.failed}`],
          ];
          summaries.forEach(([label, value], index) => {
            const x = margin + index * (summaryWidth + gap);
            page.drawRectangle({
              x,
              y: summaryTop - summaryHeight,
              width: summaryWidth,
              height: summaryHeight,
              color: paleOrange,
              borderColor: border,
              borderWidth: 0.5,
            });
            drawText(page, label, x + 8, summaryTop - 14, 7, boldFont, muted);
            drawText(page, value, x + 8, summaryTop - 31, 10, boldFont, dark);
          });
          drawText(page, "Transaction details", margin, height - 209, 10, boldFont);
          return { page, cursorY: drawTableHeader(page, height - 217) };
        }

        drawText(page, "Transaction details (continued)", margin, height - 119, 10, boldFont);
        return { page, cursorY: drawTableHeader(page, height - 127) };
      };

      const firstPage = createPage(true);
      let page = firstPage.page;
      let cursorY = firstPage.cursorY;
      if (rows.length === 0) {
        drawText(page, "No transactions match the selected filters.", margin + 6, cursorY - 18, 8, regularFont, muted);
      } else {
        rows.forEach((txn, rowIndex) => {
          const user = [txn.user, txn.email].filter(Boolean).join("\n");
          const typeDescription = [txn.type, txn.description].filter(Boolean).join("\n");
          const balance = `${formatAmount(txn.balanceBefore)}\n-> ${formatAmount(txn.balanceAfter)}`;
          const values = [
            txn.reference || "-",
            user || "-",
            typeDescription || "-",
            formatAmount(txn.amount),
            balance,
            txn.status || "-",
            formatTransactionDate(txn.date),
          ];
          const cellLines = values.map((value, index) =>
            wrapText(value, 7, columnWidths[index] - 10, 4),
          );
          const rowHeight = Math.max(28, ...cellLines.map((lines) => lines.length * 9 + 12));

          if (cursorY - rowHeight < 38) {
            const nextPage = createPage(false);
            page = nextPage.page;
            cursorY = nextPage.cursorY;
          }

          const rowTop = cursorY;
          const rowBottom = rowTop - rowHeight;
          if (rowIndex % 2 === 1) {
            page.drawRectangle({
              x: margin,
              y: rowBottom,
              width: columnWidths.reduce((sum, width) => sum + width, 0),
              height: rowHeight,
              color: rgb(0.985, 0.987, 0.99),
            });
          }
          page.drawLine({
            start: { x: margin, y: rowBottom },
            end: { x: margin + columnWidths.reduce((sum, width) => sum + width, 0), y: rowBottom },
            thickness: 0.5,
            color: border,
          });

          let x = margin;
          cellLines.forEach((lines, index) => {
            lines.forEach((line, lineIndex) => {
              drawText(page, line, x + 5, rowTop - 13 - lineIndex * 9, 7, regularFont, index === 5 && String(txn.status || "").toLowerCase() === "failed" ? orange : dark);
            });
            x += columnWidths[index];
          });
          cursorY = rowBottom;
        });
      }

      pdf.getPages().forEach((reportPage, index, pages) => {
        const width = pageSize[0];
        reportPage.drawLine({
          start: { x: margin, y: 29 },
          end: { x: width - margin, y: 29 },
          thickness: 0.5,
          color: border,
        });
        drawText(reportPage, "Confidential - prepared by NetPay for internal use.", margin, 17, 7, regularFont, muted);
        drawText(reportPage, `Page ${index + 1} of ${pages.length}`, width - margin - 55, 17, 7, regularFont, muted);
      });

      const pdfBytes = await pdf.save();
      const blob = new Blob([pdfBytes], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `netpay-transactions-${format(new Date(), "yyyy-MM-dd")}.pdf`;
      link.click();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch (error) {
      console.error("Export transactions PDF error:", error);
      toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : "Unable to generate the transactions PDF.",
        variant: "destructive",
      });
    }
  };

  const processPendingTransactions = async () => {
    try {
      setProcessingPending(true);
      const { data, error } = await supabase.functions.invoke('process-pending-electricity', {
        body: {
          limit: 100,
        },
      });

      if (error) throw error;

      if (!data.success) {
        throw new Error(data.error || 'Failed to process pending transactions');
      }

      toast({
        title: "Success",
        description: `Processed ${data.processed} transactions. Updated: ${data.updated}, Failed: ${data.failed}`,
        variant: "default",
      });

      // Refresh transactions after processing
      await fetchTransactions();
    } catch (error: any) {
      console.error('Process pending transactions error:', error);
      toast({
        title: "Error",
        description: error.message || "Failed to process pending transactions",
        variant: "destructive",
      });
    } finally {
      setProcessingPending(false);
    }
  };

  const pendingCount = transactions.filter(txn => txn.status === 'pending' && txn.category === 'electricity').length;
  const nullTokenCount = transactions.filter(txn => 
    txn.status === 'completed' && 
    txn.category === 'electricity' && 
    (!txn.token || txn.token === 'null' || txn.token === null)
  ).length;

  const updateNullTokens = async () => {
    try {
      setUpdatingNullTokens(true);
      const { data, error } = await supabase.functions.invoke('update-null-tokens', {
        body: {
          limit: 100,
        },
      });

      if (error) throw error;

      if (!data.success) {
        throw new Error(data.error || 'Failed to update null tokens');
      }

      const message = data.errors && data.errors.length > 0
        ? `Processed ${data.processed} transactions. Updated: ${data.updated}, Failed: ${data.failed}. Errors: ${data.errors.slice(0, 3).join('; ')}${data.errors.length > 3 ? '...' : ''}`
        : `Processed ${data.processed} transactions. Updated: ${data.updated}, Failed: ${data.failed}`;

      toast({
        title: data.updated > 0 ? "Success" : "Partial Success",
        description: message,
        variant: data.updated > 0 ? "default" : "destructive",
      });

      // Refresh transactions after processing
      await fetchTransactions();
    } catch (error: any) {
      console.error('Update null tokens error:', error);
      toast({
        title: "Error",
        description: error.message || "Failed to update null tokens",
        variant: "destructive",
      });
    } finally {
      setUpdatingNullTokens(false);
    }
  };

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-background">
        <AppSidebar />
        <main className="flex-1 overflow-auto">
          <header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
            <div className="flex h-16 items-center gap-4 px-6">
              <SidebarTrigger />
              <h1 className="text-2xl font-bold">Transactions</h1>
            </div>
          </header>

          <div className="p-6 space-y-6">
            <div className="flex items-center justify-between gap-4">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
                <Input
                  placeholder="Search transactions..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10"
                />
              </div>
              <div className="flex items-center gap-2">
                {pendingCount > 0 && (
                  <Button 
                    variant="default" 
                    className="gap-2" 
                    onClick={processPendingTransactions}
                    disabled={processingPending}
                  >
                    {processingPending ? 'Processing...' : `Process ${pendingCount} Pending`}
                  </Button>
                )}
                {nullTokenCount > 0 && (
                  <Button 
                    variant="outline" 
                    className="gap-2" 
                    onClick={updateNullTokens}
                    disabled={updatingNullTokens}
                  >
                    {updatingNullTokens ? 'Updating...' : `Update ${nullTokenCount} Null Tokens`}
                  </Button>
                )}
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className="gap-2">
                      <Calendar className="h-4 w-4" />
                      {format(dateRange.from, "MMM dd")} - {format(dateRange.to, "MMM dd, yyyy")}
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
                      <div className="flex gap-2">
                        <Button size="sm" variant="outline" onClick={() => setDateRange({
                          from: new Date(),
                          to: new Date(),
                        })}>Today</Button>
                        <Button size="sm" variant="outline" onClick={() => setDateRange({
                          from: new Date(new Date().setDate(new Date().getDate() - 7)),
                          to: new Date(),
                        })}>Last 7 days</Button>
                        <Button size="sm" variant="outline" onClick={() => setDateRange({
                          from: new Date(new Date().setDate(new Date().getDate() - 30)),
                          to: new Date(),
                        })}>Last 30 days</Button>
                      </div>
                    </div>
                  </PopoverContent>
                </Popover>
                <Button variant="outline" className="gap-2" onClick={exportTransactions}>
                  <Download className="h-4 w-4" />
                  Export PDF
                </Button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Total Transactions</CardTitle>
                  <CreditCard className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{transactionStats.total}</div>
                  <p className="text-xs text-muted-foreground">All fetched transactions</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Total Amount</CardTitle>
                  <CreditCard className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{formatNaira(transactionStats.totalAmount)}</div>
                  <p className="text-xs text-muted-foreground">Sum of fetched transactions</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">This Week</CardTitle>
                  <CalendarDays className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{transactionStats.weekly}</div>
                  <p className="text-xs text-muted-foreground">Last 7 days</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">This Month</CardTitle>
                  <CalendarRange className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{transactionStats.monthly}</div>
                  <p className="text-xs text-muted-foreground">Since month start</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">This Year</CardTitle>
                  <Calendar className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{transactionStats.yearly}</div>
                  <p className="text-xs text-muted-foreground">Since year start</p>
                </CardContent>
              </Card>
            </div>

            <Tabs value={statusFilter} onValueChange={setStatusFilter}>
              <TabsList>
                <TabsTrigger value="all">All ({transactions.length})</TabsTrigger>
                <TabsTrigger value="completed">Completed ({transactions.filter(t => t.status === 'completed').length})</TabsTrigger>
                <TabsTrigger value="pending">Pending ({transactions.filter(t => t.status === 'pending').length})</TabsTrigger>
                <TabsTrigger value="failed">Failed ({transactions.filter(t => t.status === 'failed').length})</TabsTrigger>
              </TabsList>

              <TabsContent value={statusFilter} className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Transaction History</CardTitle>
                    <CardDescription>
                      {loading
                        ? "Loading transactions..."
                        : totalFilteredCount === 0
                          ? "No transactions match your filters"
                          : `Showing ${pageStart}–${pageEnd} of ${totalFilteredCount} transaction${totalFilteredCount !== 1 ? 's' : ''}`}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {loading ? (
                      <div className="flex items-center justify-center py-8">
                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                      </div>
                    ) : filteredTransactions.length === 0 ? (
                      <div className="text-center py-8 text-muted-foreground">
                        No transactions found
                      </div>
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Reference</TableHead>
                            <TableHead>User</TableHead>
                            <TableHead>Type</TableHead>
                            <TableHead>Amount</TableHead>
                            <TableHead>Balance Change</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Date</TableHead>
                            <TableHead className="text-right">Details</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {paginatedTransactions.map((txn) => (
                            <TableRow key={txn.id}>
                              <TableCell className="font-mono text-xs">{txn.reference}</TableCell>
                              <TableCell>
                                <div>
                                  <div className="font-medium">{txn.user}</div>
                                  {txn.email && (
                                    <div className="text-xs text-muted-foreground">{txn.email}</div>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell>
                                <div>
                                  <div className="font-medium">{txn.type}</div>
                                  {txn.description && (
                                    <div className="text-xs text-muted-foreground">{txn.description}</div>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell className="font-semibold">{formatNaira(txn.amount)}</TableCell>
                              <TableCell>
                                <div className="text-xs">
                                  <div>{formatNaira(txn.balanceBefore)} → {formatNaira(txn.balanceAfter)}</div>
                                </div>
                              </TableCell>
                              <TableCell>
                                <Badge variant={getStatusBadgeVariant(txn.status)}>
                                  {txn.status}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-sm">
                                {format(new Date(txn.date), 'MMM dd, yyyy HH:mm')}
                              </TableCell>
                              <TableCell className="text-right">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="gap-2"
                                  onClick={() => setSelectedTransaction(txn)}
                                  aria-label={`View details for transaction ${txn.reference || txn.id}`}
                                >
                                  <Eye className="h-4 w-4" />
                                  View
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}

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
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>
        </main>
      </div>
      <Dialog
        open={selectedTransaction !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedTransaction(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {selectedTransaction && (
            <>
              <DialogHeader>
                <DialogTitle>Transaction Details</DialogTitle>
                <DialogDescription>
                  Full available details for this {selectedTransaction.type.toLowerCase()} transaction.
                </DialogDescription>
              </DialogHeader>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <p className="text-xs font-medium uppercase text-muted-foreground">Reference</p>
                  <p className="break-all font-mono text-sm">{selectedTransaction.reference || "Not available"}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-medium uppercase text-muted-foreground">Transaction ID</p>
                  <p className="break-all font-mono text-sm">{selectedTransaction.id}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-medium uppercase text-muted-foreground">Customer</p>
                  <p className="text-sm">{selectedTransaction.user || "Unknown"}</p>
                  {selectedTransaction.email && (
                    <p className="break-all text-sm text-muted-foreground">{selectedTransaction.email}</p>
                  )}
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-medium uppercase text-muted-foreground">Service / Category</p>
                  <p className="text-sm">{selectedTransaction.type}</p>
                  <p className="text-sm capitalize text-muted-foreground">
                    {selectedTransaction.category.replace(/_/g, " ")}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-medium uppercase text-muted-foreground">Amount</p>
                  <p className="text-sm font-semibold">{formatNaira(selectedTransaction.amount)}</p>
                </div>
                {selectedTransaction.category !== "funding" && (
                  <div className="space-y-1">
                    <p className="text-xs font-medium uppercase text-muted-foreground">Wallet Balance</p>
                    <p className="text-sm">
                      {formatNaira(selectedTransaction.balanceBefore)} → {formatNaira(selectedTransaction.balanceAfter)}
                    </p>
                  </div>
                )}
                <div className="space-y-1">
                  <p className="text-xs font-medium uppercase text-muted-foreground">Status</p>
                  <Badge variant={getStatusBadgeVariant(selectedTransaction.status)}>
                    {selectedTransaction.status}
                  </Badge>
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-medium uppercase text-muted-foreground">Date and Time</p>
                  <p className="text-sm">
                    {selectedTransaction.date && !Number.isNaN(new Date(selectedTransaction.date).getTime())
                      ? format(new Date(selectedTransaction.date), "dd MMM yyyy, HH:mm:ss")
                      : "Not available"}
                  </p>
                </div>
                {selectedTransaction.description && (
                  <div className="space-y-1 sm:col-span-2">
                    <p className="text-xs font-medium uppercase text-muted-foreground">Description</p>
                    <p className="break-words rounded-md bg-muted p-3 text-sm">{selectedTransaction.description}</p>
                  </div>
                )}
                {selectedTransaction.token && (
                  <div className="space-y-1 sm:col-span-2">
                    <p className="text-xs font-medium uppercase text-muted-foreground">Token</p>
                    <p className="break-all rounded-md bg-muted p-3 font-mono text-sm">{selectedTransaction.token}</p>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </SidebarProvider>
  );
}
