import { useEffect, useMemo, useState } from "react";
import { Percent, Save } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { formatNaira } from "@/lib/currency";
import {
  DEFAULT_PLATFORM_FEE_RATES,
  PLATFORM_FEE_CONFIG,
  PLATFORM_FEE_SETTING_KEY,
  calculatePercentFee,
  feeExample,
  formatFeePercent,
  loadPlatformFeeRates,
  parsePlatformFeeRates,
  percentInputToRate,
  rateToPercentInput,
  type PlatformFeeRates,
} from "@/lib/platform-fees";

const SAMPLE_AMOUNT = 1000;

function kindBadge(kind: (typeof PLATFORM_FEE_CONFIG)[number]["kind"]) {
  if (kind === "percent") return <Badge>Percentage</Badge>;
  if (kind === "markup") return <Badge variant="secondary">Plan markup</Badge>;
  return <Badge variant="outline">No surcharge</Badge>;
}

function sampleFeeFor(key: string, rates: PlatformFeeRates): number | null {
  switch (key) {
    case "airtime":
      return calculatePercentFee(SAMPLE_AMOUNT, rates.airtime);
    case "electricity":
      return calculatePercentFee(SAMPLE_AMOUNT, rates.electricity);
    case "cable":
      return calculatePercentFee(SAMPLE_AMOUNT, rates.cable);
    case "education":
      return calculatePercentFee(SAMPLE_AMOUNT, rates.education);
    case "betting":
      return calculatePercentFee(SAMPLE_AMOUNT, rates.betting);
    case "funding":
      return calculatePercentFee(SAMPLE_AMOUNT, rates.funding, rates.funding_min_ngn);
    case "transfer":
      return calculatePercentFee(SAMPLE_AMOUNT, rates.transfer, rates.transfer_min_ngn);
    default:
      return null;
  }
}

export function TreasuryFeesPanel() {
  const { toast } = useToast();
  const [rates, setRates] = useState<PlatformFeeRates>(DEFAULT_PLATFORM_FEE_RATES);
  const [percentInputs, setPercentInputs] = useState<Record<string, string>>({
    airtime: rateToPercentInput(DEFAULT_PLATFORM_FEE_RATES.airtime),
    electricity: rateToPercentInput(DEFAULT_PLATFORM_FEE_RATES.electricity),
    cable: rateToPercentInput(DEFAULT_PLATFORM_FEE_RATES.cable),
    education: rateToPercentInput(DEFAULT_PLATFORM_FEE_RATES.education),
    betting: rateToPercentInput(DEFAULT_PLATFORM_FEE_RATES.betting),
    funding: rateToPercentInput(DEFAULT_PLATFORM_FEE_RATES.funding),
    transfer: rateToPercentInput(DEFAULT_PLATFORM_FEE_RATES.transfer),
  });
  const [transferMin, setTransferMin] = useState(String(DEFAULT_PLATFORM_FEE_RATES.transfer_min_ngn));
  const [fundingMin, setFundingMin] = useState(String(DEFAULT_PLATFORM_FEE_RATES.funding_min_ngn));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const applyRates = (next: PlatformFeeRates) => {
    setRates(next);
    setPercentInputs({
      airtime: rateToPercentInput(next.airtime),
      electricity: rateToPercentInput(next.electricity),
      cable: rateToPercentInput(next.cable),
      education: rateToPercentInput(next.education),
      betting: rateToPercentInput(next.betting),
      funding: rateToPercentInput(next.funding),
      transfer: rateToPercentInput(next.transfer),
    });
    setTransferMin(String(next.transfer_min_ngn));
    setFundingMin(String(next.funding_min_ngn));
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const loaded = await loadPlatformFeeRates(supabase);
      if (!cancelled) {
        applyRates(loaded);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const draftRates = useMemo(() => {
    const next = { ...rates };
    for (const key of ["airtime", "electricity", "cable", "education", "betting", "funding", "transfer"] as const) {
      const parsed = percentInputToRate(percentInputs[key] ?? "");
      if (parsed != null) next[key] = parsed;
    }
    const tMin = Number(transferMin);
    const fMin = Number(fundingMin);
    if (Number.isFinite(tMin) && tMin >= 0) next.transfer_min_ngn = tMin;
    if (Number.isFinite(fMin) && fMin >= 0) next.funding_min_ngn = fMin;
    return next;
  }, [rates, percentInputs, transferMin, fundingMin]);

  const saveFees = async () => {
    for (const key of ["airtime", "electricity", "cable", "education", "betting", "funding", "transfer"] as const) {
      if (percentInputToRate(percentInputs[key] ?? "") == null) {
        toast({
          title: "Invalid percentage",
          description: `Enter a number from 0 to 100 for ${key}.`,
          variant: "destructive",
        });
        return;
      }
    }
    const tMin = Number(transferMin);
    const fMin = Number(fundingMin);
    if (![tMin, fMin].every((n) => Number.isFinite(n) && n >= 0)) {
      toast({
        title: "Invalid minimum fee",
        description: "Minimum naira fees must be 0 or greater.",
        variant: "destructive",
      });
      return;
    }

    const next = parsePlatformFeeRates({
      ...draftRates,
      transfer_min_ngn: tMin,
      funding_min_ngn: fMin,
    });

    setSaving(true);
    try {
      const { error } = await supabase.from("app_settings").upsert(
        {
          setting_key: PLATFORM_FEE_SETTING_KEY,
          setting_value: next,
          setting_category: "commissions",
          description: "Platform surcharge percentages charged on purchases, wallet funding, and transfers",
        },
        { onConflict: "setting_key" },
      );
      if (error) throw error;
      applyRates(next);
      toast({
        title: "Fee rates saved",
        description: "New percentages apply on the next purchase, funding, or transfer.",
      });
    } catch (error) {
      toast({
        title: "Could not save fee rates",
        description: error instanceof Error ? error.message : "Try again",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Percent className="h-5 w-5" /> Platform fee configuration
            </CardTitle>
            <CardDescription>
              Set the surcharge percentage for each service. Saved rates are used on purchases, wallet
              funding, and transfers. Data stays a plan markup, not a percentage.
            </CardDescription>
          </div>
          <Button onClick={saveFees} disabled={saving || loading}>
            <Save className="mr-2 h-4 w-4" />
            {saving ? "Saving…" : "Save percentages"}
          </Button>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Service</TableHead>
                <TableHead>Fee %</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Charged on</TableHead>
                <TableHead className="text-right">On ₦1,000</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {PLATFORM_FEE_CONFIG.map((fee) => {
                const sampleFee = sampleFeeFor(fee.key, draftRates);
                const rate = fee.rateKey ? draftRates[fee.rateKey] : null;
                return (
                  <TableRow key={fee.key}>
                    <TableCell className="font-medium">{fee.service}</TableCell>
                    <TableCell>
                      {fee.editable && fee.rateKey ? (
                        <div className="flex items-center gap-2">
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            step="0.01"
                            className="w-24"
                            value={percentInputs[fee.rateKey] ?? ""}
                            onChange={(event) =>
                              setPercentInputs((current) => ({
                                ...current,
                                [fee.rateKey as string]: event.target.value,
                              }))
                            }
                            disabled={loading}
                          />
                          <span className="text-sm text-muted-foreground">%</span>
                        </div>
                      ) : (
                        <span className="text-lg font-semibold text-primary">{formatFeePercent(rate)}</span>
                      )}
                    </TableCell>
                    <TableCell>{kindBadge(fee.kind)}</TableCell>
                    <TableCell className="max-w-[220px] text-sm text-muted-foreground">{fee.chargedOn}</TableCell>
                    <TableCell className="text-right text-sm">
                      {sampleFee == null
                        ? "Varies by plan"
                        : sampleFee === 0
                          ? formatNaira(0)
                          : fee.key === "funding"
                            ? `${formatNaira(sampleFee)} fee`
                            : formatNaira(sampleFee)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="funding-min">Wallet funding minimum fee (₦)</Label>
              <Input
                id="funding-min"
                type="number"
                min={0}
                step="1"
                value={fundingMin}
                onChange={(event) => setFundingMin(event.target.value)}
                disabled={loading}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="transfer-min">Transfer minimum fee (₦)</Label>
              <Input
                id="transfer-min"
                type="number"
                min={0}
                step="1"
                value={transferMin}
                onChange={(event) => setTransferMin(event.target.value)}
                disabled={loading}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {PLATFORM_FEE_CONFIG.map((fee) => {
          const rate = fee.rateKey ? draftRates[fee.rateKey] : null;
          return (
            <Card key={`${fee.key}-detail`}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-lg">{fee.service}</CardTitle>
                    <CardDescription>{fee.chargedOn}</CardDescription>
                  </div>
                  <span className="text-2xl font-bold text-primary">{formatFeePercent(rate)}</span>
                </div>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p>
                  <span className="font-medium">Example: </span>
                  {feeExample(fee.key, draftRates)}
                </p>
                <p className="text-muted-foreground">{fee.notes}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
