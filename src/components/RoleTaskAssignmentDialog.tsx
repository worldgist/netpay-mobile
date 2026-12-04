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
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ADMIN_TASKS, adminTaskSections } from "@/config/admin-tasks";
import { toast } from "sonner";

interface RoleTaskAssignmentDialogProps {
  open: boolean;
  roleName: string;
  roleId: string;
  currentTasks: string[];
  onClose: () => void;
  onSave: (taskKeys: string[]) => Promise<void>;
}

export function RoleTaskAssignmentDialog({
  open,
  roleName,
  roleId,
  currentTasks,
  onClose,
  onSave,
}: RoleTaskAssignmentDialogProps) {
  const [selectedTasks, setSelectedTasks] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setSelectedTasks(new Set(currentTasks));
  }, [currentTasks, open]);

  const handleToggleTask = (taskKey: string) => {
    const newSelected = new Set(selectedTasks);
    if (newSelected.has(taskKey)) {
      newSelected.delete(taskKey);
    } else {
      newSelected.add(taskKey);
    }
    setSelectedTasks(newSelected);
  };

  const handleSelectAll = () => {
    const allTaskKeys = ADMIN_TASKS.filter((t) => t.key !== "staff").map((t) => t.key);
    setSelectedTasks(new Set(allTaskKeys));
  };

  const handleDeselectAll = () => {
    setSelectedTasks(new Set());
  };

  const handleSave = async () => {
    try {
      setLoading(true);
      await onSave(Array.from(selectedTasks));
      toast.success("Role tasks updated successfully");
      onClose();
    } catch (error) {
      console.error("Error saving tasks:", error);
      toast.error("Failed to update role tasks");
    } finally {
      setLoading(false);
    }
  };

  const sections = adminTaskSections();

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[80vh]">
        <DialogHeader>
          <DialogTitle>Assign Tasks to {roleName}</DialogTitle>
          <DialogDescription>
            Select the admin features this role can access. Changes will be applied to all staff members with this role.
          </DialogDescription>
        </DialogHeader>

        <div className="flex gap-2 mb-4">
          <Button
            size="sm"
            variant="outline"
            onClick={handleSelectAll}
            disabled={loading}
          >
            Select All
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleDeselectAll}
            disabled={loading}
          >
            Deselect All
          </Button>
        </div>

        <ScrollArea className="h-[400px] border rounded-lg p-4">
          <div className="space-y-6">
            {sections.map((section) => (
              <div key={section.section}>
                <h3 className="font-semibold mb-3 text-sm">{section.section}</h3>
                <div className="space-y-2 ml-4">
                  {section.tasks
                    .filter((t) => t.key !== "staff") // Don't allow assigning staff management
                    .map((task) => (
                      <div key={task.key} className="flex items-center space-x-2">
                        <Checkbox
                          id={task.key}
                          checked={selectedTasks.has(task.key)}
                          onCheckedChange={() => handleToggleTask(task.key)}
                          disabled={loading}
                        />
                        <Label
                          htmlFor={task.key}
                          className="text-sm cursor-pointer font-normal"
                        >
                          {task.title}
                        </Label>
                      </div>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </ScrollArea>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={loading}>
            {loading ? "Saving..." : "Save Tasks"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
