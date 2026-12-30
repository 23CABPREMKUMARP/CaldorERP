"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Layers,
  Package,
  ClipboardList,
  ShoppingCart,
  FileText,
  Truck,
  Building2,
  Cpu,
  ScanText,
  BarChart3,
  Bell,
  Settings,
  Search,
  Menu,
  X,
  Moon,
  Sun,
  ShieldCheck,
  Receipt,
  IndianRupee,
  Users,
  FileCheck2,
  ShoppingBag,
  LogOut,
} from "lucide-react";
import { RoleType } from "@prisma/client";
import { UserButton, SignOutButton } from "@clerk/nextjs";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { LanguageSelector } from "@/components/providers/LanguageProvider";
import { toast } from "sonner";

export interface ShellUser {
  id: string;
  fullName: string;
  email: string;
  role: RoleType;
  departmentName?: string;
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: RoleType[];
}

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, roles: ["SUPER_ADMIN", "ADMIN", "RD_MANAGER", "STORE_MANAGER", "STORE_EMPLOYEE", "INVENTORY_MANAGER", "PURCHASE_MANAGER", "PURCHASE_EMPLOYEE", "PRODUCTION_EMPLOYEE", "DELIVERY_EMPLOYEE", "ACCOUNTS_MANAGER", "FINANCE_EXECUTIVE", "FINANCE_EMPLOYEE", "ACCOUNTS_FINANCE", "MANAGEMENT_VIEWER", "VIEWER"] },
  { label: "Sales Dashboard", href: "/sales", icon: IndianRupee, roles: ["SUPER_ADMIN", "ADMIN", "SALES_MANAGER", "SALES_EXECUTIVE", "SALES_EMPLOYEE", "ACCOUNTS_MANAGER", "FINANCE_EXECUTIVE", "FINANCE_EMPLOYEE", "ACCOUNTS_FINANCE", "MANAGEMENT_VIEWER", "VIEWER"] },
  { label: "Customers (CRM)", href: "/sales/customers", icon: Users, roles: ["SUPER_ADMIN", "ADMIN", "SALES_MANAGER", "SALES_EXECUTIVE", "SALES_EMPLOYEE", "MANAGEMENT_VIEWER"] },
  { label: "Quotations", href: "/sales/quotations", icon: FileCheck2, roles: ["SUPER_ADMIN", "ADMIN", "SALES_MANAGER", "SALES_EXECUTIVE", "SALES_EMPLOYEE", "ACCOUNTS_MANAGER", "MANAGEMENT_VIEWER"] },
  { label: "Sales Orders", href: "/sales/orders", icon: ShoppingBag, roles: ["SUPER_ADMIN", "ADMIN", "SALES_MANAGER", "SALES_EXECUTIVE", "SALES_EMPLOYEE", "STORE_MANAGER", "DELIVERY_EMPLOYEE", "ACCOUNTS_MANAGER", "FINANCE_EXECUTIVE", "MANAGEMENT_VIEWER"] },
  { label: "Sales Deliveries", href: "/sales/deliveries", icon: Truck, roles: ["SUPER_ADMIN", "ADMIN", "SALES_MANAGER", "SALES_EXECUTIVE", "SALES_EMPLOYEE", "STORE_MANAGER", "DELIVERY_EMPLOYEE", "MANAGEMENT_VIEWER"] },
  { label: "Sales Invoices", href: "/sales/invoices", icon: Receipt, roles: ["SUPER_ADMIN", "ADMIN", "SALES_MANAGER", "SALES_EXECUTIVE", "ACCOUNTS_MANAGER", "FINANCE_EXECUTIVE", "FINANCE_EMPLOYEE", "ACCOUNTS_FINANCE", "MANAGEMENT_VIEWER"] },
  { label: "BOM Management", href: "/boms", icon: Layers, roles: ["SUPER_ADMIN", "ADMIN", "RD_MANAGER", "INVENTORY_MANAGER", "PRODUCTION_EMPLOYEE", "STORE_MANAGER", "PURCHASE_MANAGER", "MANAGEMENT_VIEWER", "VIEWER"] },
  { label: "Inventory", href: "/inventory", icon: Package, roles: ["SUPER_ADMIN", "ADMIN", "RD_MANAGER", "STORE_MANAGER", "STORE_EMPLOYEE", "INVENTORY_MANAGER", "PRODUCTION_EMPLOYEE", "PURCHASE_MANAGER", "SALES_MANAGER", "SALES_EXECUTIVE", "MANAGEMENT_VIEWER", "VIEWER"] },
  { label: "R&D Requests", href: "/material-requests", icon: ClipboardList, roles: ["SUPER_ADMIN", "ADMIN", "RD_EMPLOYEE", "STORE_EMPLOYEE"] },
  { label: "Requisitions", href: "/purchase-requisitions", icon: FileText, roles: ["SUPER_ADMIN", "STORE_MANAGER", "PURCHASE_MANAGER", "PURCHASE_EMPLOYEE", "RD_MANAGER"] },
  { label: "Purchase Orders", href: "/purchase-orders", icon: ShoppingCart, roles: ["SUPER_ADMIN", "PURCHASE_MANAGER", "PURCHASE_EMPLOYEE", "STORE_MANAGER", "ACCOUNTS_MANAGER", "FINANCE_EXECUTIVE", "FINANCE_EMPLOYEE", "ACCOUNTS_FINANCE", "MANAGEMENT_VIEWER", "VIEWER"] },
  { label: "Element14 API", href: "/procurement/element14", icon: Cpu, roles: ["SUPER_ADMIN", "PURCHASE_MANAGER", "PURCHASE_EMPLOYEE", "STORE_MANAGER", "RD_MANAGER"] },
  { label: "Deliveries & GRN", href: "/grn", icon: Truck, roles: ["SUPER_ADMIN", "STORE_MANAGER", "STORE_EMPLOYEE", "DELIVERY_EMPLOYEE", "PURCHASE_MANAGER", "PURCHASE_EMPLOYEE", "ACCOUNTS_MANAGER", "FINANCE_EXECUTIVE", "ACCOUNTS_FINANCE"] },
  { label: "Vendor Invoices", href: "/invoices", icon: Receipt, roles: ["SUPER_ADMIN", "ACCOUNTS_MANAGER", "FINANCE_EXECUTIVE", "FINANCE_EMPLOYEE", "ACCOUNTS_FINANCE", "PURCHASE_MANAGER"] },
  { label: "Vendors", href: "/vendors", icon: Building2, roles: ["SUPER_ADMIN", "PURCHASE_MANAGER", "PURCHASE_EMPLOYEE", "ACCOUNTS_MANAGER", "ACCOUNTS_FINANCE"] },
  { label: "Vendor Portal", href: "/vendor-portal", icon: Building2, roles: ["SUPER_ADMIN", "VENDOR"] },
  { label: "OCR Documents", href: "/ocr", icon: ScanText, roles: ["SUPER_ADMIN", "PURCHASE_MANAGER", "PURCHASE_EMPLOYEE", "STORE_MANAGER", "ACCOUNTS_MANAGER", "FINANCE_EXECUTIVE", "ACCOUNTS_FINANCE"] },
  { label: "Reports", href: "/reports", icon: BarChart3, roles: ["SUPER_ADMIN", "ADMIN", "RD_MANAGER", "STORE_MANAGER", "INVENTORY_MANAGER", "PURCHASE_MANAGER", "SALES_MANAGER", "SALES_EMPLOYEE", "DELIVERY_EMPLOYEE", "ACCOUNTS_MANAGER", "FINANCE_EXECUTIVE", "FINANCE_EMPLOYEE", "ACCOUNTS_FINANCE", "MANAGEMENT_VIEWER", "VIEWER"] },
  { label: "Notifications", href: "/notifications", icon: Bell },
  { label: "Employee Management", href: "/admin", icon: Settings, roles: ["SUPER_ADMIN"] },
];

const ALL_ROLES: { value: RoleType; label: string }[] = [
  { value: "SUPER_ADMIN", label: "Super Admin" },
  { value: "ADMIN", label: "Admin" },
  { value: "RD_EMPLOYEE", label: "R&D Employee" },
  { value: "RD_MANAGER", label: "R&D Manager" },
  { value: "STORE_MANAGER", label: "Store Manager" },
  { value: "PURCHASE_MANAGER", label: "Purchase Manager" },
  { value: "SALES_MANAGER", label: "Sales Manager" },
  { value: "SALES_EXECUTIVE", label: "Sales Executive" },
  { value: "ACCOUNTS_MANAGER", label: "Accounts Manager" },
  { value: "FINANCE_EXECUTIVE", label: "Finance Executive" },
  { value: "VENDOR", label: "Vendor Portal" },
  { value: "MANAGEMENT_VIEWER", label: "Management / Viewer" },
];

export function ErpShell({
  user,
  unreadCount,
  pendingRdCount = 0,
  devBypass,
  clerkEnabled = false,
  children,
}: {
  user: ShellUser;
  unreadCount: number;
  pendingRdCount?: number;
  devBypass: boolean;
  clerkEnabled?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<{ type: string; title: string; subtitle: string; url: string }[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem("erp-theme");
    if (saved === "dark") {
      document.documentElement.classList.add("dark");
      setDark(true);
    }
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("erp-theme", next ? "dark" : "light");
  };

  const handleRoleSwitch = async (role: RoleType) => {
    const res = await fetch("/api/auth/dev-role", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });
    if (res.ok) {
      toast.success(`Switched active role to ${role}`);
      if (role === "VENDOR") {
        router.push("/vendor-portal");
      } else if (pathname.startsWith("/vendor-portal")) {
        router.push("/dashboard");
      }
      router.refresh();
    }
  };

  useEffect(() => {
    if (!searchQuery.trim() || searchQuery.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(searchQuery)}`);
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.results ?? []);
          setSearchOpen(true);
        }
      } catch {
        // ignore
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const visibleNav = NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(user.role));

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120]">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-[#E2E8F0] bg-white transition-transform duration-200 dark:border-slate-800 dark:bg-slate-900 lg:static lg:translate-x-0",
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-[#E2E8F0] px-4 dark:border-slate-800">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#123E3C] text-white font-bold text-sm">CE</div>
            <div>
              <p className="text-sm font-semibold tracking-tight text-[#111827] dark:text-white">Caldor ERP</p>
              <p className="text-[11px] text-[#64748B]">BOM & Procurement</p>
            </div>
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="rounded-md p-1 text-[#64748B] hover:bg-slate-100 lg:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  "flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-teal-50 text-[#123E3C] dark:bg-teal-950/50 dark:text-teal-400"
                    : "text-[#64748B] hover:bg-slate-50 hover:text-[#111827] dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100"
                )}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {item.href === "/material-requests" && pendingRdCount > 0 && (
                  <span className="rounded-full bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    {pendingRdCount}
                  </span>
                )}
                {item.href === "/notifications" && unreadCount > 0 && (
                  <span className="rounded-full bg-[#123E3C] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    {unreadCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[#E2E8F0] p-3 dark:border-slate-800">
          <div className="rounded-lg bg-[#F8FAFC] p-2.5 dark:bg-slate-800/60">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-100 text-xs font-semibold text-[#123E3C]">
                {user.fullName
                  .split(" ")
                  .map((n) => n[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[#111827] dark:text-slate-100">
                  {user.fullName}
                </p>
                <p className="truncate text-[11px] text-[#64748B]">
                  {user.departmentName ? `${user.departmentName} · ` : ""}
                  {user.role.replace(/_/g, " ")}
                </p>
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-[#E2E8F0] bg-white/95 px-4 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 lg:px-6">
          <div className="flex items-center gap-3 flex-1 max-w-xl">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-md p-1.5 text-[#64748B] hover:bg-slate-100 lg:hidden"
              aria-label="Open sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => searchResults.length > 0 && setSearchOpen(true)}
                onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
                placeholder="Search BOMs, MPNs, items, POs, vendors, MRs..."
                className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] pl-9 pr-3 text-sm text-[#111827] placeholder:text-[#64748B] focus:border-[#123E3C] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              {searchOpen && searchResults.length > 0 && (
                <div className="absolute left-0 right-0 top-10 z-50 max-h-80 overflow-y-auto rounded-lg border border-[#E2E8F0] bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                  {searchResults.map((r, i) => (
                    <Link
                      key={`${r.url}-${i}`}
                      href={r.url}
                      className="flex items-center justify-between rounded-md px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <div>
                        <p className="font-medium text-[#111827] dark:text-slate-100">{r.title}</p>
                        <p className="text-xs text-[#64748B]">{r.subtitle}</p>
                      </div>
                      <Badge variant="outline">{r.type}</Badge>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {devBypass && (
              <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-xs dark:border-amber-800 dark:bg-amber-950/40">
                <ShieldCheck className="h-3.5 w-3.5 text-amber-600" />
                <select
                  aria-label="Switch Demo Role"
                  value={user.role}
                  onChange={(e) => handleRoleSwitch(e.target.value as RoleType)}
                  className="bg-transparent text-xs font-medium text-amber-900 focus:outline-none dark:text-amber-200"
                >
                  {ALL_ROLES.map((r) => (
                    <option key={r.value} value={r.value} className="text-slate-900">
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <Link
              href="/notifications"
              className="relative rounded-lg border border-[#E2E8F0] p-2 text-[#64748B] hover:bg-slate-50 hover:text-[#111827] dark:border-slate-700 dark:hover:bg-slate-800"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#DC2626] text-[10px] font-bold text-white">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </Link>

            <LanguageSelector className="hidden sm:inline-flex" />

            <button
              onClick={toggleTheme}
              className="rounded-lg border border-[#E2E8F0] p-2 text-[#64748B] hover:bg-slate-50 hover:text-[#111827] dark:border-slate-700 dark:hover:bg-slate-800"
              aria-label="Toggle dark mode"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {clerkEnabled ? (
              <div className="flex items-center gap-2">
                <UserButton />
                <SignOutButton redirectUrl="/sign-in">
                  <button
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs font-medium text-[#64748B] hover:bg-slate-50 hover:text-[#DC2626] dark:border-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                    title="Sign Out"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Sign Out</span>
                  </button>
                </SignOutButton>
              </div>
            ) : (
              <button
                onClick={async () => {
                  await fetch("/api/auth/dev-login", { method: "DELETE" });
                  router.push("/sign-in");
                  router.refresh();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs font-medium text-[#64748B] hover:bg-slate-50 hover:text-[#DC2626] dark:border-slate-700 dark:hover:bg-slate-800"
                title="Sign Out"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
