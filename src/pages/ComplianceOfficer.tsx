import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { ShieldCheck, AlertTriangle, FileText, RefreshCw, Snowflake, Unlock } from "lucide-react";
import {
  complianceService,
  type ComplianceAction,
  type ComplianceCase,
  type ComplianceIncident,
  type ComplianceNote,
  type CompliancePolicy,
  type ComplianceSummary,
  type KycRow,
} from "@/services/complianceService";

const CATEGORIES = [
  { value: "aml", label: "AML / CFT" },
  { value: "fraud", label: "Fraud" },
  { value: "kyc", label: "KYC" },
  { value: "ndpr", label: "NDPR / Data" },
  { value: "account_review", label: "Account review" },
  { value: "sar", label: "Suspicious activity" },
  { value: "other", label: "Other" },
];

function severityBadge(value: string) {
  if (value === "critical" || value === "high") return "destructive" as const;
  if (value === "medium") return "secondary" as const;
  return "outline" as const;
}

function safeDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : format(date, "dd MMM yyyy, h:mm a");
}

export default function ComplianceOfficer() {
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<ComplianceSummary | null>(null);
  const [cases, setCases] = useState<ComplianceCase[]>([]);
  const [incidents, setIncidents] = useState<ComplianceIncident[]>([]);
  const [policies, setPolicies] = useState<CompliancePolicy[]>([]);
  const [actions, setActions] = useState<ComplianceAction[]>([]);
  const [kycRows, setKycRows] = useState<KycRow[]>([]);
  const [kycSearch, setKycSearch] = useState("");
  const [watchSuspended, setWatchSuspended] = useState<Array<{ id: string; full_name: string | null; email: string | null; status: string }>>([]);
  const [watchDeletes, setWatchDeletes] = useState<Array<{ id: string; email: string | null; full_name: string | null; status: string; deletion_reason: string | null; requested_at: string }>>([]);

  const [caseForm, setCaseForm] = useState({
    title: "",
    category: "account_review",
    severity: "medium",
    email: "",
    related_reference: "",
    note: "",
  });
  const [incidentForm, setIncidentForm] = useState({
    title: "",
    severity: "medium",
    systems_impacted: "",
    details: "",
    action_taken: "",
  });
  const [selectedCase, setSelectedCase] = useState<ComplianceCase | null>(null);
  const [notes, setNotes] = useState<ComplianceNote[]>([]);
  const [newNote, setNewNote] = useState("");
  const [resolution, setResolution] = useState("");
  const [freezeReason, setFreezeReason] = useState("");
  const [editingPolicy, setEditingPolicy] = useState<CompliancePolicy | null>(null);
  const [policyDraft, setPolicyDraft] = useState({ name: "", version: "", body: "" });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [summaryData, caseData, incidentData, policyData, actionData, watch] = await Promise.all([
        complianceService.summary(),
        complianceService.listCases(),
        complianceService.listIncidents(),
        complianceService.listPolicies(),
        complianceService.listActions(),
        complianceService.watchlist(),
      ]);
      setSummary(summaryData);
      setCases(caseData || []);
      setIncidents(incidentData || []);
      setPolicies(policyData || []);
      setActions(actionData || []);
      setWatchSuspended(watch.suspended || []);
      setWatchDeletes(watch.deletions || []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load compliance data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openCase = async (row: ComplianceCase) => {
    setSelectedCase(row);
    setResolution(row.resolution || "");
    setFreezeReason("");
    try {
      setNotes(await complianceService.listNotes(row.id));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load notes");
    }
  };

  const handleCreateCase = async () => {
    try {
      await complianceService.createCase(caseForm);
      toast.success("Case opened");
      setCaseForm({ title: "", category: "account_review", severity: "medium", email: "", related_reference: "", note: "" });
      await loadAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open case");
    }
  };

  const handleUpdateCase = async (status: string) => {
    if (!selectedCase) return;
    try {
      const updated = await complianceService.updateCase({
        case_id: selectedCase.id,
        status,
        resolution: resolution || undefined,
      });
      toast.success(`Case ${status}`);
      setSelectedCase({ ...selectedCase, ...updated });
      await loadAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update case");
    }
  };

  const handleAddNote = async () => {
    if (!selectedCase || !newNote.trim()) return;
    try {
      await complianceService.addNote(selectedCase.id, newNote.trim());
      setNewNote("");
      setNotes(await complianceService.listNotes(selectedCase.id));
      toast.success("Note saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save note");
    }
  };

  const handleFreeze = async (status: "active" | "suspended") => {
    if (!selectedCase?.user_id) {
      toast.error("This case is not linked to a customer");
      return;
    }
    if (!freezeReason.trim()) {
      toast.error("Enter a freeze / reactivation reason");
      return;
    }
    try {
      await complianceService.setAccountStatus({
        user_id: selectedCase.user_id,
        status,
        reason: freezeReason.trim(),
        case_id: selectedCase.id,
      });
      toast.success(status === "suspended" ? "Account frozen" : "Account reactivated");
      setNotes(await complianceService.listNotes(selectedCase.id));
      await loadAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update account");
    }
  };

  const handleCreateIncident = async () => {
    try {
      await complianceService.createIncident(incidentForm);
      toast.success("Incident logged");
      setIncidentForm({ title: "", severity: "medium", systems_impacted: "", details: "", action_taken: "" });
      await loadAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not log incident");
    }
  };

  const handleIncidentStatus = async (incident: ComplianceIncident, status: string) => {
    try {
      await complianceService.updateIncident(incident.id, { status });
      toast.success(`Incident ${status}`);
      await loadAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update incident");
    }
  };

  const handleKycSearch = async () => {
    try {
      setKycRows(await complianceService.listKyc(kycSearch));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "KYC lookup failed");
    }
  };

  const handleSavePolicy = async () => {
    if (!editingPolicy) return;
    try {
      await complianceService.upsertPolicy({
        id: editingPolicy.id,
        name: policyDraft.name,
        version: policyDraft.version,
        body: policyDraft.body,
      });
      toast.success("Policy updated");
      setEditingPolicy(null);
      await loadAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save policy");
    }
  };

  return (
    <SidebarProvider>
      <div className="flex w-full min-h-screen">
        <AppSidebar />
        <main className="flex-1">
          <div className="flex items-center justify-between p-4 border-b">
            <div>
              <h1 className="text-2xl font-bold flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#FF7F00]" />
                Compliance
              </h1>
              <p className="text-sm text-muted-foreground">
                Investigate customers, freeze wallets, log incidents, and keep AML / KYC / NDPR evidence.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => void loadAll()} disabled={loading}>
                <RefreshCw className="w-4 h-4 mr-1" />
                Refresh
              </Button>
              <SidebarTrigger />
            </div>
          </div>

          <div className="p-6 space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
              {[
                { label: "Open cases", value: summary?.open_cases ?? "—" },
                { label: "Investigating", value: summary?.investigating_cases ?? "—" },
                { label: "Frozen accounts", value: summary?.suspended_accounts ?? "—" },
                { label: "Deletion queue", value: summary?.pending_deletions ?? "—" },
                { label: "Open incidents", value: summary?.open_incidents ?? "—" },
                { label: "NIN on file", value: summary?.kyc_nin_on_file ?? "—" },
                { label: "Actions (90d)", value: summary?.actions_90d ?? "—" },
              ].map((item) => (
                <Card key={item.label}>
                  <CardContent className="pt-4">
                    <p className="text-xs text-muted-foreground uppercase">{item.label}</p>
                    <p className="text-2xl font-semibold">{loading ? "…" : item.value}</p>
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 text-sm">
              <Button variant="outline" size="sm" asChild>
                <Link to="/audits">Open audits</Link>
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link to="/users">Open users</Link>
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link to="/deleted-accounts">Deleted accounts</Link>
              </Button>
            </div>

            <Tabs defaultValue="queue">
              <TabsList className="flex flex-wrap h-auto">
                <TabsTrigger value="queue">Work queue</TabsTrigger>
                <TabsTrigger value="cases">Cases</TabsTrigger>
                <TabsTrigger value="kyc">KYC</TabsTrigger>
                <TabsTrigger value="incidents">Incidents</TabsTrigger>
                <TabsTrigger value="policies">Playbooks</TabsTrigger>
                <TabsTrigger value="log">Action log</TabsTrigger>
              </TabsList>

              <TabsContent value="queue" className="space-y-4 mt-4">
                <Card>
                  <CardHeader>
                    <CardTitle>How this desk operates</CardTitle>
                    <CardDescription>
                      1) A signal appears (frozen wallet, deletion request, or you open a case). 2) Investigate with notes and transaction references.
                      3) Freeze or reactivate the account with a written reason. 4) Close the case with a resolution. High-risk AML stays escalated until reviewed.
                    </CardDescription>
                  </CardHeader>
                </Card>
                <div className="grid md:grid-cols-2 gap-4">
                  <Card>
                    <CardHeader>
                      <CardTitle>Frozen accounts</CardTitle>
                      <CardDescription>Profile status is suspended. Open a case before reactivating.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      {watchSuspended.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No frozen accounts.</p>
                      ) : (
                        watchSuspended.map((row) => (
                          <div key={row.id} className="border rounded-md p-3 text-sm">
                            <div className="font-medium">{row.full_name || row.email}</div>
                            <div className="text-muted-foreground">{row.email}</div>
                            <Badge variant="destructive">{row.status}</Badge>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle>Deletion requests</CardTitle>
                      <CardDescription>NDPR queue. Confirm open balances, then process on Deleted Accounts.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      {watchDeletes.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No pending deletions.</p>
                      ) : (
                        watchDeletes.map((row) => (
                          <div key={row.id} className="border rounded-md p-3 text-sm">
                            <div className="font-medium">{row.full_name || row.email}</div>
                            <div className="text-muted-foreground">{row.deletion_reason || "No reason given"}</div>
                            <div className="text-xs">{safeDate(row.requested_at)} · {row.status}</div>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                </div>
              </TabsContent>

              <TabsContent value="cases" className="space-y-4 mt-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Open a case</CardTitle>
                    <CardDescription>
                      Link a customer email when the review is about a wallet. Add a transaction reference so audits can trace it.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid md:grid-cols-2 gap-3">
                    <div className="space-y-1 md:col-span-2">
                      <Label>Title</Label>
                      <Input value={caseForm.title} onChange={(e) => setCaseForm({ ...caseForm, title: e.target.value })} placeholder="Unusual funding + betting spend" />
                    </div>
                    <div className="space-y-1">
                      <Label>Category</Label>
                      <Select value={caseForm.category} onValueChange={(value) => setCaseForm({ ...caseForm, category: value })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {CATEGORIES.map((item) => (
                            <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Severity</Label>
                      <Select value={caseForm.severity} onValueChange={(value) => setCaseForm({ ...caseForm, severity: value })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="low">low</SelectItem>
                          <SelectItem value="medium">medium</SelectItem>
                          <SelectItem value="high">high</SelectItem>
                          <SelectItem value="critical">critical</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Customer email</Label>
                      <Input value={caseForm.email} onChange={(e) => setCaseForm({ ...caseForm, email: e.target.value })} placeholder="optional, links the wallet" />
                    </div>
                    <div className="space-y-1">
                      <Label>Transaction / ticket ref</Label>
                      <Input value={caseForm.related_reference} onChange={(e) => setCaseForm({ ...caseForm, related_reference: e.target.value })} />
                    </div>
                    <div className="space-y-1 md:col-span-2">
                      <Label>Opening note</Label>
                      <Textarea value={caseForm.note} onChange={(e) => setCaseForm({ ...caseForm, note: e.target.value })} rows={3} />
                    </div>
                    <Button className="bg-[#FF7F00] hover:bg-[#FF7F00]/90 text-white" onClick={() => void handleCreateCase()}>
                      Open case
                    </Button>
                  </CardContent>
                </Card>

                <Card>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Case</TableHead>
                        <TableHead>Customer</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Severity</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {cases.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center text-muted-foreground py-8">No cases yet.</TableCell>
                        </TableRow>
                      ) : (
                        cases.map((row) => (
                          <TableRow key={row.id}>
                            <TableCell>
                              <div className="font-mono text-xs">{row.case_number}</div>
                              <div className="font-medium">{row.title}</div>
                            </TableCell>
                            <TableCell>{row.user?.email || "Unlinked"}</TableCell>
                            <TableCell>{row.category}</TableCell>
                            <TableCell><Badge variant={severityBadge(row.severity)}>{row.severity}</Badge></TableCell>
                            <TableCell>{row.status}</TableCell>
                            <TableCell>
                              <Button size="sm" variant="outline" onClick={() => void openCase(row)}>Work case</Button>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </Card>
              </TabsContent>

              <TabsContent value="kyc" className="space-y-4 mt-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Identity on file</CardTitle>
                    <CardDescription>
                      Search a customer. Only last 4 digits of NIN/BVN are shown. Missing identity on a frozen or high-risk account should become a KYC case.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex gap-2">
                    <Input placeholder="Name, email or phone" value={kycSearch} onChange={(e) => setKycSearch(e.target.value)} />
                    <Button onClick={() => void handleKycSearch()}>Search</Button>
                  </CardContent>
                </Card>
                <Card>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Customer</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>NIN</TableHead>
                        <TableHead>BVN</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {kycRows.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={4} className="text-center text-muted-foreground py-8">Search to load identity records.</TableCell>
                        </TableRow>
                      ) : (
                        kycRows.map((row) => (
                          <TableRow key={row.id}>
                            <TableCell>
                              <div>{row.full_name || "—"}</div>
                              <div className="text-xs text-muted-foreground">{row.email}</div>
                            </TableCell>
                            <TableCell>
                              <Badge variant={row.status === "active" ? "default" : "destructive"}>{row.status}</Badge>
                            </TableCell>
                            <TableCell>{row.has_nin ? row.nin_last4 : "Not on file"}</TableCell>
                            <TableCell>{row.has_bvn ? row.bvn_last4 : "Not on file"}</TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </Card>
              </TabsContent>

              <TabsContent value="incidents" className="space-y-4 mt-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Log an incident</CardTitle>
                    <CardDescription>
                      Use this for system or process events (OTP abuse, vendor outage with data risk, staff credential issue). Account-specific reviews belong in Cases.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid md:grid-cols-2 gap-3">
                    <Input className="md:col-span-2" placeholder="Title" value={incidentForm.title} onChange={(e) => setIncidentForm({ ...incidentForm, title: e.target.value })} />
                    <Select value={incidentForm.severity} onValueChange={(value) => setIncidentForm({ ...incidentForm, severity: value })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="low">low</SelectItem>
                        <SelectItem value="medium">medium</SelectItem>
                        <SelectItem value="high">high</SelectItem>
                        <SelectItem value="critical">critical</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input placeholder="Systems impacted" value={incidentForm.systems_impacted} onChange={(e) => setIncidentForm({ ...incidentForm, systems_impacted: e.target.value })} />
                    <Textarea className="md:col-span-2" placeholder="What happened" value={incidentForm.details} onChange={(e) => setIncidentForm({ ...incidentForm, details: e.target.value })} />
                    <Textarea className="md:col-span-2" placeholder="Action already taken" value={incidentForm.action_taken} onChange={(e) => setIncidentForm({ ...incidentForm, action_taken: e.target.value })} />
                    <Button className="bg-[#FF7F00] hover:bg-[#FF7F00]/90 text-white" onClick={() => void handleCreateIncident()}>
                      Submit incident
                    </Button>
                  </CardContent>
                </Card>
                {incidents.map((incident) => (
                  <Card key={incident.id}>
                    <CardHeader className="flex flex-row items-start justify-between">
                      <div>
                        <CardTitle className="text-base">{incident.title}</CardTitle>
                        <CardDescription>{safeDate(incident.created_at)} · {incident.systems_impacted || "No systems listed"}</CardDescription>
                      </div>
                      <div className="flex gap-2">
                        <Badge variant={severityBadge(incident.severity)}>{incident.severity}</Badge>
                        <Badge variant="outline">{incident.status}</Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      <p>{incident.details}</p>
                      {incident.action_taken ? <p className="text-muted-foreground">Action: {incident.action_taken}</p> : null}
                      <div className="flex gap-2">
                        <Button size="sm" variant="outline" onClick={() => void handleIncidentStatus(incident, "contained")}>Mark contained</Button>
                        <Button size="sm" variant="outline" onClick={() => void handleIncidentStatus(incident, "resolved")}>Mark resolved</Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </TabsContent>

              <TabsContent value="policies" className="space-y-4 mt-4">
                {policies.map((policy) => (
                  <Card key={policy.id}>
                    <CardHeader className="flex flex-row items-start justify-between">
                      <div>
                        <CardTitle className="text-base flex items-center gap-2">
                          <FileText className="w-4 h-4" />
                          {policy.name}
                        </CardTitle>
                        <CardDescription>{policy.version} · updated {safeDate(policy.updated_at)}</CardDescription>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingPolicy(policy);
                          setPolicyDraft({ name: policy.name, version: policy.version, body: policy.body });
                        }}
                      >
                        Edit playbook
                      </Button>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm whitespace-pre-wrap text-muted-foreground">{policy.body}</p>
                    </CardContent>
                  </Card>
                ))}
              </TabsContent>

              <TabsContent value="log" className="mt-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Compliance action log</CardTitle>
                    <CardDescription>Every freeze, case change, note, and policy edit is stored here for audits.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {actions.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No actions yet.</p>
                    ) : (
                      actions.map((row) => (
                        <div key={row.id} className="border rounded-md p-3 text-sm">
                          <div className="flex items-center justify-between">
                            <Badge variant="outline">{row.action}</Badge>
                            <span className="text-xs text-muted-foreground">{safeDate(row.created_at)}</span>
                          </div>
                          <p className="mt-1">{row.detail}</p>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>
        </main>
      </div>

      <Dialog open={Boolean(selectedCase)} onOpenChange={(open) => !open && setSelectedCase(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{selectedCase?.case_number} · {selectedCase?.title}</DialogTitle>
            <DialogDescription>
              {selectedCase?.category} · {selectedCase?.user?.email || "No customer linked"} · wallet {selectedCase?.user?.status || "n/a"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => void handleUpdateCase("investigating")}>Investigating</Button>
              <Button size="sm" variant="outline" onClick={() => void handleUpdateCase("escalated")}>Escalate</Button>
              <Button size="sm" variant="outline" onClick={() => void handleUpdateCase("resolved")}>Resolve</Button>
              <Button size="sm" variant="outline" onClick={() => void handleUpdateCase("closed")}>Close</Button>
            </div>
            {selectedCase?.user_id ? (
              <div className="rounded-md border p-3 space-y-2">
                <Label>Freeze / reactivate reason</Label>
                <Textarea value={freezeReason} onChange={(e) => setFreezeReason(e.target.value)} rows={2} placeholder="Required. Stored on the case and action log." />
                <div className="flex gap-2">
                  <Button size="sm" variant="destructive" onClick={() => void handleFreeze("suspended")}>
                    <Snowflake className="w-4 h-4 mr-1" /> Freeze account
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void handleFreeze("active")}>
                    <Unlock className="w-4 h-4 mr-1" /> Reactivate
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" /> Link a customer email when opening the case to freeze a wallet.
              </p>
            )}
            <div className="space-y-1">
              <Label>Resolution</Label>
              <Textarea value={resolution} onChange={(e) => setResolution(e.target.value)} rows={2} placeholder="Outcome before resolve/close" />
            </div>
            <div className="space-y-2">
              <Label>Working notes</Label>
              {notes.map((note) => (
                <div key={note.id} className="text-sm border rounded-md p-2">
                  <div className="text-xs text-muted-foreground">{safeDate(note.created_at)}</div>
                  {note.note}
                </div>
              ))}
              <Textarea value={newNote} onChange={(e) => setNewNote(e.target.value)} rows={2} placeholder="Add evidence, refs, calls…" />
              <Button size="sm" onClick={() => void handleAddNote()}>Add note</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editingPolicy)} onOpenChange={(open) => !open && setEditingPolicy(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit playbook</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input value={policyDraft.name} onChange={(e) => setPolicyDraft({ ...policyDraft, name: e.target.value })} />
            <Input value={policyDraft.version} onChange={(e) => setPolicyDraft({ ...policyDraft, version: e.target.value })} />
            <Textarea rows={10} value={policyDraft.body} onChange={(e) => setPolicyDraft({ ...policyDraft, body: e.target.value })} />
          </div>
          <DialogFooter>
            <Button onClick={() => void handleSavePolicy()}>Save playbook</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SidebarProvider>
  );
}
