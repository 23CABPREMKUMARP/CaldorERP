"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Users,
  UserCheck,
  UserX,
  Clock,
  Shield,
  UserPlus,
  ExternalLink,
  Eye,
  Edit3,
  Power,
  X,
  History,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { RoleType } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge, getStatusVariant } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";

interface AdminUser {
  id: string;
  fullName: string;
  phone: string | null;
  employeeId: string | null;
  designation: string | null;
  approvalStatus: string;
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  role: { name: RoleType; displayName: string };
  department: { id: string; name: string } | null;
}

interface Department {
  id: string;
  name: string;
  _count?: { users: number };
}

interface RoleDef {
  id: string;
  name: RoleType;
  displayName: string;
  description: string | null;
}

interface AuditItem {
  id: string;
  action: string;
  prevValue: { targetUser?: string; previousRole?: string } | null;
  newValue: { targetUser?: string; newRole?: string; role?: string } | null;
  createdAt: string;
  user: { fullName: string; email: string } | null;
}

export function AdminClient() {
  const [stats, setStats] = useState({
    totalEmployees: 0,
    activeEmployees: 0,
    inactiveEmployees: 0,
    pendingAssignments: 0,
  });
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [roles, setRoles] = useState<RoleDef[]>([]);
  const [rolePermissions, setRolePermissions] = useState<Record<string, string[]>>({});
  const [auditLogs, setAuditLogs] = useState<AuditItem[]>([]);
  const [deptFilter, setDeptFilter] = useState("ALL");

  // Modals
  const [assignTarget, setAssignTarget] = useState<AdminUser | null>(null);
  const [assignRole, setAssignRole] = useState<RoleType>("RD_EMPLOYEE");
  const [assignDept, setAssignDept] = useState("");
  const [viewTarget, setViewTarget] = useState<AdminUser | null>(null);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    fullName: "",
    email: "",
    roleName: "RD_EMPLOYEE" as RoleType,
    departmentId: "",
    designation: "",
  });

  const load = useCallback(async () => {
    const res = await fetch("/api/admin");
    if (res.ok) {
      const d = await res.json();
      setStats(d.stats ?? { totalEmployees: 0, activeEmployees: 0, inactiveEmployees: 0, pendingAssignments: 0 });
      setUsers(d.users ?? []);
      setDepartments(d.departments ?? []);
      setRoles(d.roles ?? []);
      setRolePermissions(d.rolePermissions ?? {});
      setAuditLogs(d.auditLogs ?? []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openAssignModal = (u: AdminUser) => {
    setAssignTarget(u);
    setAssignRole(u.role.name === "EMPLOYEE" ? "RD_EMPLOYEE" : u.role.name);
    setAssignDept(u.department?.id || "");
  };

  const confirmRoleAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTarget) return;
    const res = await fetch("/api/admin", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: assignTarget.id,
        roleName: assignRole,
        departmentId: assignDept || null,
        approvalStatus: assignRole === "EMPLOYEE" ? "PENDING" : "APPROVED",
        isActive: true,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Role assignment failed");
      return;
    }
    toast.success(`Assigned ${assignRole} to ${assignTarget.fullName} (Audit logged)`);
    setAssignTarget(null);
    load();
  };

  const toggleActive = async (u: AdminUser) => {
    const actionLabel = u.isActive ? "disable" : "activate";
    if (!window.confirm(`Are you sure you want to ${actionLabel} ${u.fullName}?`)) {
      return;
    }
    const res = await fetch("/api/admin", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: u.id, isActive: !u.isActive }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Update failed");
      return;
    }
    toast.success(`${u.fullName} is now ${!u.isActive ? "Active" : "Suspended"}`);
    load();
  };

  const rejectPending = async (u: AdminUser) => {
    if (!window.confirm(`Reject registration for ${u.fullName}?`)) return;
    const res = await fetch("/api/admin", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: u.id, approvalStatus: "REJECTED", isActive: false }),
    });
    if (!res.ok) {
      toast.error("Failed to reject");
      return;
    }
    toast.success(`${u.fullName} rejected`);
    load();
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(inviteForm),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Invite failed");
      return;
    }
    toast.success(`Employee ${inviteForm.fullName} added`);
    setInviteOpen(false);
    load();
  };

  const filteredUsers = users.filter((u) =>
    deptFilter === "ALL" ? true : u.department?.id === deptFilter
  );

  const getEmployeeStatus = (u: AdminUser) => {
    if (u.approvalStatus === "REJECTED") return "REJECTED";
    if (u.approvalStatus === "PENDING" || u.role.name === "EMPLOYEE") return "PENDING";
    if (!u.isActive) return "SUSPENDED";
    return "ACTIVE";
  };

  const pendingEmployees = users.filter((u) => getEmployeeStatus(u) === "PENDING");

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] dark:text-white flex items-center gap-2">
            <Shield className="h-5 w-5 text-[#123E3C]" /> Super Admin — Employee & RBAC Management
          </h1>
          <p className="text-sm text-[#64748B]">
            Assign departments and roles to newly registered Clerk employees, preview permissions, and track role audit logs.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={() => setInviteOpen(true)}>
            <UserPlus className="h-4 w-4" /> Add / Invite Employee
          </Button>
          <Link
            href="/api/docs"
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#111827] hover:bg-slate-50"
          >
            OpenAPI <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-[#64748B]">Total Registered</p>
              <p className="text-2xl font-bold">{stats.totalEmployees}</p>
            </div>
            <Users className="h-5 w-5 text-[#123E3C]" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-[#64748B]">Active Employees</p>
              <p className="text-2xl font-bold text-[#16A34A]">{stats.activeEmployees}</p>
            </div>
            <UserCheck className="h-5 w-5 text-[#16A34A]" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-[#64748B]">Pending Role Assignment</p>
              <p className="text-2xl font-bold text-[#F59E0B]">{stats.pendingAssignments}</p>
            </div>
            <Clock className="h-5 w-5 text-[#F59E0B]" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-[#64748B]">Suspended / Inactive</p>
              <p className="text-2xl font-bold text-[#DC2626]">{stats.inactiveEmployees}</p>
            </div>
            <UserX className="h-5 w-5 text-[#DC2626]" />
          </CardContent>
        </Card>
      </div>

      {/* Employees by Department Strip */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setDeptFilter("ALL")}
          className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
            deptFilter === "ALL" ? "border-[#123E3C] bg-[#123E3C] text-white" : "border-[#E2E8F0] bg-white text-[#64748B]"
          }`}
        >
          All Departments ({users.length})
        </button>
        {departments.map((d) => (
          <button
            key={d.id}
            onClick={() => setDeptFilter(d.id)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
              deptFilter === d.id ? "border-[#123E3C] bg-[#123E3C] text-white" : "border-[#E2E8F0] bg-white text-[#64748B]"
            }`}
          >
            {d.name} ({d._count?.users ?? 0})
          </button>
        ))}
      </div>

      {/* Pending Employee Approvals */}
      {pendingEmployees.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/40 dark:border-amber-900 dark:bg-amber-950/20">
          <CardHeader>
            <CardTitle className="text-amber-900 dark:text-amber-200">
              Pending Employee Accounts ({pendingEmployees.length})
            </CardTitle>
            <CardDescription>
              Review employee details and click Accept to assign their department and role.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {pendingEmployees.map((u) => (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-white p-3 dark:border-amber-900 dark:bg-slate-900"
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-[#111827] dark:text-white">
                    {u.fullName} <span className="font-mono text-xs text-[#64748B]">({u.employeeId || "—"})</span>
                  </p>
                  <p className="text-xs text-[#64748B]">
                    Designation: {u.designation || "—"} · Phone: {u.phone || "—"} · Registered: {formatDate(u.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" onClick={() => openAssignModal(u)}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Accept & Assign Role
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => rejectPending(u)}>
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Employee Management Table */}
      <Card>
        <CardHeader>
          <CardTitle>Employee Directory ({filteredUsers.length})</CardTitle>
          <CardDescription>Server-enforced RBAC roles and account status</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Employee ID</TableHead>
                <TableHead>Employee Name</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Designation</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created Date</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredUsers.map((u) => {
                const status = getEmployeeStatus(u);
                return (
                  <TableRow key={u.id}>
                    <TableCell className="font-mono text-xs">{u.employeeId || "—"}</TableCell>
                    <TableCell className="font-medium">{u.fullName}</TableCell>
                    <TableCell className="text-xs text-[#64748B]">{u.phone || "—"}</TableCell>
                    <TableCell className="text-xs text-[#64748B]">{u.designation || "—"}</TableCell>
                    <TableCell className="text-xs">{u.department?.name || "Unassigned"}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{u.role.displayName}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={status === "ACTIVE" ? "success" : status === "PENDING" ? "warning" : "error"}>
                        {status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-[#64748B]">{formatDate(u.createdAt)}</TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setViewTarget(u)} title="View Details">
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant={status === "PENDING" ? "default" : "outline"} onClick={() => openAssignModal(u)}>
                          {status === "PENDING" ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Edit3 className="h-3.5 w-3.5" />}
                          {status === "PENDING" ? "Accept" : "Assign Role"}
                        </Button>
                        <Button
                          size="sm"
                          variant={u.isActive ? "danger" : "secondary"}
                          onClick={() => toggleActive(u)}
                          title={u.isActive ? "Disable Access" : "Activate"}
                        >
                          <Power className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Role Change History / Audit Trail */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#123E3C]" /> Role Assignment & Access Audit Logs
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Performed By</TableHead>
                <TableHead>Target Employee</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Previous Role</TableHead>
                <TableHead>New Role</TableHead>
                <TableHead>Timestamp</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {auditLogs.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="text-xs font-medium">{a.user?.fullName || "System"}</TableCell>
                  <TableCell className="text-xs">{a.newValue?.targetUser || a.prevValue?.targetUser || "—"}</TableCell>
                  <TableCell><Badge variant="outline">{a.action}</Badge></TableCell>
                  <TableCell className="text-xs text-[#64748B]">{a.prevValue?.previousRole || "—"}</TableCell>
                  <TableCell className="text-xs font-semibold text-[#123E3C]">
                    {a.newValue?.newRole || a.newValue?.role || "—"}
                  </TableCell>
                  <TableCell className="text-xs text-[#64748B]">{formatDate(a.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Role Assignment Modal with Permission Preview */}
      {assignTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Assign Department & Role — {assignTarget.fullName}</h3>
              <button onClick={() => setAssignTarget(null)}><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={confirmRoleAssignment} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">Department</label>
                <Select value={assignDept} onChange={(e) => setAssignDept(e.target.value)}>
                  <option value="">Select Department...</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">Role</label>
                <Select value={assignRole} onChange={(e) => setAssignRole(e.target.value as RoleType)}>
                  {roles.map((r) => (
                    <option key={r.id} value={r.name}>{r.displayName}</option>
                  ))}
                </Select>
              </div>

              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <p className="mb-2 text-xs font-semibold uppercase text-[#64748B]">
                  Permission Preview ({assignRole})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(rolePermissions[assignRole] ?? []).map((perm) => (
                    <Badge key={perm} variant="teal">{perm}</Badge>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setAssignTarget(null)}>Cancel</Button>
                <Button type="submit">Confirm & Save Role</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Employee Modal */}
      {viewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Employee Profile</h3>
              <button onClick={() => setViewTarget(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-2 text-sm">
              <p><strong>Employee ID:</strong> {viewTarget.employeeId || "—"}</p>
              <p><strong>Name:</strong> {viewTarget.fullName}</p>
              <p><strong>Phone:</strong> {viewTarget.phone || "—"}</p>
              <p><strong>Designation:</strong> {viewTarget.designation || "—"}</p>
              <p><strong>Department:</strong> {viewTarget.department?.name || "Unassigned"}</p>
              <p><strong>Role:</strong> {viewTarget.role.displayName}</p>
              <p><strong>Status:</strong> {getEmployeeStatus(viewTarget)}</p>
              <p><strong>Registered:</strong> {formatDate(viewTarget.createdAt)}</p>
              <p><strong>Last Login:</strong> {formatDate(viewTarget.lastLoginAt)}</p>
            </div>
          </div>
        </div>
      )}

      {/* Invite Employee Modal */}
      {inviteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Add / Invite Employee</h3>
              <button onClick={() => setInviteOpen(false)}><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleInvite} className="space-y-3">
              <Input placeholder="Full Name" value={inviteForm.fullName} onChange={(e) => setInviteForm({ ...inviteForm, fullName: e.target.value })} required />
              <Input type="email" placeholder="Company Email" value={inviteForm.email} onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })} required />
              <Input placeholder="Designation" value={inviteForm.designation} onChange={(e) => setInviteForm({ ...inviteForm, designation: e.target.value })} />
              <Select value={inviteForm.departmentId} onChange={(e) => setInviteForm({ ...inviteForm, departmentId: e.target.value })}>
                <option value="">Select Department...</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </Select>
              <Select value={inviteForm.roleName} onChange={(e) => setInviteForm({ ...inviteForm, roleName: e.target.value as RoleType })}>
                {roles.map((r) => (
                  <option key={r.id} value={r.name}>{r.displayName}</option>
                ))}
              </Select>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>Cancel</Button>
                <Button type="submit">Create Employee</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
