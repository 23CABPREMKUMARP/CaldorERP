"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Bell, CheckCheck, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge, getStatusVariant } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";

interface NotificationItem {
  id: string;
  eventType: string;
  title: string;
  message: string;
  severity: string;
  entityUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

interface Prefs {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  lowStockAlerts: boolean;
  approvalAlerts: boolean;
  orderAlerts: boolean;
}

export function NotificationsClient() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [prefs, setPrefs] = useState<Prefs | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/notifications");
    if (res.ok) {
      const d = await res.json();
      setNotifications(d.notifications ?? []);
      setPrefs(d.preferences ?? null);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const markAllRead = async () => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "MARK_ALL_READ" }),
    });
    toast.success("All notifications marked as read");
    load();
  };

  const runStockMonitor = async () => {
    const res = await fetch("/api/cron/stock-monitor");
    const d = await res.json();
    toast.success(`Stock monitor scanned ${d.scannedItems} items (${d.alertsCreated} new alerts)`);
    load();
  };

  const togglePref = async (key: keyof Prefs) => {
    if (!prefs) return;
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "UPDATE_PREFS", prefs: { [key]: next[key] } }),
    });
    toast.success("Preferences updated");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] dark:text-white flex items-center gap-2">
            <Bell className="h-5 w-5 text-[#123E3C]" /> Notification Centre
          </h1>
          <p className="text-sm text-[#64748B]">
            Stock alerts, approval requests, order updates, and notification channel preferences.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={runStockMonitor}>
            <RefreshCw className="h-3.5 w-3.5" /> Run Stock Monitor
          </Button>
          <Button size="sm" onClick={markAllRead}>
            <CheckCheck className="h-3.5 w-3.5" /> Mark All Read
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Alert History ({notifications.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {notifications.length === 0 ? (
              <p className="text-sm text-[#64748B]">No notifications yet.</p>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`flex items-start justify-between rounded-lg border p-3.5 ${
                    n.isRead ? "border-[#E2E8F0] opacity-75" : "border-[#123E3C]/40 bg-teal-50/30 dark:bg-teal-950/20"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">{n.title}</span>
                      <Badge variant={getStatusVariant(n.severity)}>{n.severity}</Badge>
                    </div>
                    <p className="text-xs text-[#64748B]">{n.message}</p>
                    <p className="text-[11px] text-[#64748B]">{formatDate(n.createdAt)}</p>
                  </div>
                  {n.entityUrl && (
                    <Link href={n.entityUrl} className="text-xs font-medium text-[#123E3C] hover:underline shrink-0 ml-3">
                      Open →
                    </Link>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Channel Preferences</CardTitle>
            <CardDescription>Configure alert delivery channels</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {prefs &&
              ([
                ["inAppEnabled", "In-App Notifications"],
                ["emailEnabled", "Email Notifications"],
                ["whatsappEnabled", "WhatsApp Business Alerts"],
                ["lowStockAlerts", "Low & Critical Stock Alerts"],
                ["approvalAlerts", "Approval Workflow Alerts"],
                ["orderAlerts", "PO & Shipment Updates"],
              ] as [keyof Prefs, string][]).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between text-sm cursor-pointer">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={prefs[key]}
                    onChange={() => togglePref(key)}
                    className="h-4 w-4 accent-[#123E3C]"
                  />
                </label>
              ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
