"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  IndianRupee,
  TrendingUp,
  ShoppingBag,
  Users,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ArrowRight,
} from "lucide-react";
import {
  BarChart,
  Bar,
  AreaChart,
  Area,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge, getStatusVariant } from "@/components/ui/badge";
import { Select, Input } from "@/components/ui/input";
import { formatCurrency, formatDate } from "@/lib/utils";

const TEAL_PALETTE = ["#123E3C", "#14B8A6", "#0C2A28", "#2DD4BF", "#99F6E4"];

interface SalesDashboardData {
  kpis: {
    totalRevenue: number;
    monthlyRevenue: number;
    todaySales: number;
    totalSalesOrders: number;
    pendingOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    outstandingPayments: number;
    totalCustomers: number;
    newCustomers: number;
    averageOrderValue: number;
    monthlySalesGrowth: number;
  };
  charts: {
    monthlyRevenueTrends: { month: string; revenue: number; orders: number }[];
    dailySalesPerformance: { date: string; sales: number }[];
    revenueByCustomer: { customer: string; revenue: number }[];
    revenueByProduct: { product: string; revenue: number; qty: number }[];
    salesByCategory: { category: string; revenue: number }[];
    executivePerformance: { executive: string; revenue: number }[];
    paymentCollectionTrends: { date: string; collected: number }[];
    pendingVsCompleted: { status: string; count: number }[];
    topSellingProducts: { product: string; revenue: number; qty: number }[];
  };
  activity: {
    recentOrders: { id: string; orderNumber: string; totalAmount: number; status: string; orderDate: string; customer: { companyName: string } }[];
    recentCustomers: { id: string; companyName: string; customerCode: string; category: string }[];
    pendingQuotations: { id: string; quotationNumber: string; totalAmount: number; status: string; customer: { companyName: string } }[];
    recentInvoices: { id: string; invoiceNumber: string; totalAmount: number; paidAmount: number; paymentStatus: string; customer: { companyName: string } }[];
    paymentsReceived: { id: string; receiptNumber: string; amount: number; paymentMethod: string; invoice: { customer: { companyName: string } } }[];
    overdueInvoices: { id: string; invoiceNumber: string; totalAmount: number; paidAmount: number; dueDate: string; customer: { companyName: string } }[];
    awaitingDispatch: { id: string; orderNumber: string; status: string; customer: { companyName: string } }[];
  };
}

export function SalesDashboardClient() {
  const [range, setRange] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState<SalesDashboardData | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ range });
    if (range === "custom" && from && to) {
      params.set("from", from);
      params.set("to", to);
    }
    const res = await fetch(`/api/sales/dashboard?${params.toString()}`);
    if (res.ok) {
      setData(await res.json());
    }
  }, [range, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  if (!data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl border border-[#E2E8F0] bg-white" />
          ))}
        </div>
      </div>
    );
  }

  const k = data.kpis;

  const kpiCards = [
    { label: "Total Revenue", value: formatCurrency(k.totalRevenue, "INR"), sub: `Avg Order: ${formatCurrency(k.averageOrderValue, "INR")}`, icon: IndianRupee },
    { label: "Monthly Revenue", value: formatCurrency(k.monthlyRevenue, "INR"), sub: `Growth: ${k.monthlySalesGrowth >= 0 ? "+" : ""}${k.monthlySalesGrowth}% MoM`, icon: TrendingUp },
    { label: "Today's Sales", value: formatCurrency(k.todaySales, "INR"), sub: `${k.totalSalesOrders} total sales orders`, icon: ShoppingBag },
    { label: "Outstanding Payments", value: formatCurrency(k.outstandingPayments, "INR"), sub: `${k.totalCustomers} customers (${k.newCustomers} new)`, icon: AlertCircle },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] dark:text-white">
            Sales & Revenue Dashboard (INR)
          </h1>
          <p className="text-sm text-[#64748B]">
            Real-time B2B sales pipeline, GST invoicing, collections, and customer analytics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select className="w-40" value={range} onChange={(e) => setRange(e.target.value)}>
            <option value="all">All Time</option>
            <option value="today">Today</option>
            <option value="week">This Week</option>
            <option value="month">This Month</option>
            <option value="quarter">This Quarter</option>
            <option value="year">This Year</option>
            <option value="custom">Custom Range</option>
          </Select>
          {range === "custom" && (
            <>
              <Input type="date" className="w-36" value={from} onChange={(e) => setFrom(e.target.value)} />
              <Input type="date" className="w-36" value={to} onChange={(e) => setTo(e.target.value)} />
            </>
          )}
          <Link
            href="/sales/orders"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#123E3C] px-3 py-2 text-xs font-medium text-white hover:bg-[#0C2A28]"
          >
            Sales Orders <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((c) => {
          const Icon = c.icon;
          return (
            <Card key={c.label}>
              <CardContent className="flex items-start justify-between p-5">
                <div>
                  <p className="text-xs font-medium text-[#64748B]">{c.label}</p>
                  <p className="mt-1 text-2xl font-bold text-[#111827] dark:text-white">{c.value}</p>
                  <p className="mt-1 text-xs text-[#64748B]">{c.sub}</p>
                </div>
                <div className="rounded-lg bg-teal-50 p-2.5 text-[#123E3C]">
                  <Icon className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Secondary Order & Customer Metrics */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <Clock className="h-4 w-4 text-[#F59E0B]" />
            <div>
              <p className="text-xs text-[#64748B]">Pending Orders</p>
              <p className="text-lg font-semibold">{k.pendingOrders}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
            <div>
              <p className="text-xs text-[#64748B]">Completed Orders</p>
              <p className="text-lg font-semibold">{k.completedOrders}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <XCircle className="h-4 w-4 text-[#DC2626]" />
            <div>
              <p className="text-xs text-[#64748B]">Cancelled Orders</p>
              <p className="text-lg font-semibold">{k.cancelledOrders}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <Users className="h-4 w-4 text-[#123E3C]" />
            <div>
              <p className="text-xs text-[#64748B]">Total Customers</p>
              <p className="text-lg font-semibold">{k.totalCustomers}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Analytics Charts Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Monthly Revenue & Order Trends (₹)</CardTitle>
            <CardDescription>Revenue trajectory from PostgreSQL sales orders</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.charts.monthlyRevenueTrends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area type="monotone" dataKey="revenue" name="Revenue (₹)" stroke="#123E3C" fill="#123E3C" fillOpacity={0.18} />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Revenue by Customer (₹)</CardTitle>
            <CardDescription>Top B2B accounts by order value</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.revenueByCustomer}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="customer" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="revenue" name="Revenue (₹)" fill="#123E3C" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Sales Executive Performance & Payment Collections</CardTitle>
            <CardDescription>Executive bookings (₹) vs daily payment collections</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.executivePerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="executive" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="revenue" name="Bookings (₹)" fill="#0C2A28" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Order Fulfilment Mix & Top Products</CardTitle>
            <CardDescription>Pending vs Completed vs Cancelled sales orders</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-4 h-64 items-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data.charts.pendingVsCompleted} dataKey="count" nameKey="status" cx="50%" cy="50%" outerRadius={70} label>
                  {data.charts.pendingVsCompleted.map((_, idx) => (
                    <Cell key={idx} fill={TEAL_PALETTE[idx % TEAL_PALETTE.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase text-[#64748B]">Top Selling Products</p>
              {data.charts.topSellingProducts.map((p) => (
                <div key={p.product} className="flex items-center justify-between text-xs">
                  <span className="font-mono">{p.product}</span>
                  <span className="font-semibold text-[#123E3C]">{p.qty} units</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Daily Sales & Collection Line Chart */}
      <Card>
        <CardHeader>
          <CardTitle>Daily Sales & Collection Trends (₹)</CardTitle>
        </CardHeader>
        <CardContent className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data.charts.dailySalesPerformance}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Line type="monotone" dataKey="sales" name="Daily Sales (₹)" stroke="#123E3C" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Activity Panels */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Recent Sales Orders</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.activity.recentOrders.map((o) => (
              <div key={o.id} className="flex items-center justify-between rounded-lg border border-[#E2E8F0] p-2.5 text-xs">
                <div>
                  <p className="font-semibold">{o.orderNumber}</p>
                  <p className="text-[#64748B]">{o.customer.companyName}</p>
                </div>
                <div className="text-right">
                  <p className="font-semibold">{formatCurrency(o.totalAmount, "INR")}</p>
                  <Badge variant={getStatusVariant(o.status)}>{o.status}</Badge>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Pending Quotations & Dispatch Queue</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.activity.pendingQuotations.map((q) => (
              <div key={q.id} className="flex items-center justify-between rounded-lg border border-[#E2E8F0] p-2.5 text-xs">
                <div>
                  <p className="font-semibold">{q.quotationNumber}</p>
                  <p className="text-[#64748B]">{q.customer.companyName}</p>
                </div>
                <Badge variant={getStatusVariant(q.status)}>{q.status}</Badge>
              </div>
            ))}
            {data.activity.awaitingDispatch.map((o) => (
              <div key={o.id} className="flex items-center justify-between rounded-lg border border-teal-200 bg-teal-50/30 p-2.5 text-xs">
                <span>Awaiting Dispatch: <strong>{o.orderNumber}</strong></span>
                <Badge variant="teal">{o.status}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Payments Received & Overdue Invoices</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.activity.paymentsReceived.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-lg border border-[#E2E8F0] p-2.5 text-xs">
                <div>
                  <p className="font-semibold">{p.receiptNumber} ({p.paymentMethod})</p>
                  <p className="text-[#64748B]">{p.invoice.customer.companyName}</p>
                </div>
                <span className="font-semibold text-[#16A34A]">{formatCurrency(p.amount, "INR")}</span>
              </div>
            ))}
            {data.activity.overdueInvoices.map((inv) => (
              <div key={inv.id} className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50/40 p-2.5 text-xs">
                <span>Overdue: <strong>{inv.invoiceNumber}</strong> ({formatDate(inv.dueDate)})</span>
                <span className="font-semibold text-[#DC2626]">{formatCurrency(inv.totalAmount - inv.paidAmount, "INR")}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
