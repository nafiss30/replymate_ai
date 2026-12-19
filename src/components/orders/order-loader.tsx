"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { Order } from "@/types";
import { EmptyState } from "@/components/empty-state";
import { OrderDetail } from "./order-detail";

// Loads through the API client so orders created at runtime (e.g. from the chat simulator) can be opened.
export function OrderLoader({ id }: { id: string }) {
  const [state, setState] = useState<{ order?: Order; error?: string; loading: boolean }>({ loading: true });

  useEffect(() => {
    let active = true;
    api.orders.get(id)
      .then(order => active && setState({ order, loading: false }))
      .catch((error: unknown) =>
        active && setState({
          loading: false,
          error: error instanceof ApiError && error.status === 404 ? `Order ${id} doesn't exist or was removed.` : "Couldn't load this order.",
        }),
      );
    return () => { active = false; };
  }, [id]);

  if (state.loading) {
    return (
      <div className="grid gap-5 xl:grid-cols-[1.4fr_.6fr]">
        <div className="h-[460px] animate-pulse rounded-2xl bg-[#FFEDD5]" />
        <div className="h-96 animate-pulse rounded-2xl bg-[#FFEDD5]" />
      </div>
    );
  }
  if (!state.order) {
    return (
      <div>
        <Link href="/orders" className="mb-5 inline-flex items-center gap-2 text-sm font-bold text-[#57534E] hover:text-[#C2410C]">
          <ArrowLeft size={17} />Back to orders
        </Link>
        <EmptyState title="Order not found" description={state.error} />
      </div>
    );
  }
  return <OrderDetail order={state.order} />;
}
