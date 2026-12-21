import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { HttpError } from "@/lib/api/route-helpers";
import { requireAuthenticatedOwner } from "@/lib/auth/owner-context";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  let ctx;
  try {
    ctx = await requireAuthenticatedOwner();
  } catch (error) {
    if (error instanceof HttpError && error.status === 401) {
      redirect("/login");
    }
    throw error;
  }

  return (
    <DashboardShell
      owner={{ name: ctx.owner.name, initials: ctx.owner.initials, email: ctx.owner.email }}
      shop={{ name: ctx.shop.name, slug: ctx.shop.slug }}
    >
      {children}
    </DashboardShell>
  );
}
