import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { staffManagementService, type StaffMemberView, type StaffRole } from "@/services/staffManagementService";

export type StaffSavePayload = {
  email: string;
  full_name?: string;
  password?: string;
  staff_role_id: string;
  employee_id?: string;
  hire_date?: string;
  notes?: string;
};

interface AddStaffDialogProps {
  open: boolean;
  staffMember?: StaffMemberView | null;
  onClose: () => void;
  onSave: (data: StaffSavePayload) => Promise<void>;
}

export function AddStaffDialog({
  open,
  staffMember,
  onClose,
  onSave,
}: AddStaffDialogProps) {
  const [loading, setLoading] = useState(false);
  const [roles, setRoles] = useState<StaffRole[]>([]);
  const [formData, setFormData] = useState({
    email: "",
    full_name: "",
    password: "",
    staff_role_id: "",
    employee_id: "",
    hire_date: new Date().toISOString().split("T")[0],
    notes: "",
  });

  useEffect(() => {
    if (!open) return;
    void staffManagementService.getRoles().then(setRoles).catch((error) => {
      console.error("Error loading roles:", error);
      toast.error("Failed to load roles");
    });
    if (staffMember) {
      setFormData({
        email: staffMember.email || "",
        full_name: staffMember.full_name || "",
        password: "",
        staff_role_id: staffMember.staff_role_id || "",
        employee_id: staffMember.employee_id || "",
        hire_date: staffMember.hire_date || new Date().toISOString().split("T")[0],
        notes: staffMember.notes || "",
      });
    } else {
      setFormData({
        email: "",
        full_name: "",
        password: "",
        staff_role_id: "",
        employee_id: "",
        hire_date: new Date().toISOString().split("T")[0],
        notes: "",
      });
    }
  }, [open, staffMember]);

  const selectedRole = roles.find((role) => role.id === formData.staff_role_id);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!formData.staff_role_id) {
      toast.error("Select a role");
      return;
    }
    if (!staffMember && !formData.email.trim()) {
      toast.error("Email is required");
      return;
    }

    try {
      setLoading(true);
      await onSave({
        email: formData.email.trim().toLowerCase(),
        full_name: formData.full_name.trim() || undefined,
        password: formData.password.trim() || undefined,
        staff_role_id: formData.staff_role_id,
        employee_id: formData.employee_id.trim() || undefined,
        hire_date: formData.hire_date,
        notes: formData.notes.trim() || undefined,
      });
    } catch (error) {
      console.error("Error saving staff member:", error);
      toast.error(error instanceof Error ? error.message : "Failed to save staff member");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{staffMember ? "Edit Staff Member" : "Add Staff Member"}</DialogTitle>
          <DialogDescription>
            {staffMember
              ? "Update this staff member's role. They will only see the admin features assigned to that role."
              : "Create or attach a staff account and assign a role. They will only see the features for that role after login."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="email">Work email *</Label>
              <Input
                id="email"
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="name@netppay.com"
                disabled={loading || !!staffMember}
                required={!staffMember}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="full_name">Full name</Label>
              <Input
                id="full_name"
                value={formData.full_name}
                onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                placeholder="Staff full name"
                disabled={loading || !!staffMember}
              />
            </div>
            {!staffMember ? (
              <div className="space-y-2">
                <Label htmlFor="password">Temporary password</Label>
                <Input
                  id="password"
                  type="password"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  placeholder="Optional if the account already exists"
                  disabled={loading}
                />
              </div>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="employee_id">Employee ID</Label>
              <Input
                id="employee_id"
                value={formData.employee_id}
                onChange={(e) => setFormData({ ...formData, employee_id: e.target.value })}
                placeholder="Auto-generated if empty"
                disabled={loading}
              />
            </div>
            <div className="space-y-2 col-span-2">
              <Label htmlFor="role">Role *</Label>
              <Select
                value={formData.staff_role_id}
                onValueChange={(value) => setFormData({ ...formData, staff_role_id: value })}
                disabled={loading}
              >
                <SelectTrigger id="role">
                  <SelectValue placeholder="Select a role" />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((role) => (
                    <SelectItem key={role.id} value={role.id}>
                      {role.role_name}
                      {role.department_label ? ` · ${role.department_label}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedRole?.description ? (
                <p className="text-xs text-muted-foreground">{selectedRole.description}</p>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="hire_date">Hire date</Label>
              <Input
                id="hire_date"
                type="date"
                value={formData.hire_date}
                onChange={(e) => setFormData({ ...formData, hire_date: e.target.value })}
                disabled={loading}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="notes">Notes</Label>
            <Textarea
              id="notes"
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              placeholder="Optional notes"
              disabled={loading}
              className="resize-none"
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Saving..." : staffMember ? "Update staff" : "Add staff"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
