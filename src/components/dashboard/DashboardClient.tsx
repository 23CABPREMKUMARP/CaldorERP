"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Package,
  AlertTriangle,
  XCircle,
  ClipboardList,
  ShoppingCart,
  Truck,
  DollarSign,
  TrendingUp,
  ArrowRight,
  CheckCircle2,
  Clock,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, getStatusVariant } from "@/components/ui/badge";
import { formatCurrency, formatDate } from "@/lib/utils";

interface DashboardData {
  kpis: {
    totalInventoryItems: number;
    totalStockQty: number;
    totalInventoryValue: number;
    lowStockCount: number;
    outOfStockCount: number;
    pendingRdRequests: number;
    approvedRequests: number;
    pendingPOs: number;
    ordersInTransit: number;
    expectedDeliveries: number;
    totalProcurementValue: number;
  };
  charts: {
    stockByCategory: { category: string; quantity: number; value: number }[];
    monthlyProcurement: { month: string; value: number; orders: number }[];
    departmentConsumption: { department: string; requests: number }[];
  };
  criticalStockAlerts: {
    id: string;
    itemCode: string;
    mpn: string;
    name: string;
    availableQty: number;
    minStock: number;
    reorderLevel: number;
  }[];
  pendingApprovals: {
    id: string;
    number: string;
    type: string;
    requester: string;
    project: string;
    priority: string;
    url: string;
  }[];
  vendorPerformance: {
    id: string;
    companyName: string;
    rating: number;
    onTimeRate: number;
  }[];
  recentActivities: {
    id: string;
    action: string;
    entityType: string;
    entityId: string;
    actor: string;
    createdAt: string;
  }[];
}

export function DashboardClient() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/dashboard")
      .then((r) => r.json())
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl border border-[#E2E8F0] bg-white p-5" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-72 animate-pulse rounded-xl border border-[#E2E8F0] bg-white" />
          <div className="h-72 animate-pulse rounded-xl border border-[#E2E8F0] bg-white" />
        </div>
      </div>
    );
  }

  const k = data.kpis;

  const statCards = [
    {
      label: "Total Inventory Items",
      value: k.totalInventoryItems.toLocaleString(),
      sub: `${k.totalStockQty.toLocaleString()} total units (${formatCurrency(k.totalInventoryValue)})`,
      icon: Package,
      color: "text-[#123E3C] bg-teal-50",
    },
    {
      label: "Low & Out-of-Stock",
      value: `${k.lowStockCount + k.outOfStockCount}`,
      sub: `${k.outOfStockCount} out of stock · ${k.lowStockCount} low stock`,
      icon: k.outOfStockCount > 0 ? XCircle : AlertTriangle,
      color: k.outOfStockCount > 0 ? "text-[#DC2626] bg-red-50" : "text-[#F59E0B] bg-amber-50",
    },
    {
      label: "R&D Material Requests",
      value: `${k.pendingRdRequests} Pending`,
      sub: `${k.approvedRequests} approved & ready for store`,
      icon: ClipboardList,
      color: "text-blue-600 bg-blue-50",
    },
    {
      label: "Procurement & Transit",
      value: formatCurrency(k.totalProcurementValue),
      sub: `${k.pendingPOs} pending POs · ${k.ordersInTransit} in transit`,
      icon: ShoppingCart,
      color: "text-[#123E3C] bg-teal-50",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#111827] dark:text-white">
            Enterprise Operations Dashboard
          </h1>
          <p className="text-sm text-[#64748B]">
            Real-time overview of BOMs, Material Store inventory, R&D requests, and procurement.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/material-requests"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#111827] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            New R&D Request
          </Link>
          <Link
            href="/procurement/element14"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#123E3C] px-3 py-2 text-xs font-medium text-white hover:bg-[#0C2A28]"
          >
            Element14 Sourcing <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((s) => {
          const Icon = s.icon;
          return (
            <Card key={s.label}>
              <CardContent className="flex items-start justify-between p-5">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-[#64748B]">{s.label}</p>
                  <p className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
                    {s.value}
                  </p>
                  <p className="text-xs text-[#64748B]">{s.sub}</p>
                </div>
                <div className={`rounded-lg p-2.5 ${s.color}`}>
                  <Icon className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Secondary Metrics Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
            <div>
              <p className="text-xs text-[#64748B]">Approved Requests</p>
              <p className="text-base font-semibold">{k.approvedRequests}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <Truck className="h-4 w-4 text-[#123E3C]" />
            <div>
              <p className="text-xs text-[#64748B]">Expected Deliveries</p>
              <p className="text-base font-semibold">{k.expectedDeliveries}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <DollarSign className="h-4 w-4 text-[#123E3C]" />
            <div>
              <p className="text-xs text-[#64748B]">Inventory Valuation</p>
              <p className="text-base font-semibold">{formatCurrency(k.totalInventoryValue)}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <TrendingUp className="h-4 w-4 text-[#16A34A]" />
            <div>
              <p className="text-xs text-[#64748B]">Orders in Transit</p>
              <p className="text-base font-semibold">{k.ordersInTransit}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Inventory Valuation by Category</CardTitle>
            <CardDescription>Live stock value across electronic component categories</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.stockByCategory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="category" tick={{ fontSize: 11, fill: "#64748B" }} />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} />
                <Tooltip />
                <Bar dataKey="value" name="Value (INR)" fill="#123E3C" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Monthly Procurement Spend</CardTitle>
            <CardDescription>Purchase order commitments and order volume</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.charts.monthlyProcurement}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#64748B" }} />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="value"
                  name="Spend (INR)"
                  stroke="#123E3C"
                  fill="#123E3C"
                  fillOpacity={0.15}
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Operational Panels */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Critical Stock Alerts */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Critical Stock Alerts</CardTitle>
              <CardDescription>Items at or below reorder level</CardDescription>
            </div>
            <Link href="/inventory" className="text-xs font-medium text-[#123E3C] hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.criticalStockAlerts.length === 0 ? (
              <p className="text-sm text-[#64748B]">All inventory items are above reorder levels.</p>
            ) : (
              data.criticalStockAlerts.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-lg border border-[#E2E8F0] p-3 dark:border-slate-800"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#111827] dark:text-slate-100">
                      {item.mpn}
                    </p>
                    <p className="truncate text-xs text-[#64748B]">{item.name}</p>
                  </div>
                  <div className="text-right shrink-0 ml-2">
                    <Badge variant={item.availableQty <= 0 ? "error" : "warning"}>
                      {item.availableQty <= 0 ? "OUT OF STOCK" : `${item.availableQty} left`}
                    </Badge>
                    <p className="mt-1 text-[11px] text-[#64748B]">Min: {item.minStock}</p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Pending Approvals */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Pending Approvals</CardTitle>
              <CardDescription>R&D requests awaiting manager review</CardDescription>
            </div>
            <Link href="/material-requests" className="text-xs font-medium text-[#123E3C] hover:underline">
              Review
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.pendingApprovals.length === 0 ? (
              <p className="text-sm text-[#64748B]">No pending approvals in queue.</p>
            ) : (
              data.pendingApprovals.map((req) => (
                <Link
                  key={req.id}
                  href={req.url}
                  className="flex items-center justify-between rounded-lg border border-[#E2E8F0] p-3 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                >
                  <div>
                    <p className="text-sm font-medium text-[#111827] dark:text-slate-100">
                      {req.number}
                    </p>
                    <p className="text-xs text-[#64748B]">
                      {req.requester} · {req.project}
                    </p>
                  </div>
                  <Badge variant={getStatusVariant(req.priority)}>{req.priority}</Badge>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        {/* Vendor Performance & Recent Activity */}
        <Card>
          <CardHeader>
            <CardTitle>Vendor Performance & Activity</CardTitle>
            <CardDescription>Top suppliers & recent audit trail</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              {data.vendorPerformance.map((v) => (
                <div key={v.id} className="flex items-center justify-between text-sm">
                  <span className="truncate font-medium text-[#111827] dark:text-slate-200">
                    {v.companyName}
                  </span>
                  <span className="text-xs font-medium text-[#123E3C]">
                    {v.onTimeRate}% OTD · ★ {v.rating}
                  </span>
                </div>
              ))}
            </div>
            <div className="border-t border-[#E2E8F0] pt-3 dark:border-slate-800">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Recent Activity
              </p>
              <div className="space-y-2">
                {data.recentActivities.slice(0, 4).map((a) => (
                  <div key={a.id} className="flex items-center gap-2 text-xs text-[#64748B]">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-[#123E3C]" />
                    <span className="truncate">
                      <strong className="text-[#111827] dark:text-slate-200">{a.actor}</strong>{" "}
                      {a.action.toLowerCase()} ({a.entityType})
                    </span>
                    <span className="ml-auto shrink-0">{formatDate(a.createdAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
