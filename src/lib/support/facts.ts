import type { Order, Policy, PolicyType, Product } from "@/types";
import { detectSeasonalQuery, productMatchesSeason } from "./banglish";
import type { Fact, MessageAnalysis, SupportIntent } from "./types";

// Deterministic fact lookup. The reply generator may only state what is in the returned facts.

export interface ShopData {
  products: Product[] | null;
  policies: Policy[] | null;
  orders: Order[] | null;
}

export interface FactLookup {
  facts: Fact[];
  /** Issues that mean the reply can't be fully grounded; each one sends the message to the approval inbox. */
  gaps: string[];
  /** Information the customer still needs to give; the reply should ask for it instead of guessing. */
  missing: string[];
}

const productIntents: readonly SupportIntent[] = ["price", "availability", "size_colour", "product_advice"];
const policyTypesByIntent: Partial<Record<SupportIntent, PolicyType[]>> = {
  delivery: ["delivery"],
  return: ["return", "exchange"],
  payment: ["payment"],
};

const DELIVERY_FEE_ASK = /\b(charge|fee|cost|price|khoroch|koto|taka|tk|bdt)\b|চার্জ|খরচ|কত টাকা|কত/i;
const POLICY_HAS_FEE_AMOUNT = /(?:৳\s*\d+|\b\d+\s*(?:bdt|tk|taka)\b|charge\s*(?:is|:)?\s*\d+|fee\s*(?:is|:)?\s*\d+)/i;

const normalize = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const tokens = (value: string) => normalize(value).split(" ").filter(token => token.length > 1);
const sameValue = (a: string, b: string) => normalize(a) === normalize(b);

export function activeCatalogProducts(products: Product[]): Product[] {
  return products.filter(product => product.catalogStatus !== "archived" && product.catalogStatus !== "inactive");
}

/** Exact catalog name first, then the best token overlap on name and category. */
export function matchProducts(query: string, products: Product[]): Product[] {
  const active = activeCatalogProducts(products);
  const exact = active.filter(product => sameValue(product.name, query));
  if (exact.length) return exact;
  const queryTokens = new Set(tokens(query));
  if (!queryTokens.size) return [];
  const scored = active
    .map(product => ({ product, score: tokens(`${product.name} ${product.category}`).filter(token => queryTokens.has(token)).length }))
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score);
  if (!scored.length) return [];
  return scored.filter(entry => entry.score === scored[0].score).slice(0, 3).map(entry => entry.product);
}

function productFacts(product: Product, size: string | null, colour: string | null): Fact[] {
  const facts: Fact[] = [
    {
      id: `product:${product.id}`,
      source: "product",
      text: `Product "${product.name}" (${product.category}; Season: ${product.season}; Warmth: ${product.warmth}): base price ${product.price} BDT. Sizes: ${product.sizes.join(", ") || "not listed"}. Colours: ${product.colours.join(", ") || "not listed"}. Total stock: ${product.stock} units (${product.status}).${product.description ? ` Description: ${product.description}` : ""}${product.fabric ? ` Fabric: ${product.fabric}.` : ""}`,
    },
  ];
  for (const variant of product.variants) {
    const effectivePrice = variant.price ?? product.price;
    const priceNote = variant.price !== null && variant.price !== undefined ? `, price ${effectivePrice} BDT` : "";
    const label = [variant.colour, variant.size && `size ${variant.size}`].filter(Boolean).join(" / ") || variant.sku;
    facts.push({
      id: `variant:${product.id}:${variant.id}`,
      source: "product",
      text: `"${product.name}" ${label} (SKU ${variant.sku}): ${variant.stock > 0 ? `${variant.stock} in stock` : "out of stock"}${priceNote}.`,
    });
  }
  if (size || colour) {
    const label = [colour, size && `size ${size}`].filter(Boolean).join(" / ");
    const matches = (value: string | null, actual: string) => !value || sameValue(value, actual);
    let answer: string;
    let priceSummary = `Base price ${product.price} BDT.`;
    if (product.variants.length) {
      const variants = product.variants.filter(variant => matches(size, variant.size) && matches(colour, variant.colour));
      const units = variants.reduce((sum, variant) => sum + variant.stock, 0);
      const prices = Array.from(new Set(variants.map(variant => variant.price ?? product.price)));
      if (prices.length === 1) priceSummary = `Price ${prices[0]} BDT.`;
      else if (prices.length > 1) priceSummary = `Prices ${prices.map(p => `${p} BDT`).join(" / ")}.`;
      answer = !variants.length
        ? `"${product.name}" is not available in ${label}.`
        : units > 0
          ? `"${product.name}" ${label}: available, ${units} in stock.`
          : `"${product.name}" ${label}: currently out of stock.`;
    } else {
      const offered = (!size || product.sizes.some(item => sameValue(item, size))) && (!colour || product.colours.some(item => sameValue(item, colour)));
      answer = !offered
        ? `"${product.name}" is not offered in ${label}.`
        : product.stock > 0
          ? `"${product.name}" is offered in ${label}; ${product.stock} units in stock overall.`
          : `"${product.name}" is currently out of stock.`;
    }
    facts.push({ id: `request:${product.id}`, source: "lookup", text: `Requested ${label}: ${answer} ${priceSummary}` });
  }
  return facts;
}

function policyFact(policy: Policy): Fact {
  const deliveryParts: string[] = [];
  if (policy.type === "delivery") {
    if (policy.zone) deliveryParts.push(`Zone: ${policy.zone}.`);
    if (policy.deliveryCharge !== undefined) deliveryParts.push(`Delivery charge: ${policy.deliveryCharge} BDT.`);
    if (policy.deliveryTime) deliveryParts.push(`Delivery time: ${policy.deliveryTime}.`);
  }
  const delivery = deliveryParts.length ? ` ${deliveryParts.join(" ")}` : "";
  return {
    id: `policy:${policy.id}`,
    source: "policy",
    text: `${policy.title}.${delivery}${policy.description ? ` ${policy.description}` : ""}`,
  };
}

const ORDER_ID = /\bRM-?\s?(\d{3,6})\b/i;

export function findOrderId(texts: string[]): string | null {
  for (const text of [...texts].reverse()) {
    const match = ORDER_ID.exec(text);
    if (match) return `RM-${match[1]}`;
  }
  return null;
}

export function lookupFacts(
  analysis: MessageAnalysis,
  data: ShopData,
  texts: string[],
  semanticCandidates: Product[] = [],
): FactLookup {
  const facts: Fact[] = [];
  const gaps: string[] = [];
  const missing: string[] = [];
  const intents = Array.from(new Set([analysis.intent, ...analysis.alsoAsks]));
  const latestText = texts[texts.length - 1] ?? "";

  if (intents.some(intent => productIntents.includes(intent))) {
    if (!data.products) gaps.push("Product catalog could not be loaded");
    else {
      const activeById = new Map(activeCatalogProducts(data.products).map(p => [p.id, p]));
      // Always re-resolve semantic candidate IDs against exact current active DB rows.
      const verifiedSemantic = semanticCandidates
        .map(candidate => activeById.get(candidate.id))
        .filter((product): product is Product => Boolean(product))
        .slice(0, 3);

      if (!analysis.product) {
        const seasonalTopic = detectSeasonalQuery(latestText);
        const seasonalMatches = seasonalTopic
          ? activeCatalogProducts(data.products)
              .filter(p => productMatchesSeason(p, seasonalTopic))
              .sort((a, b) => b.stock - a.stock)
              .slice(0, 4)
          : [];
        const chosen = seasonalMatches.length ? seasonalMatches : verifiedSemantic;
        if (chosen.length) {
          for (const product of chosen) facts.push(...productFacts(product, analysis.size, analysis.colour));
        } else if (seasonalTopic) {
          const availableSummary = activeCatalogProducts(data.products)
            .slice(0, 5)
            .map(p => `${p.name} (${p.season}, ${p.warmth}, ${p.stock} in stock)`)
            .join("; ");
          facts.push({
            id: `season:${seasonalTopic}:none`,
            source: "lookup",
            text: `No active ${seasonalTopic} clothing items are currently listed in this shop.${availableSummary ? ` Active catalog items right now: ${availableSummary}.` : " The catalog currently has no active products."}`,
          });
        } else {
          missing.push("Which product the customer means (ask for the product name)");
        }
      } else {
        const directMatches = matchProducts(analysis.product, data.products);
        const seasonalTopic = detectSeasonalQuery(latestText);
        const seasonalMatches = !directMatches.length && seasonalTopic
          ? activeCatalogProducts(data.products)
              .filter(p => productMatchesSeason(p, seasonalTopic))
              .sort((a, b) => b.stock - a.stock)
              .slice(0, 4)
          : [];
        const matches = directMatches.length ? directMatches : (verifiedSemantic.length ? verifiedSemantic : seasonalMatches);
        if (!matches.length) gaps.push(`No catalog product matches "${analysis.product}"`);
        for (const product of matches) facts.push(...productFacts(product, analysis.size, analysis.colour));
      }
    }
  }

  const policyTypes = new Set(intents.flatMap(intent => policyTypesByIntent[intent] ?? []));
  if (policyTypes.size) {
    if (!data.policies) gaps.push("Shop policies could not be loaded");
    else {
      const matches = data.policies.filter(policy => policy.enabled && policyTypes.has(policy.type));
      if (!matches.length) gaps.push(`No active ${Array.from(policyTypes).join("/")} policy is configured`);
      const matchedFacts = matches.map(policyFact);
      facts.push(...matchedFacts);

      // If the customer asked specifically for a delivery charge/fee, require a numeric fee in active policies.
      if (intents.includes("delivery") && matches.length && DELIVERY_FEE_ASK.test(latestText)) {
        const hasFee = matches.some(policy =>
          policy.deliveryCharge !== undefined || POLICY_HAS_FEE_AMOUNT.test(policy.description),
        );
        if (!hasFee) {
          gaps.push("Delivery fee amount is not specified in active shop policies");
        }
      }
    }
  }

  if (intents.includes("order_status")) {
    const orderId = findOrderId(texts);
    if (!orderId) missing.push("The order ID (format RM-1234)");
    else if (!data.orders) gaps.push("Orders could not be loaded");
    else {
      const order = data.orders.find(item => item.id.toUpperCase() === orderId);
      if (!order) gaps.push(`No order found with ID ${orderId}`);
      else facts.push({ id: `order:${order.id}`, source: "order", text: `Order ${order.id}: status ${order.status}. Placed ${order.createdAt}. Delivery zone: ${order.zone}. Items: ${order.items.map(item => `${item.quantity} × ${item.product} (${item.colour}, ${item.size})`).join("; ")}. Total ${order.total} BDT, payment ${order.paymentMethod}.` });
    }
  }

  return { facts, gaps, missing };
}
