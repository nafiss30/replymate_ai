import { PaymentTable } from "@/components/payments/payment-table";
import { PageHeader } from "@/components/page-header";

export default function PaymentsPage() {
  return <div className="animate-fade-in"><PageHeader eyebrow="Payment review" title="Payments" description="Review manual payment submissions and gateway records from customer checkout." /><PaymentTable /></div>;
}
