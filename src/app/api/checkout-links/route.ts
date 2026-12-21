import { z } from "zod";
import { HttpError, readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { createCheckoutToken } from "@/lib/checkout";
import { listProducts, productsDataSource } from "@/lib/data/catalog-repository";
import { deliveryFeeForZone, orderZones, paymentMethods } from "@/lib/operations";

const linkRequestSchema = z.object({
  customer: z.string().trim().min(2, "Customer name must be at least 2 characters").max(160),
  phone: z.string().trim().min(7, "Phone number must be at least 7 characters").max(40),
  email: z.email().optional(),
  address: z.string().trim().min(5, "Delivery address must be at least 5 characters").max(1000),
  zone: z.enum(orderZones),
  paymentMethod: z.enum(paymentMethods),
  items: z
    .array(
      z.object({
        productId: z.string().trim().optional(),
        variantId: z.string().trim().min(1, "Each item must select a product variant"),
        quantity: z.number().int().min(1).max(100),
      }),
    )
    .min(1, "Select at least one item")
    .max(50),
});

export async function POST(request: Request) {
  return withOwner(request, async ctx => {
    const parsed = linkRequestSchema.parse(await readJson(request));
    const catalog = await listProducts({}, ctx);

    const variantLookup = new Map<
      string,
      {
        productId: string;
        productName: string;
        variantId: string;
        size: string;
        colour: string;
        price: number;
        stock: number;
        active: boolean;
      }
    >();

    for (const product of catalog) {
      const active = (product.catalogStatus ?? "active") === "active";
      for (const variant of product.variants) {
        variantLookup.set(variant.id, {
          productId: product.id,
          productName: product.name,
          variantId: variant.id,
          size: variant.size || "Standard",
          colour: variant.colour || "Default",
          price: variant.price ?? product.price,
          stock: variant.stock,
          active,
        });
      }
    }

    const requestedTotals = new Map<string, number>();
    for (const item of parsed.items) {
      requestedTotals.set(item.variantId, (requestedTotals.get(item.variantId) ?? 0) + item.quantity);
    }

    const authoritativeItems = [];
    for (const [variantId, quantity] of requestedTotals.entries()) {
      const resolved = variantLookup.get(variantId);
      if (!resolved) throw new HttpError(404, "One or more selected product variants were not found.");
      if (!resolved.active) throw new HttpError(409, `"${resolved.productName}" is inactive and cannot be ordered.`);
      if (resolved.stock < quantity) {
        throw new HttpError(409, `Insufficient stock for "${resolved.productName}" (${resolved.colour} / ${resolved.size}). Available: ${resolved.stock}.`);
      }
      authoritativeItems.push({
        productId: resolved.productId,
        variantId: resolved.variantId,
        product: resolved.productName,
        size: resolved.size,
        colour: resolved.colour,
        quantity,
        price: resolved.price,
      });
    }

    const deliveryCharge = deliveryFeeForZone(parsed.zone);
    const { token, session } = createCheckoutToken({
      // Server-derived shopId from authenticated owner context (never browser input).
      shopId: ctx.shop.id,
      customer: parsed.customer,
      phone: parsed.phone,
      email: parsed.email,
      address: parsed.address,
      zone: parsed.zone,
      paymentMethod: parsed.paymentMethod,
      items: authoritativeItems,
      deliveryCharge,
    });
    const url = new URL(`/checkout/${token}`, request.url).toString();
    return Response.json(
      { token, url, expiresAt: session.expiresAt },
      {
        status: 201,
        headers: {
          "Cache-Control": "no-store",
          "X-ReplyMate-Data-Source": productsDataSource(ctx),
        },
      },
    );
  });
}
