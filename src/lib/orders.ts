import { z } from "zod";
import type { MessageAnalysis } from "@/lib/support/types";
import type { Order, OrderItem, OrderStatus, Product } from "@/types";

export const orderStatuses = [
  "Pending",
  "Confirmed",
  "Packed",
  "Shipped",
  "Delivered",
  "Cancelled",
  "Return Requested",
] as const;

export const orderZones = ["Inside Dhaka", "Outside Dhaka", "Same-day Dhaka"] as const;
export type OrderZone = (typeof orderZones)[number];

export const paymentMethods = [
  "Cash on Delivery",
  "bKash",
  "Nagad",
  "SSLCommerz Sandbox",
] as const;
export type OrderPaymentMethod = (typeof paymentMethods)[number];

export const DELIVERY_CHARGES: Record<OrderZone, number> = {
  "Inside Dhaka": 80,
  "Outside Dhaka": 130,
  "Same-day Dhaka": 150,
};

export const orderItemSchema = z.object({
  product: z.string().trim().min(1, "Product name is required"),
  size: z.string().trim().min(1, "Size is required"),
  colour: z.string().trim().min(1, "Colour is required"),
  quantity: z.number().int().min(1, "Quantity must be at least 1").max(99),
  price: z.number().min(0, "Price cannot be negative"),
});

export const orderInputSchema = z.object({
  id: z.string().trim().regex(/^RM-\d{3,6}$/i, "Order ID must match RM-1234").optional(),
  customer: z.string().trim().min(2, "Customer name is required").max(120),
  phone: z.string().trim().min(6, "Valid phone number is required").max(30),
  address: z.string().trim().min(4, "Delivery address is required").max(300),
  zone: z.enum(orderZones).default("Inside Dhaka"),
  paymentMethod: z.enum(paymentMethods).default("Cash on Delivery"),
  status: z.enum(orderStatuses).default("Pending"),
  items: z.array(orderItemSchema).min(1, "At least one item is required"),
  conversationId: z.string().trim().optional(),
  createdAt: z.string().trim().optional(),
});

export const orderStatusUpdateSchema = z.object({
  status: z.enum(orderStatuses),
});

export type OrderInput = z.input<typeof orderInputSchema>;

export function computeOrderTotals(items: OrderItem[], zone: OrderZone) {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const deliveryCharge = DELIVERY_CHARGES[zone];
  return { subtotal, deliveryCharge, total: subtotal + deliveryCharge };
}

export function generateNextOrderId(existingIds: string[]): string {
  const maxNum = existingIds.reduce((highest, id) => {
    const match = /^RM-(\d+)$/i.exec(id.trim());
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 2041);
  return `RM-${maxNum + 1}`;
}

export function formatOrderTimestamp(date = new Date()): string {
  const time = date.toLocaleTimeString("en-BD", { hour: "numeric", minute: "2-digit" });
  return `Today, ${time}`;
}

function escapeCsvCell(value: string | number): string {
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function ordersToCsv(list: Order[]): string {
  const headers = [
    "Order ID",
    "Created At",
    "Customer",
    "Phone",
    "Address",
    "Zone",
    "Items",
    "Payment Method",
    "Subtotal (BDT)",
    "Delivery (BDT)",
    "Total (BDT)",
    "Status",
  ];
  const rows = list.map(order => [
    order.id,
    order.createdAt,
    order.customer,
    order.phone,
    order.address,
    order.zone,
    order.items.map(item => `${item.quantity}x ${item.product} (${item.colour}/${item.size})`).join("; "),
    order.paymentMethod,
    order.subtotal,
    order.deliveryCharge,
    order.total,
    order.status,
  ]);
  return [headers, ...rows].map(row => row.map(escapeCsvCell).join(",")).join("\n");
}

const BANGLA_DIGITS = "০১২৩৪৫৬৭৮৯";
const toAsciiDigits = (text: string) => text.replace(/[০-৯]/g, digit => String(BANGLA_DIGITS.indexOf(digit)));

const COLOUR_MAP: Record<string, string> = {
  black: "Black", kalo: "Black", "কালো": "Black",
  white: "White", sada: "White", "সাদা": "White",
  ash: "Ash", grey: "Ash", gray: "Ash",
  sky: "Sky", blue: "Sky", "নীল": "Sky",
  olive: "Olive", green: "Olive", "সবুজ": "Olive",
  khaki: "Khaki",
  orange: "Orange", "কমলা": "Orange",
  cream: "Cream",
  rust: "Rust", red: "Rust", "লাল": "Rust",
  brown: "Brown", "বাদামি": "Brown",
};

const INSIDE_DHAKA_AREAS = [
  "dhaka", "dhanmondi", "mirpur", "uttara", "gulshan", "banani", "mohammadpur",
  "badda", "motijheel", "farmgate", "bashundhara", "rampura", "khilgaon", "wari",
  "ধানমন্ডি", "মিরপুর", "উত্তরা", "গুলশান", "বনানী", "মোহাম্মদপুর", "ঢাকা",
];

const OUTSIDE_DHAKA_AREAS = [
  "comilla", "cumilla", "chattogram", "chittagong", "sylhet", "rajshahi", "khulna",
  "rangpur", "barishal", "barisal", "bogura", "bogra", "mymensingh", "gazipur",
  "narayanganj", "jessore", "jashore", "cox", "feni", "noakhali",
  "কুমিল্লা", "চট্টগ্রাম", "সিলেট", "রাজশাহী", "খুলনা", "রংপুর", "বরিশাল",
];

const QUANTITY_WORDS: Array<[RegExp, number]> = [
  [/\b(?:one|single|1\s*(?:ta|piece|pcs?|টি|টা)?)\b|একটা|একটি/i, 1],
  [/\b(?:two|2\s*(?:ta|piece|pcs?|টি|টা)?)\b|দুইটা|দুইটি|২\s*(?:টা|টি)/i, 2],
  [/\b(?:three|3\s*(?:ta|piece|pcs?|টি|টা)?)\b|তিনটা|তিনটি|৩\s*(?:টা|টি)/i, 3],
  [/\b(?:four|4\s*(?:ta|piece|pcs?|টি|টা)?)\b|চারটা|চারটি|৪\s*(?:টা|টি)/i, 4],
  [/\b(?:five|5\s*(?:ta|piece|pcs?|টি|টা)?)\b|পাঁচটা|পাঁচটি|৫\s*(?:টা|টি)/i, 5],
];

export interface ExtractedDraftOrder {
  product: Product | null;
  size: string;
  colour: string;
  quantity: number | null;
  customer: string;
  phone: string;
  address: string;
  zone: OrderZone;
  paymentMethod: OrderPaymentMethod | null;
  steps: {
    productAndVariant: boolean;
    quantity: boolean;
    customerDetails: boolean;
    deliveryAddress: boolean;
    paymentChoice: boolean;
  };
  readyCount: number;
}

/**
 * Deterministically extracts draft order fields from Bangla/English/Banglish customer chat messages
 * so the simulator's "Draft order progress" updates live without guessing unstated values.
 */
export function extractDraftOrderFromChat(
  customerMessages: string[],
  catalog: Product[],
  lastAnalysis?: MessageAnalysis | null,
): ExtractedDraftOrder {
  const joined = customerMessages.join("\n");
  const normalized = toAsciiDigits(joined);
  const lower = normalized.toLowerCase();

  // 1. Match product (latest mention wins, then lastAnalysis)
  let matchedProduct: Product | null = null;
  for (const raw of [...customerMessages].reverse()) {
    const text = raw.toLowerCase();
    const found = catalog.find(item => text.includes(item.name.toLowerCase()) || text.includes(item.category.toLowerCase()));
    if (found) {
      matchedProduct = found;
      break;
    }
  }
  if (!matchedProduct && lastAnalysis?.product) {
    const target = lastAnalysis.product.toLowerCase();
    matchedProduct = catalog.find(item => item.name.toLowerCase() === target || item.name.toLowerCase().includes(target)) ?? null;
  }

  // 2. Match size & colour
  let size = lastAnalysis?.size ?? "";
  let colour = lastAnalysis?.colour ?? "";
  const sizeRegex = /\b(XXS|XS|S|M|L|XL|XXL|30|32|34|36)\b/i;
  for (const raw of [...customerMessages].reverse()) {
    if (!size) {
      const m = sizeRegex.exec(toAsciiDigits(raw));
      if (m) size = m[1].toUpperCase();
    }
    if (!colour) {
      const words = raw.toLowerCase().split(/[^\p{L}\p{M}]+/u);
      const fromCatalog = matchedProduct?.colours.find(c => words.includes(c.toLowerCase()));
      const fromDict = words.map(w => COLOUR_MAP[w]).find(Boolean);
      if (fromCatalog || fromDict) colour = fromCatalog || fromDict || "";
    }
  }
  if (matchedProduct) {
    if (!size && matchedProduct.sizes.length === 1) size = matchedProduct.sizes[0];
    if (!colour && matchedProduct.colours.length === 1) colour = matchedProduct.colours[0];
  }

  // 3. Match quantity
  let quantity: number | null = null;
  for (const raw of [...customerMessages].reverse()) {
    const ascii = toAsciiDigits(raw);
    const explicit = /(?:qty|quantity|pieces?|pcs|x|×)\s*[:=]?\s*(\d{1,2})\b|\b(\d{1,2})\s*(?:pcs?|pieces?|ta|ti|টা|টি)\b/i.exec(ascii);
    if (explicit) {
      const n = Number(explicit[1] || explicit[2]);
      if (n >= 1 && n <= 20) {
        quantity = n;
        break;
      }
    }
    const wordHit = QUANTITY_WORDS.find(([pattern]) => pattern.test(raw));
    if (wordHit) {
      quantity = wordHit[1];
      break;
    }
  }
  if (quantity === null && matchedProduct && /\b(order|nibo|নিব|নিবো|confirm|কনফার্ম|চাই|want|buy)\b/i.test(joined)) {
    quantity = 1;
  }

  // 4. Match Bangladeshi phone number (01XXXXXXXXX or 01XXX-XXXXXX)
  const phoneMatch = /(?:\+?88)?\s*(01[3-9]\d{2})[-\s]?(\d{6})\b/.exec(normalized);
  const phone = phoneMatch ? `${phoneMatch[1]}-${phoneMatch[2]}` : "";

  // 5. Match customer name
  let customer = "";
  const namePatterns = [
    /(?:name|নাম)\s*[:\-–=]\s*([^\n,;|0-9]{2,40})/i,
    /(?:my name is|i am|i'm|amar nam|amar naam|আমার নাম)\s+([^\n,;|0-9]{2,35})/i,
  ];
  for (const pattern of namePatterns) {
    const m = pattern.exec(joined);
    if (m) {
      customer = m[1].trim().replace(/[.!?।]+$/, "");
      break;
    }
  }

  // 6. Match delivery address & zone
  let address = "";
  const addressPattern = /(?:address|ঠিকানা|location|area)\s*[:\-–=]\s*([^\n;|]{4,140})/i;
  const explicitAddr = addressPattern.exec(joined);
  if (explicitAddr) {
    address = explicitAddr[1].trim().replace(/[.।]+$/, "");
  } else {
    for (const raw of [...customerMessages].reverse()) {
      const text = raw.toLowerCase();
      if (INSIDE_DHAKA_AREAS.some(area => text.includes(area)) || OUTSIDE_DHAKA_AREAS.some(area => text.includes(area))) {
        const cleaned = raw.replace(/(?:\+?88)?\s*01[3-9]\d{2}[-\s]?\d{6}/g, "").trim();
        if (cleaned.length >= 4 && cleaned.length <= 140) {
          address = cleaned;
          break;
        }
      }
    }
  }

  let zone: OrderZone = "Inside Dhaka";
  if (/same[\s-]?day|আজকেই|urgent delivery/i.test(lower)) {
    zone = "Same-day Dhaka";
  } else if (OUTSIDE_DHAKA_AREAS.some(area => lower.includes(area)) || /outside dhaka|ঢাকার বাইরে/i.test(lower)) {
    zone = "Outside Dhaka";
  } else if (INSIDE_DHAKA_AREAS.some(area => lower.includes(area))) {
    zone = "Inside Dhaka";
  }

  // 7. Match payment method
  let paymentMethod: OrderPaymentMethod | null = null;
  if (/bkash|bikash|বিকাশ/i.test(lower)) paymentMethod = "bKash";
  else if (/nagad|নগদ/i.test(lower)) paymentMethod = "Nagad";
  else if (/sslcommerz|card|online pay/i.test(lower)) paymentMethod = "SSLCommerz Sandbox";
  else if (/\bcod\b|cash on delivery|ক্যাশ অন ডেলিভারি|হাতে পেয়ে টাকা/i.test(lower)) paymentMethod = "Cash on Delivery";

  const steps = {
    productAndVariant: Boolean(matchedProduct && (size || colour || !matchedProduct.variants.length)),
    quantity: quantity !== null,
    customerDetails: Boolean(customer || phone),
    deliveryAddress: Boolean(address),
    paymentChoice: Boolean(paymentMethod),
  };

  const readyCount = Object.values(steps).filter(Boolean).length;

  return {
    product: matchedProduct,
    size: size || matchedProduct?.sizes[0] || "M",
    colour: colour || matchedProduct?.colours[0] || "Black",
    quantity,
    customer,
    phone,
    address,
    zone,
    paymentMethod,
    steps,
    readyCount,
  };
}

export function normalizeOrderStatus(status: string): OrderStatus {
  return (orderStatuses as readonly string[]).includes(status) ? (status as OrderStatus) : "Pending";
}
