import { useState, useEffect } from "react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { useAdminAccess } from "@/context/AdminAccessContext";
import { UserPlus, Edit2, Trash2 } from "lucide-react";
import { AddStaffDialog, type StaffSavePayload } from "@/components/AddStaffDialog";
import { STAFF_DEPARTMENTS } from "@/config/staff-roles";
import { staffManagementService, type StaffDepartment, type StaffMemberView, type StaffRole as DBStaffRole } from "@/services/staffManagementService";
import { RoleTaskAssignmentDialog } from "@/components/RoleTaskAssignmentDialog";

interface Stats {
  total: number;
  active: number;
  onLeave: number;
  suspended: number;
  terminated: number;
}

export default function StaffManagement() {
  const { isSuperAdmin } = useAdminAccess();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<Stats>({ total: 0, active: 0, onLeave: 0, suspended: 0, terminated: 0 });
  const [staffMembers, setStaffMembers] = useState<StaffMemberView[]>([]);
  const [roles, setRoles] = useState<DBStaffRole[]>([]);
  const [departments, setDepartments] = useState<StaffDepartment[]>([]);
  const [activityLogs, setActivityLogs] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTab, setSelectedTab] = useState("staff");
  
  // Dialog states
  const [isAddStaffOpen, setIsAddStaffOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMemberView | null>(null);
  const [isRoleTaskDialogOpen, setIsRoleTaskDialogOpen] = useState(false);
  const [selectedRole, setSelectedRole] = useState<DBStaffRole | null>(null);
  const [selectedRoleTasks, setSelectedRoleTasks] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("all");

  useEffect(() => {
    if (isSuperAdmin) {
      loadAll();
    } else {
      toast.error("Only Super Admin can access staff management");
      setLoading(false);
    }
  }, [isSuperAdmin]);

  const loadAll = async () => {
    try {
      setLoading(true);
      await Promise.all([
        loadStaffMembers(),
        loadRoles(),
        loadDepartments(),
        loadActivityLogs(),
      ]);
    } catch (error) {
      console.error("Error loading data:", error);
      toast.error("Failed to load staff data");
    } finally {
      setLoading(false);
    }
  };

  const loadStaffMembers = async () => {
    try {
      const members = await staffManagementService.getStaffMembers();
      setStaffMembers(members);
      
      // Calculate stats
      const stats: Stats = {
        total: members.length,
        active: members.filter((m) => m.employment_status === "active").length,
        onLeave: members.filter((m) => m.employment_status === "on_leave").length,
        suspended: members.filter((m) => m.employment_status === "suspended").length,
        terminated: members.filter((m) => m.employment_status === "terminated").length,
      };
      setStats(stats);
    } catch (error) {
      console.error("Error loading staff members:", error);
      throw error;
    }
  };

  const loadRoles = async () => {
    try {
      const allRoles = await staffManagementService.getRoles();
      setRoles(allRoles);
    } catch (error) {
      console.error("Error loading roles:", error);
      throw error;
    }
  };

  const loadDepartments = async () => {
    try {
      const rows = await staffManagementService.getDepartments();
      setDepartments(rows);
    } catch (error) {
      console.error("Error loading departments:", error);
      setDepartments([]);
    }
  };

  const loadActivityLogs = async () => {
    try {
      const logs = await staffManagementService.getActivityLogs(50);
      setActivityLogs(logs);
    } catch (error) {
      console.error("Error loading activity logs:", error);
      throw error;
    }
  };

  const handleAddStaff = async (data: StaffSavePayload) => {
    try {
      setLoading(true);
      if (editingStaff) {
        await staffManagementService.updateStaffMember(editingStaff.id, {
          staff_role_id: data.staff_role_id,
          employee_id: data.employee_id,
          hire_date: data.hire_date,
          notes: data.notes,
        });
        toast.success("Staff member updated");
      } else {
        await staffManagementService.createStaffMember(data);
        toast.success("Staff member added. They will only see features for the assigned role.");
      }
      setEditingStaff(null);
      setIsAddStaffOpen(false);
      await loadStaffMembers();
    } catch (error) {
      console.error("Error saving staff member:", error);
      toast.error(error instanceof Error ? error.message : "Failed to save staff member");
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteStaff = async (staffId: string) => {
    if (!confirm("Are you sure you want to delete this staff member?")) return;
    
    try {
      setLoading(true);
      await staffManagementService.deleteStaffMember(staffId);
      toast.success("Staff member deleted successfully");
      await loadStaffMembers();
    } catch (error) {
      console.error("Error deleting staff member:", error);
      toast.error("Failed to delete staff member");
    } finally {
      setLoading(false);
    }
  };

  const handleChangeStatus = async (staffId: string, newStatus: "active" | "on_leave" | "suspended" | "terminated") => {
    try {
      setLoading(true);
      await staffManagementService.changeEmploymentStatus(staffId, newStatus);
      toast.success("Employment status updated");
      await loadStaffMembers();
    } catch (error) {
      console.error("Error changing status:", error);
      toast.error("Failed to update status");
    } finally {
      setLoading(false);
    }
  };

  const handleManageRoleTasks = async (role: DBStaffRole) => {
    try {
      const tasks = await staffManagementService.getTasksForRole(role.id);
      setSelectedRole(role);
      setSelectedRoleTasks(tasks);
      setIsRoleTaskDialogOpen(true);
    } catch (error) {
      console.error("Error loading role tasks:", error);
      toast.error("Failed to load role tasks");
    }
  };

  const handleSaveRoleTasks = async (taskKeys: string[]) => {
    if (!selectedRole) return;
    
    try {
      await staffManagementService.assignTasksToRole(selectedRole.id, taskKeys);
      toast.success("Role tasks updated successfully");
      await loadRoles();
      await loadActivityLogs();
    } catch (error) {
      console.error("Error saving role tasks:", error);
      toast.error("Failed to save role tasks");
    }
  };

  if (!isSuperAdmin) {
    return (
      <SidebarProvider>
        <div className="flex w-full">
          <AppSidebar />
          <main className="flex-1">
            <div className="flex items-center justify-between p-4 border-b">
              <h1 className="text-2xl font-bold">Staff Management</h1>
              <SidebarTrigger />
            </div>
            <div className="p-6">
              <Card className="border-red-200 bg-red-50">
                <CardHeader>
                  <CardTitle className="text-red-900">Access Denied</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-red-700">Only Super Admin users can access staff management. Please contact an administrator.</p>
                </CardContent>
              </Card>
            </div>
          </main>
        </div>
      </SidebarProvider>
    );
  }

  const filteredStaff = staffMembers.filter((staff) => {
    const query = searchQuery.toLowerCase();
    const matchesSearch = !query || staff.full_name?.toLowerCase().includes(query) || staff.email?.toLowerCase().includes(query) || staff.employee_id.toLowerCase().includes(query);
    const matchesStatus = statusFilter === "all" || staff.employment_status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <SidebarProvider>
      <div className="flex w-full">
        <AppSidebar />
        <main className="flex-1">
          <div className="flex items-center justify-between p-4 border-b">
            <h1 className="text-2xl font-bold">Staff Management</h1>
            <SidebarTrigger />
          </div>

          <div className="p-6 space-y-6">
            {/* Stats */}
            <div className="grid grid-cols-5 gap-4">
              <Card>
                <CardContent className="pt-6">
                  <div className="text-center">
                    <div className="text-3xl font-bold">{stats.total}</div>
                    <p className="text-sm text-gray-600">Total Staff</p>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-6">
                  <div className="text-center">
                    <div className="text-3xl font-bold text-green-600">{stats.active}</div>
                    <p className="text-sm text-gray-600">Active</p>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-6">
                  <div className="text-center">
                    <div className="text-3xl font-bold text-yellow-600">{stats.onLeave}</div>
                    <p className="text-sm text-gray-600">On Leave</p>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-6">
                  <div className="text-center">
                    <div className="text-3xl font-bold text-red-600">{stats.suspended}</div>
                    <p className="text-sm text-gray-600">Suspended</p>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-6">
                  <div className="text-center">
                    <div className="text-3xl font-bold text-gray-600">{stats.terminated}</div>
                    <p className="text-sm text-gray-600">Terminated</p>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Tabs */}
            <Tabs value={selectedTab} onValueChange={setSelectedTab}>
              <TabsList className="grid w-full grid-cols-4">
                <TabsTrigger value="staff">Staff Members</TabsTrigger>
                <TabsTrigger value="roles">Roles</TabsTrigger>
                <TabsTrigger value="departments">Departments</TabsTrigger>
                <TabsTrigger value="activity">Activity Logs</TabsTrigger>
              </TabsList>

              {/* Staff Members Tab */}
              <TabsContent value="staff" className="space-y-4">
                <div className="flex gap-2 items-end">
                  <div className="flex-1">
                    <Input
                      placeholder="Search by name, email, or employee ID..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      disabled={loading}
                    />
                  </div>
                  <Select value={statusFilter} onValueChange={setStatusFilter} disabled={loading}>
                    <SelectTrigger className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Status</SelectItem>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="on_leave">On Leave</SelectItem>
                      <SelectItem value="suspended">Suspended</SelectItem>
                      <SelectItem value="terminated">Terminated</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button onClick={() => { setEditingStaff(null); setIsAddStaffOpen(true); }} disabled={loading}>
                    <UserPlus className="w-4 h-4 mr-2" />
                    Add Staff
                  </Button>
                </div>

                <Card>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Employee ID</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>Department</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Hire Date</TableHead>
                        <TableHead className="w-20">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {loading ? (
                        <TableRow>
                          <TableCell colSpan={8} className="text-center py-8">Loading...</TableCell>
                        </TableRow>
                      ) : filteredStaff.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={8} className="text-center py-8 text-gray-500">No staff members found</TableCell>
                        </TableRow>
                      ) : (
                        filteredStaff.map((staff) => (
                          <TableRow key={staff.id}>
                            <TableCell className="font-mono text-sm">{staff.employee_id}</TableCell>
                            <TableCell>{staff.full_name}</TableCell>
                            <TableCell>{staff.email}</TableCell>
                            <TableCell>{staff.role_name}</TableCell>
                            <TableCell>{staff.department_label || "-"}</TableCell>
                            <TableCell>
                              <Select
                                value={staff.employment_status}
                                onValueChange={(value) =>
                                  handleChangeStatus(
                                    staff.id,
                                    value as "active" | "on_leave" | "suspended" | "terminated",
                                  )
                                }
                              >
                                <SelectTrigger className="w-32 h-8">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="active">active</SelectItem>
                                  <SelectItem value="on_leave">on leave</SelectItem>
                                  <SelectItem value="suspended">suspended</SelectItem>
                                  <SelectItem value="terminated">terminated</SelectItem>
                                </SelectContent>
                              </Select>
                            </TableCell>
                            <TableCell>{staff.hire_date}</TableCell>
                            <TableCell>
                              <div className="flex gap-2">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => { setEditingStaff(staff); setIsAddStaffOpen(true); }}
                                >
                                  <Edit2 className="w-4 h-4" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleDeleteStaff(staff.id)}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </Card>
              </TabsContent>

              {/* Roles Tab */}
              <TabsContent value="roles" className="space-y-4">
                <Card>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Role Name</TableHead>
                        <TableHead>Department</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead>Tasks</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {loading ? (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center py-8">Loading...</TableCell>
                        </TableRow>
                      ) : roles.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center py-8 text-gray-500">No roles found</TableCell>
                        </TableRow>
                      ) : (
                        roles.map((role) => (
                          <TableRow key={role.id}>
                            <TableCell className="font-semibold">{role.role_name}</TableCell>
                            <TableCell>{role.department_label || "-"}</TableCell>
                            <TableCell>{role.description}</TableCell>
                            <TableCell>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleManageRoleTasks(role)}
                              >
                                Manage Tasks
                              </Button>
                            </TableCell>
                            <TableCell>
                              <Badge variant={role.is_active ? "default" : "secondary"}>
                                {role.is_active ? "Active" : "Inactive"}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </Card>
              </TabsContent>

              {/* Departments Tab */}
              <TabsContent value="departments">
                <Card>
                  <CardHeader>
                    <CardTitle>Departments</CardTitle>
                    <CardDescription>
                      Mapped to this admin workspace: Finance, Operations, Support, People, Compliance, Marketing, and Technology.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {(departments.length ? departments : STAFF_DEPARTMENTS.map((dept) => ({
                      id: dept.key,
                      key: dept.key,
                      label: dept.label,
                      description: "",
                      is_active: true,
                    }))).map((dept) => (
                      <div key={dept.id} className="rounded-md border p-3">
                        <div className="font-medium">{dept.label}</div>
                        <p className="text-sm text-muted-foreground">
                          {dept.description || roles.filter((role) => role.department_id === dept.id || role.department_label === dept.label).map((role) => role.role_name).join(", ") || "No roles listed"}
                        </p>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Activity Logs Tab */}
              <TabsContent value="activity">
                <Card>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Timestamp</TableHead>
                        <TableHead>Activity Type</TableHead>
                        <TableHead>Description</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {loading ? (
                        <TableRow>
                          <TableCell colSpan={3} className="text-center py-8">Loading...</TableCell>
                        </TableRow>
                      ) : activityLogs.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={3} className="text-center py-8 text-gray-500">No activity logs found</TableCell>
                        </TableRow>
                      ) : (
                        activityLogs.map((log) => (
                          <TableRow key={log.id}>
                            <TableCell className="text-sm">{new Date(log.created_at).toLocaleString()}</TableCell>
                            <TableCell><Badge>{log.activity_type}</Badge></TableCell>
                            <TableCell>{log.activity_description}</TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </Card>
              </TabsContent>
            </Tabs>
          </div>
        </main>
      </div>

      <AddStaffDialog
        open={isAddStaffOpen}
        staffMember={editingStaff}
        onClose={() => { setEditingStaff(null); setIsAddStaffOpen(false); }}
        onSave={handleAddStaff}
      />

      <RoleTaskAssignmentDialog
        open={isRoleTaskDialogOpen}
        roleName={selectedRole?.role_name || ""}
        roleId={selectedRole?.id || ""}
        currentTasks={selectedRoleTasks}
        onClose={() => setIsRoleTaskDialogOpen(false)}
        onSave={handleSaveRoleTasks}
      />
    </SidebarProvider>
  );
}
