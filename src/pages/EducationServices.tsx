import { useState, useEffect, useRef } from "react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Search, RefreshCw } from "lucide-react";
import { format } from "date-fns";
import { formatNaira } from "@/lib/currency";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";


interface EducationTransaction {
  id: string;
  user_id: string;
  amount: number;
  purchase_amount?: number | null;
  charge_fee?: number | null;
  balance_before: number;
  balance_after: number;
  exam_type: string;
  phone_number?: string | null;
  status: string;
  reference: string;
  created_at: string;
  profiles?: {
    full_name?: string | null;
    email?: string | null;
  } | null;
}

const VENDOR_PROVIDERS = ["mobilenig", "vtpass", "smeplug"] as const;

export default function EducationServices() {
  const [vendingProvider, setVendingProvider] = useState<(typeof VENDOR_PROVIDERS)[number]>("mobilenig");
  const [transactions, setTransactions] = useState<EducationTransaction[]>([]);
  const [loadingTransactions, setLoadingTransactions] = useState(false);
  const [transactionSearchQuery, setTransactionSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [serviceAvailability, setServiceAvailability] = useState<{
    WAEC: boolean;
    NECO: boolean;
    JAMB: boolean;
  }>({
    WAEC: true,
    NECO: true,
    JAMB: true,
  });
  const prevAvailabilityRef = useRef(serviceAvailability);
  const [isImporting, setIsImporting] = useState(false);
  const { toast } = useToast();

  const storeEducationPlans = async (
    rows: Array<{ exam_type?: string; service_name?: string; api_code?: string; service_id?: string; price?: number }>,
  ) => {
    let stored = 0;
    for (const row of rows) {
      const exam = String(row.exam_type || "").trim().toUpperCase();
      const apiCode = String(row.api_code || "").trim();
      const serviceName = String(row.service_name || exam).trim();
      const serviceId = String(row.service_id || apiCode).trim();
      const price = Number(row.price) || 0;
      if (!exam || !apiCode || !serviceName || !serviceId) continue;

      const { data: existing, error: lookupError } = await supabase
        .from("education_services")
        .select("id, custom_price, price")
        .eq("exam_type", exam)
        .eq("api_code", apiCode)
        .maybeSingle();
      if (lookupError) throw lookupError;

      if (existing?.id) {
        const updates: Record<string, unknown> = {
          service_name: serviceName,
          service_id: serviceId,
          is_active: true,
          updated_at: new Date().toISOString(),
        };
        const customPrice = Number(existing.custom_price || 0);
        if (!(customPrice > 0) && price > 0) {
          updates.price = price;
          updates.original_price = price;
        }
        const { error } = await supabase.from("education_services").update(updates).eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("education_services").insert({
          exam_type: exam,
          service_name: serviceName,
          api_code: apiCode,
          service_id: serviceId,
          price: price > 0 ? price : 0,
          original_price: price > 0 ? price : 0,
          is_active: true,
        });
        if (error) throw error;
      }
      stored += 1;
    }
    return stored;
  };

  const importExamProducts = async () => {
    const providerLabel = vendingProvider === "vtpass"
      ? "VTpass"
      : vendingProvider === "smeplug"
        ? "SMEPLUG"
        : "MobileNig";
    setIsImporting(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Session expired. Please sign in again.");
      const headers = { Authorization: `Bearer ${session.access_token}` };

      if (vendingProvider === "mobilenig") {
        const { data, error } = await supabase.functions.invoke("fetch-education-services", {
          body: { provider: "mobilenig", store: true },
          headers,
        });
        if (error) throw error;
        if (!data?.success) throw new Error(data?.error || "Failed to import MobileNig education products");
        const stored = data?.metadata?.stored ?? data?.data?.length ?? 0;
        toast({
          title: "MobileNig exams imported",
          description: `${stored} exam product${stored === 1 ? "" : "s"} updated.`,
        });
        return;
      }

      if (vendingProvider === "vtpass") {
        const exams = ["WAEC", "NECO", "JAMB"];
        let stored = 0;
        const failures: string[] = [];
        for (const exam of exams) {
          const { data, error } = await supabase.functions.invoke("fetch-education-services", {
            body: { provider: "vtpass", exam_type: exam },
            headers,
          });
          if (error || !data?.success) {
            failures.push(`${exam}: ${data?.error || error?.message || "failed"}`);
            continue;
          }
          stored += await storeEducationPlans(Array.isArray(data?.data) ? data.data : []);
        }
        if (stored === 0) throw new Error(failures[0] || "No VTpass exam products returned");
        toast({
          title: "VTpass exams imported",
          description: failures.length
            ? `${stored} exam product${stored === 1 ? "" : "s"} updated. ${failures.join("; ")}`
            : `${stored} exam product${stored === 1 ? "" : "s"} updated.`,
        });
        return;
      }

      toast({
        title: `${providerLabel} exams`,
        description: "SMEPLUG exam products are managed from the saved education catalog.",
      });
    } catch (error: any) {
      toast({
        title: "Import failed",
        description: error?.message || `Unable to import ${providerLabel} exams`,
        variant: "destructive",
      });
    } finally {
      setIsImporting(false);
    }
  };

  useEffect(() => {
    fetchEducationProvider();
    fetchTransactions();
    fetchServiceAvailability();
  }, [statusFilter]);

  const fetchServiceAvailability = async () => {
    try {
      const { data, error } = await supabase
        .from('app_settings')
        .select('setting_value')
        .eq('setting_key', 'education_service_availability')
        .maybeSingle();

      if (error && error.code !== 'PGRST116') {
        console.error('Error fetching service availability:', error);
        return;
      }

        if (data?.setting_value) {
          const availability = data.setting_value as { WAEC?: boolean; NECO?: boolean; JAMB?: boolean };
          const defaultAvailability = {
            WAEC: availability.WAEC ?? true,
            NECO: availability.NECO ?? true,
            JAMB: availability.JAMB ?? true,
          };
          setServiceAvailability(defaultAvailability);
          prevAvailabilityRef.current = defaultAvailability;
        } else {
          // If no settings exist, ensure defaults are set
          const defaultAvailability = {
            WAEC: true,
            NECO: true,
            JAMB: true,
          };
          setServiceAvailability(defaultAvailability);
          prevAvailabilityRef.current = defaultAvailability;
        }
    } catch (error) {
      console.error('Error fetching service availability:', error);
      // On error, use defaults
      setServiceAvailability({
        WAEC: true,
        NECO: true,
        JAMB: true,
      });
    }
  };

  const updateServiceAvailability = async (examType: 'WAEC' | 'NECO' | 'JAMB', available: boolean) => {
    try {
      // Store current state in ref before optimistic update
      prevAvailabilityRef.current = serviceAvailability;
      
      // Optimistically update UI
      const updatedAvailability = {
        ...serviceAvailability,
        [examType]: available,
      };
      setServiceAvailability(updatedAvailability);

      const { error } = await supabase
        .from('app_settings')
        .upsert({
          setting_key: 'education_service_availability',
          setting_value: updatedAvailability,
          setting_category: 'system',
          description: 'Availability settings for education services (WAEC, NECO, JAMB)'
        }, {
          onConflict: 'setting_key'
        });

      if (error) {
        throw error;
      }

      // Update ref after successful save
      prevAvailabilityRef.current = updatedAvailability;

      toast({
        title: "Success",
        description: `${examType} service ${available ? 'enabled' : 'disabled'} successfully`,
      });
    } catch (error: any) {
      console.error('Error updating service availability:', error);
      // Revert on error using the stored previous state from ref
      setServiceAvailability(prevAvailabilityRef.current);
      toast({
        title: "Error",
        description: error.message || "Failed to update service availability",
        variant: "destructive",
      });
    }
  };


  const fetchEducationProvider = async () => {
    try {
      const { data, error } = await supabase
        .from('app_settings')
        .select('setting_value')
        .eq('setting_key', 'education_provider')
        .maybeSingle();

      if (error) {
        console.error('Error fetching education provider setting:', error);
        return;
      }

      if (data?.setting_value) {
        const raw =
          typeof data.setting_value === "string"
            ? data.setting_value
            : (data.setting_value as { provider?: string; value?: string } | null)?.provider
              || (data.setting_value as { value?: string } | null)?.value;
        const provider = (raw || "mobilenig").toLowerCase().trim();
        const selectedProvider = (VENDOR_PROVIDERS as readonly string[]).includes(provider) ? provider : "mobilenig";
        setVendingProvider(selectedProvider as typeof vendingProvider);
      }
    } catch (error) {
      console.error('Error fetching education provider:', error);
    }
  };

  const updateEducationProvider = async (provider: typeof vendingProvider) => {
    try {
      const { error } = await supabase
        .from('app_settings')
        .upsert({
          setting_key: 'education_provider',
          setting_value: { provider },
          setting_category: 'system',
          description: 'Education vending provider: mobilenig, vtpass, or smeplug'
        }, {
          onConflict: 'setting_key'
        });

      if (error) throw error;

      setVendingProvider(provider);
      toast({
        title: "Success",
        description: `Education provider updated to ${provider.toUpperCase()}`,
      });
    } catch (error: any) {
      console.error('Error updating education provider:', error);
      toast({
        title: "Error",
        description: error.message || "Failed to update education provider",
        variant: "destructive",
      });
    }
  };


  const fetchTransactions = async () => {
    try {
      setLoadingTransactions(true);
      let query = supabase
        .from('education_transactions')
        .select(`
          *,
          profiles (
            full_name,
            email
          )
        `)
        .order('created_at', { ascending: false })
        .limit(100);

      if (statusFilter !== 'all') {
        query = query.eq('status', statusFilter);
      }

      const { data, error } = await query;

      if (error) {
            throw error;
      }

      setTransactions(data || []);
    } catch (error: any) {
      console.error('Error fetching transactions:', error);
      toast({
        title: "Error",
        description: error.message || "Failed to fetch education transactions",
        variant: "destructive",
      });
    } finally {
      setLoadingTransactions(false);
    }
  };

  const getStatusBadgeVariant = (status: string) => {
    switch (status.toLowerCase()) {
      case 'completed':
        return 'default';
      case 'pending':
        return 'secondary';
      case 'failed':
        return 'destructive';
      default:
        return 'outline';
    }
  };

  const filteredTransactions = transactions.filter((txn) => {
    const searchLower = transactionSearchQuery.toLowerCase();
    return (
      txn.reference?.toLowerCase().includes(searchLower) ||
      txn.exam_type?.toLowerCase().includes(searchLower) ||
      txn.phone_number?.toLowerCase().includes(searchLower) ||
      txn.profiles?.full_name?.toLowerCase().includes(searchLower) ||
      txn.profiles?.email?.toLowerCase().includes(searchLower)
    );
  });

  const totalFilteredAmount = filteredTransactions.reduce(
    (sum, txn) => sum + Number(txn.amount || 0),
    0,
  );

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-background">
        <AppSidebar />
        <main className="flex-1 overflow-auto">
          <header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
            <div className="flex h-16 items-center gap-4 px-6">
              <SidebarTrigger />
              <h1 className="text-2xl font-bold">Education Services Management</h1>
            </div>
          </header>

          <div className="p-6 space-y-6">
            {/* Vending Provider Settings */}
            <Card>
              <CardHeader>
                <CardTitle>Vending Provider Settings</CardTitle>
                <CardDescription>
                  Select the education vending provider. Managed here — not in Treasury.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-4">
                  <Label htmlFor="vending-provider">Active Provider</Label>
                  <Select value={vendingProvider} onValueChange={(value: any) => updateEducationProvider(value)}>
                    <SelectTrigger id="vending-provider" className="w-[220px]">
                      <SelectValue placeholder="Select provider" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="mobilenig">MobileNig</SelectItem>
                      <SelectItem value="vtpass">VTPass</SelectItem>
                      <SelectItem value="smeplug">SMEPLUG</SelectItem>
                    </SelectContent>
                  </Select>
                  {vendingProvider !== "smeplug" && (
                    <Button
                      variant="outline"
                      onClick={importExamProducts}
                      disabled={isImporting}
                      className="flex items-center gap-2"
                    >
                      <RefreshCw className={`h-4 w-4 ${isImporting ? "animate-spin" : ""}`} />
                      {isImporting
                        ? "Importing…"
                        : vendingProvider === "vtpass"
                          ? "Import VTpass exams"
                          : "Import MobileNig exams"}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Service Availability Toggles */}
            <Card>
              <CardHeader>
                <CardTitle>Service Availability</CardTitle>
                <CardDescription>
                  Enable or disable education services for mobile app users
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex items-center justify-between py-4 border-b">
                  <div className="space-y-0.5">
                    <Label htmlFor="waec-availability" className="text-base font-semibold">
                      WAEC
                    </Label>
                    <p className="text-sm text-muted-foreground">
                      WAEC Result Checker PIN service
                    </p>
                  </div>
                  <Switch
                    id="waec-availability"
                    checked={serviceAvailability.WAEC}
                    onCheckedChange={(checked) => updateServiceAvailability('WAEC', checked)}
                  />
                </div>
                <div className="flex items-center justify-between py-4 border-b">
                  <div className="space-y-0.5">
                    <Label htmlFor="neco-availability" className="text-base font-semibold">
                      NECO
                    </Label>
                    <p className="text-sm text-muted-foreground">
                      NECO Result Checker PIN service
                    </p>
                  </div>
                  <Switch
                    id="neco-availability"
                    checked={serviceAvailability.NECO}
                    onCheckedChange={(checked) => updateServiceAvailability('NECO', checked)}
                  />
                </div>
                <div className="flex items-center justify-between py-4">
                  <div className="space-y-0.5">
                    <Label htmlFor="jamb-availability" className="text-base font-semibold">
                      JAMB
                    </Label>
                    <p className="text-sm text-muted-foreground">
                      JAMB Registration service
                    </p>
                  </div>
                  <Switch
                    id="jamb-availability"
                    checked={serviceAvailability.JAMB}
                    onCheckedChange={(checked) => updateServiceAvailability('JAMB', checked)}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Education Transactions */}
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Education Transactions</CardTitle>
                    <CardDescription>
                      View all education purchase transactions
                    </CardDescription>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={fetchTransactions}
                    disabled={loadingTransactions}
                    className="gap-2"
                  >
                    <RefreshCw className={`h-4 w-4 ${loadingTransactions ? 'animate-spin' : ''}`} />
                    Refresh
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-4 mb-4">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
                    <Input
                      placeholder="Search transactions..."
                      value={transactionSearchQuery}
                      onChange={(e) => setTransactionSearchQuery(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="w-[180px]">
                      <SelectValue placeholder="Filter by status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Status</SelectItem>
                      <SelectItem value="completed">Completed</SelectItem>
                      <SelectItem value="pending">Pending</SelectItem>
                      <SelectItem value="failed">Failed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="mb-4">
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-medium">Total Transaction Amount</CardTitle>
                      <CardDescription>
                        Sum of displayed education transactions
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold">{formatNaira(totalFilteredAmount)}</div>
                    </CardContent>
                  </Card>
                </div>

                <div className="rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Reference</TableHead>
                        <TableHead>User</TableHead>
                        <TableHead>Exam Type</TableHead>
                        <TableHead>Phone Number</TableHead>
                        <TableHead>Amount</TableHead>
                        <TableHead>Charge Fee</TableHead>
                        <TableHead>Balance</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Date</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {loadingTransactions ? (
                        <TableRow>
                          <TableCell colSpan={9} className="text-center text-muted-foreground">
                            Loading transactions...
                          </TableCell>
                        </TableRow>
                      ) : filteredTransactions.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={9} className="text-center text-muted-foreground">
                            No education transactions found
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredTransactions.map((txn) => (
                          <TableRow key={txn.id}>
                            <TableCell className="font-mono text-xs">{txn.reference}</TableCell>
                            <TableCell>
                              <div>
                                <div className="font-medium">
                                  {txn.profiles?.full_name || 'N/A'}
                                </div>
                                {txn.profiles?.email && (
                                  <div className="text-xs text-muted-foreground">{txn.profiles.email}</div>
                                )}
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline">{txn.exam_type}</Badge>
                            </TableCell>
                            <TableCell className="font-mono text-sm">
                              {txn.phone_number || '-'}
                            </TableCell>
                            <TableCell>
                              <div className="font-semibold">{formatNaira(txn.amount || 0)}</div>
                              {txn.purchase_amount && (
                                <div className="text-xs text-muted-foreground">
                                  Base: {formatNaira(txn.purchase_amount)}
                                </div>
                              )}
                            </TableCell>
                            <TableCell>
                              {txn.charge_fee ? formatNaira(txn.charge_fee) : '-'}
                            </TableCell>
                            <TableCell className="text-xs">
                              <div>{formatNaira(txn.balance_before || 0)} → {formatNaira(txn.balance_after || 0)}</div>
                            </TableCell>
                            <TableCell>
                              <Badge variant={getStatusBadgeVariant(txn.status)}>
                                {txn.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-sm">
                              {format(new Date(txn.created_at), 'MMM dd, yyyy HH:mm')}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </div>
        </main>
      </div>
    </SidebarProvider>
  );
}
