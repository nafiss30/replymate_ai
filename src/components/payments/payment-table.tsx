"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Check, CheckCircle2, Search, XCircle } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";
import type { Payment } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { formatCurrency } from "@/lib/utils";

export function PaymentTable() {
  const [items, setItems] = useState<Payment[] | null>(null);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");

  useEffect(() => {
    api.payments
      .list()
      .then(setItems)
      .catch(reason => setNotice(reason instanceof ApiError ? reason.message : "Payments could not be loaded."));
  }, []);

  const change = async (id: string, status: "Verified" | "Rejected") => {
    setBusy(id);
    try {
      const saved = await api.payments.verifyManual(id, status);
      setItems(current => current?.map(item => (item.id === id ? saved : item)) ?? []);
      setNotice(`Order ${saved.orderNumber ?? saved.orderId} payment marked ${status === "Verified" ? "paid" : "rejected"}.`);
    } catch (reason) {
      setNotice(reason instanceof ApiError ? reason.message : "Payment could not be reviewed.");
    } finally {
      setBusy("");
      window.setTimeout(() => setNotice(""), 2600);
    }
  };

  const filtered = useMemo(
    () =>
      (items ?? []).filter(item =>
        `${item.orderNumber ?? item.orderId} ${item.customer} ${item.transactionId || ""}`.toLowerCase().includes(query.toLowerCase()),
      ),
    [items, query],
  );

  if (items === null && !notice) return <div className="h-72 animate-pulse rounded-2xl bg-[#FFEDD5]" />;

  return (
    <>
      {notice ? (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-[#FDBA74] bg-[#FFEDD5] px-4 py-3 text-sm font-semibold text-[#9A3412]">
          <Check size={16} />{notice}
        </div>
      ) : null}

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {(["Pending", "Verified", "COD", "Rejected"] as const).map(status => (
          <Card key={status} className="p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-[#78716C]">{status === "Pending" ? "Manual review" : status === "Verified" ? "Paid" : status}</p>
            <p className="mt-3 text-3xl font-black">{(items ?? []).filter(item => item.status === status).length}</p>
          </Card>
        ))}
      </div>

      <Card className="mb-5 p-3 sm:p-4">
        <div className="relative">
          <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]" />
          <Input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search order number, customer, or transaction ID…" className="pl-10" />
        </div>
      </Card>

      <Card className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-left">
          <thead className="bg-[#FFF7ED] text-[10px] uppercase tracking-wider text-[#78716C]">
            <tr>
              <th className="px-6 py-3">Order</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Method</th>
              <th className="px-4 py-3">Reference / TrxID</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-6 py-3 text-right">Verification</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#FFEDD5]">
            {filtered.map(payment => (
              <tr key={payment.id} className="text-sm">
                <td className="px-6 py-4">
                  <Link href={`/orders/${payment.orderId}`} className="font-black hover:text-[#C2410C]">
                    {payment.orderNumber ?? payment.orderId}
                  </Link>
                  <p className="text-[10px] text-[#A8A29E]">{payment.submittedAt}</p>
                </td>
                <td className="px-4 py-4 font-semibold">{payment.customer}</td>
                <td className="px-4 py-4">{payment.method}</td>
                <td className="px-4 py-4 font-mono text-xs">{payment.transactionId || "—"}</td>
                <td className="px-4 py-4 font-black">{formatCurrency(payment.amount)}</td>
                <td className="px-4 py-4">
                  <Badge tone={payment.status === "Rejected" ? "danger" : payment.status === "Verified" ? "orange" : payment.status === "COD" ? "dark" : "cream"}>
                    {payment.status === "Pending" ? "Manual review" : payment.status === "Verified" ? "Paid" : payment.status}
                  </Badge>
                </td>
                <td className="px-6 py-4 text-right">
                  {payment.status === "Pending" || payment.status === "COD" ? (
                    <span className="inline-flex gap-2">
                      <Button size="sm" disabled={busy === payment.id} onClick={() => void change(payment.id, "Verified")}>
                        <CheckCircle2 size={14} />{payment.status === "COD" ? "Mark paid" : "Verify"}
                      </Button>
                      {payment.status === "Pending" ? (
                        <Button size="sm" variant="danger" disabled={busy === payment.id} onClick={() => void change(payment.id, "Rejected")}>
                          <XCircle size={14} />Reject
                        </Button>
                      ) : null}
                    </span>
                  ) : (
                    <span className="text-xs text-[#78716C]">No action required</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
