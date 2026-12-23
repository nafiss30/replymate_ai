import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ArrowRight, Bot, MessageSquareText, Package, ShoppingCart, Sparkles, TriangleAlert } from "lucide-react";
import { HttpError } from "@/lib/api/route-helpers";
import { requireAuthenticatedOwner, type AuthenticatedOwnerContext } from "@/lib/auth/owner-context";
import { computeAnalyticsOverview, listConversations, listOrders } from "@/lib/data/operations-repository";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/page-header";
import { formatCurrency } from "@/lib/utils";

export const dynamic = "force-dynamic";

const steps = [
  { icon: MessageSquareText, title: "Review messages", description: "See every customer conversation.", href: "/inbox" },
  { icon: Bot, title: "Approve AI drafts", description: "Send approved replies.", href: "/inbox" },
  { icon: ShoppingCart, title: "Build the cart", description: "Create a signed checkout link.", href: "/cart" },
  { icon: Package, title: "Manage orders", description: "Track fulfilment and payments.", href: "/orders" },
];

function DashboardLiveSkeleton() {
  return (
    <div className="animate-pulse space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map(item => (
          <Card key={item} className="h-28 p-5">
            <div className="h-3 w-24 rounded bg-[#FFEDD5]" />
            <div className="mt-5 h-8 w-16 rounded-lg bg-[#FED7AA]" />
          </Card>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-[1fr_1.2fr]">
        <Card className="h-64 p-5"><div className="h-4 w-40 rounded bg-[#FFEDD5]" /></Card>
        <Card className="h-64 p-5"><div className="h-4 w-40 rounded bg-[#FFEDD5]" /></Card>
      </div>
    </div>
  );
}

async function DashboardLiveMetrics({ ctx }: { ctx: AuthenticatedOwnerContext }) {
  const [conversations, orders] = await Promise.all([
    listConversations(ctx),
    listOrders(ctx),
  ]);
  const analytics = computeAnalyticsOverview(conversations, orders);
  const stats = [
    ["Conversations", analytics.totals.conversations, MessageSquareText],
    ["Pending approvals", analytics.totals.pendingApprovals, TriangleAlert],
    ["Automation", `${analytics.totals.automationRate}%`, Bot],
    ["Orders", analytics.totals.orders, Package],
  ] as const;

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(([label, value, Icon]) => (
          <Card key={label} className="p-5">
            <div className="flex justify-between">
              <p className="text-xs font-bold uppercase text-[#78716C]">{label}</p>
              <Icon size={18} className="text-[#EA580C]" />
            </div>
            <p className="mt-4 text-3xl font-black">{value}</p>
          </Card>
        ))}
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_1.2fr]">
        <Card className="overflow-hidden">
          <div className="border-b border-[#FFEDD5] px-5 py-4"><h2 className="font-black">Priority conversations</h2></div>
          <div className="divide-y divide-[#FFEDD5]">
            {conversations.filter(item => item.status !== "Resolved").slice(0, 5).map(item => (
              <Link href={`/inbox/${item.id}`} key={item.id} className="flex items-center gap-3 px-5 py-4">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#171717] text-xs font-black text-white">{item.customer.initials}</div>
                <div className="min-w-0 flex-1">
                  <b className="block truncate text-sm">{item.customer.name}</b>
                  <p className="truncate text-xs text-[#78716C]">{item.preview}</p>
                </div>
                <Badge tone={item.status === "Complaint" ? "danger" : "cream"}>{item.status}</Badge>
              </Link>
            ))}
          </div>
        </Card>
        <Card className="overflow-hidden">
          <div className="border-b border-[#FFEDD5] px-5 py-4"><h2 className="font-black">Recent orders</h2></div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-[#FFF7ED] text-[10px] uppercase text-[#78716C]">
                <tr><th className="px-5 py-3">Order</th><th>Customer</th><th>Total</th><th>Status</th></tr>
              </thead>
              <tbody>
                {orders.slice(0, 6).map(order => (
                  <tr key={order.id} className="border-t border-[#FFEDD5]">
                    <td className="px-5 py-4"><Link href={`/orders/${order.id}`} className="font-black">{order.orderNumber ?? order.id}</Link></td>
                    <td>{order.customer}</td>
                    <td className="font-bold">{formatCurrency(order.total)}</td>
                    <td><Badge tone={order.status === "Pending" ? "orange" : "cream"}>{order.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      <Card className="mt-5 flex items-center gap-3 border-[#171717] bg-[#171717] p-5 text-white">
        <Sparkles className="text-[#FDBA74]" />
        <div>
          <p className="font-black">AI quality snapshot</p>
          <p className="text-sm text-[#D6D3D1]">Average confidence {analytics.totals.averageConfidence}% · {analytics.totals.complaints} complaints need attention</p>
        </div>
      </Card>
    </>
  );
}

export default async function DashboardPage() {
  let ctx;
  try {
    ctx = await requireAuthenticatedOwner();
  } catch (error) {
    if (error instanceof HttpError && error.status === 401) redirect("/login");
    throw error;
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow={`${ctx.shop.name} · RLS protected`}
        title={`Welcome, ${ctx.owner.name}`}
        description="Every value below is loaded strictly from your authenticated shop in Supabase."
        actions={<Link href="/inbox" className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#F97316] px-4 text-sm font-semibold text-white">Review inbox <ArrowRight size={16} /></Link>}
      />
      <section className="mb-6">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {steps.map((step, index) => (
            <Link key={step.title} href={step.href} className="flex items-start gap-3 rounded-2xl border border-[#FED7AA] bg-white p-4">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#FFEDD5] text-[#EA580C]"><step.icon size={17} /></span>
              <span>
                <span className="text-[10px] font-black uppercase text-[#C2410C]">Step {index + 1}</span>
                <b className="block text-sm">{step.title}</b>
                <span className="text-xs text-[#78716C]">{step.description}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>
      <Suspense fallback={<DashboardLiveSkeleton />}>
        <DashboardLiveMetrics ctx={ctx} />
      </Suspense>
    </div>
  );
}
