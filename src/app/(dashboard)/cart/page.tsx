import { Link2 } from "lucide-react";
import { CartWorkspace } from "@/components/cart/cart-workspace";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";

export default function CartPage() {
  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Customer checkout builder"
        title="Cart"
        description="Build an order and let AI create a payment link for the customer."
        actions={<Badge tone="cream"><Link2 size={14} className="mr-1" />Link-based checkout</Badge>}
      />
      <CartWorkspace />
    </div>
  );
}
