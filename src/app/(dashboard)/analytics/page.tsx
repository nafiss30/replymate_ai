import { redirect } from "next/navigation";
import { Bot, MessageSquareText, PackageCheck, Target } from "lucide-react";
import { HttpError } from "@/lib/api/route-helpers";
import { requireAuthenticatedOwner } from "@/lib/auth/owner-context";
import { analyticsOverview } from "@/lib/data/operations-repository";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatBdDateTime, formatCurrency } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  let ctx;
  try {
    ctx = await requireAuthenticatedOwner();
  } catch (error) {
    if (error instanceof HttpError && error.status === 401) redirect("/login");
    throw error;
  }

  const analytics = await analyticsOverview(ctx);
  const metrics = [
    { label: "Reply automation", value: `${analytics.totals.automationRate}%`, icon: Bot },
    { label: "Average confidence", value: `${analytics.totals.averageConfidence}%`, icon: Target },
    { label: "Messages", value: analytics.totals.messages, icon: MessageSquareText },
    { label: "Orders", value: analytics.totals.orders, icon: PackageCheck },
  ];
  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Live operational data"
        title="Analytics"
        description="Calculated from your authenticated shop's conversation and order records in Supabase."
        actions={<Badge tone="orange">Updated {formatBdDateTime(analytics.generatedAt)} (BST)</Badge>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(metric => (
          <Card key={metric.label} className="p-5">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#FFEDD5] text-[#EA580C]"><metric.icon size={19} /></div>
            <p className="mt-5 text-3xl font-black">{metric.value}</p>
            <p className="mt-1 text-xs font-semibold text-[#78716C]">{metric.label}</p>
          </Card>
        ))}
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Summary title="Order distribution" rows={analytics.orderSummary.map(item => [item.name, item.value])} />
        <Summary title="Customer intents" rows={analytics.intentSummary.map(item => [item.intent, item.count])} />
        <Summary title="Sentiment mix" rows={analytics.sentimentSummary.map(item => [item.sentiment, item.count])} />
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-5"><p className="text-xs text-[#78716C]">Pending approvals</p><p className="mt-2 text-2xl font-black">{analytics.totals.pendingApprovals}</p></Card>
        <Card className="p-5"><p className="text-xs text-[#78716C]">Complaints</p><p className="mt-2 text-2xl font-black">{analytics.totals.complaints}</p></Card>
        <Card className="p-5"><p className="text-xs text-[#78716C]">Delivered</p><p className="mt-2 text-2xl font-black">{analytics.totals.deliveredOrders}</p></Card>
        <Card className="p-5"><p className="text-xs text-[#78716C]">Recorded order value</p><p className="mt-2 text-2xl font-black">{formatCurrency(analytics.totals.revenue)}</p></Card>
      </div>
    </div>
  );
}

function Summary({ title, rows }: { title: string; rows: Array<[string, number]> }) {
  return (
    <Card className="p-5">
      <h2 className="font-black">{title}</h2>
      <div className="mt-4 space-y-2">
        {rows.length ? rows.toSorted((a, b) => b[1] - a[1]).slice(0, 8).map(([label, value]) => (
          <div key={label} className="flex justify-between rounded-xl bg-[#FFF7ED] px-3 py-2 text-sm"><span>{label}</span><b>{value}</b></div>
        )) : <p className="text-sm text-[#78716C]">No data yet.</p>}
      </div>
    </Card>
  );
}
