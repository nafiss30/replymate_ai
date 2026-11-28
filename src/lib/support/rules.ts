import type { Product } from "@/types";
import type { FactLookup } from "./facts";
import type { MessageAnalysis, SupportIntent, SupportLanguage } from "./types";

// Keyword fallback used when GEMINI_API_KEY is not set, so the simulator works without credentials.
// It is deliberately conservative: low confidence on anything it can't place, which routes to review.

const keywordIntents: Array<[SupportIntent, RegExp]> = [
  ["complaint", /complain|worst|bad service|angry|fraud|scam|পাইনি|বাজে|খারাপ|অভিযোগ|দেয় না|ঠকা/i],
  ["payment", /bkash|bikash|nagad|trx|transaction|payment|pay\b|বিকাশ|নগদ|পেমেন্ট|টাকা পাঠা/i],
  ["order_status", /\bRM-?\s?\d{3,6}\b|order\s*(status|kobe|কবে)|where is my order|কবে পাব|পাবো কবে|kobe pabo/i],
  ["delivery", /deliver|shipping|courier|ডেলিভারি|ডেলিভারী|delivery charge|চার্জ/i],
  ["return", /return|exchange|refund|রিটার্ন|ফেরত|বদল|এক্সচেঞ্জ/i],
  ["product_advice", /weather|summer|winter|hot weather|cold weather|suitable|comfortable|gorom|gorome|gorme|shite|sheet|bristi|porte parbo|pora jabe|porbo|গরম|গরমে|শীত|শীতে|বৃষ্টি|পরতে পারব|পরা যাবে|উপযোগী|আরামদায়ক/i],
  ["price", /price|cost|how much|\bdam\b|দাম|মূল্য|কত টাকা/i],
  ["size_colour", /\bsize\b|colou?r|সাইজ|রং|রঙ/i],
  ["availability", /available|in stock|do you have|\bache\b|আছে|পাওয়া যাবে|stock/i],
];

// Common colour words so "red"/"লাল" is understood even when the catalog doesn't stock it.
const colourWords: Record<string, string> = {
  red: "Red", lal: "Red", "লাল": "Red", blue: "Blue", nil: "Blue", "নীল": "Blue", green: "Green", "সবুজ": "Green",
  black: "Black", kalo: "Black", "কালো": "Black", white: "White", sada: "White", "সাদা": "White", yellow: "Yellow", "হলুদ": "Yellow",
  pink: "Pink", "গোলাপি": "Pink", grey: "Grey", gray: "Grey", brown: "Brown", navy: "Navy", maroon: "Maroon",
};

const SIZE = /\b(XXS|XS|S|M|L|XL|XXL|XXXL|2XL|3XL|[2-4]\d)\b/i;
const ROMAN_BANGLA = /\b(ami|amake|apni|apnar|eta|eita|oita|ki|kivabe|kemon|koto|ache|chai|nibo|hobe|parbo|porbo|porte|pora|gorom|gorome|gorme|shite|sheet|bristi|dam|den|janan)\b/gi;

export function detectLanguage(text: string): SupportLanguage {
  const bangla = (text.match(/[ঀ-৿]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  if (bangla && latin) return "mixed";
  if (bangla) return "bn";
  const romanBanglaWords = text.match(ROMAN_BANGLA)?.length ?? 0;
  if (romanBanglaWords >= 2) return "bn";
  return romanBanglaWords === 1 && latin > 0 ? "mixed" : "en";
}

export function classifyWithRules(message: string, history: string[], products: Product[]): MessageAnalysis {
  const intents = keywordIntents.filter(([, pattern]) => pattern.test(message)).map(([intent]) => intent);
  const lower = message.toLowerCase();
  const context = [...history, message].join(" ").toLowerCase();
  // Prefer a product named in this message, else one from recent history.
  const product = products.find(item => lower.includes(item.name.toLowerCase()) || lower.includes(item.category.toLowerCase()))
    ?? products.find(item => context.includes(item.name.toLowerCase()) || context.includes(item.category.toLowerCase()));
  const colours = Array.from(new Set(products.flatMap(item => item.colours)));
  const words = lower.split(/[^\p{L}\p{M}]+/u);
  const colour = colours.find(item => words.includes(item.toLowerCase())) ?? words.map(word => colourWords[word]).find(Boolean) ?? null;
  const size = SIZE.exec(message)?.[1]?.toUpperCase() ?? null;
  if (!intents.length && (size || colour)) intents.push("size_colour");
  const [intent = "unknown", ...alsoAsks] = intents;
  return {
    intent,
    product: product?.name ?? null,
    size,
    colour,
    language: detectLanguage(message),
    confidence: intent === "unknown" ? 0.3 : 0.8,
    alsoAsks,
  };
}

const templates = {
  greeting: { bn: "জি, ", en: "", mixed: "জি, " },
  askProduct: { bn: "কোন product-এর কথা জানতে চাচ্ছেন? Product-এর নাম জানালে সঠিক তথ্য দিতে পারব।", en: "Which product are you asking about? Share the product name and I'll check for you.", mixed: "কোন product-এর কথা জানতে চাচ্ছেন? Product-এর নাম দিলে check করে জানাচ্ছি।" },
  askOrder: { bn: "অনুগ্রহ করে আপনার order ID (যেমন RM-2041) দিন, আমরা status জানাচ্ছি।", en: "Please share your order ID (for example RM-2041) and we'll check the status.", mixed: "আপনার order ID (যেমন RM-2041) দিন, status check করে জানাচ্ছি।" },
  complaint: { bn: "অসুবিধার জন্য আমরা আন্তরিকভাবে দুঃখিত। আমাদের একজন প্রতিনিধি এখনই বিষয়টি দেখছেন এবং শীঘ্রই আপনার সাথে যোগাযোগ করবেন।", en: "We're truly sorry for the trouble. A team member is looking into this now and will get back to you shortly.", mixed: "অসুবিধার জন্য আমরা আন্তরিকভাবে দুঃখিত। একজন প্রতিনিধি এখনই বিষয়টি check করছেন এবং শীঘ্রই reply দেবেন।" },
  fallback: { bn: "ধন্যবাদ! আমাদের একজন প্রতিনিধি শীঘ্রই আপনাকে নিশ্চিত তথ্য জানাবেন।", en: "Thanks for your message! A team member will confirm the details shortly.", mixed: "ধন্যবাদ! একজন প্রতিনিধি শীঘ্রই details confirm করে জানাবেন।" },
};

function productAdviceReply(analysis: MessageAnalysis, products: Product[], message: string): string | null {
  const product = products.find(item => item.name.toLowerCase() === analysis.product?.toLowerCase());
  if (!product) return null;

  const asksHot = /hot|summer|gorom|gorome|gorme|গরম|গরমে/i.test(message);
  const asksCold = /cold|winter|shite|sheet|শীত|শীতে/i.test(message);
  const asksRain = /rain|rainy|monsoon|bristi|বৃষ্টি/i.test(message);
  const tags = product.weatherTags.map(tag => tag.toLowerCase());
  const isWarm = product.warmth === "Warm" || product.season.toLowerCase().includes("winter") || tags.includes("cold");
  const isLight = product.warmth === "Light" || product.season.toLowerCase().includes("summer") || tags.some(tag => ["hot", "light", "humid"].includes(tag));
  const isRainReady = product.season.toLowerCase().includes("monsoon") || tags.some(tag => ["rainy", "rain-ready", "water-resistant"].includes(tag));
  const fabric = product.fabric ? ` ${product.fabric} fabric` : "";

  if (analysis.language === "en") {
    if (asksHot) return isLight
      ? `Yes, ${product.name} is a ${product.warmth.toLowerCase()} ${product.season.toLowerCase()} item, so it is suitable for hot weather.${fabric ? ` It uses${fabric}.` : ""}`
      : `${product.name} is a ${product.warmth.toLowerCase()} ${product.season.toLowerCase()} item with${fabric || " a heavier build"}, so it may feel uncomfortable in hot weather. It is better suited to cooler weather.`;
    if (asksCold) return isWarm
      ? `Yes, ${product.name} is a ${product.warmth.toLowerCase()} ${product.season.toLowerCase()} item and is suitable for cooler weather.${fabric ? ` It uses${fabric}.` : ""}`
      : `${product.name} is a ${product.warmth.toLowerCase()} ${product.season.toLowerCase()} item, so it may not provide enough warmth in cold weather.`;
    if (asksRain) return isRainReady
      ? `Yes, ${product.name} is designed for ${product.season.toLowerCase()} weather and is suitable for rainy conditions.`
      : `${product.name} is not listed as rain-ready. It is a ${product.warmth.toLowerCase()} ${product.season.toLowerCase()} item.`;
    return `${product.name} is a ${product.warmth.toLowerCase()} item for ${product.season.toLowerCase()} weather.${fabric ? ` It uses${fabric}.` : ""}`;
  }

  if (asksHot) return isLight
    ? `জি, ${product.name} একটি ${product.season} season-এর ${product.warmth} item, তাই গরমে পরার জন্য উপযোগী।${product.fabric ? ` এর fabric ${product.fabric}।` : ""}`
    : `পরতে পারবেন, তবে ${product.name} একটি ${product.season} season-এর ${product.warmth} item${product.fabric ? ` এবং এর fabric ${product.fabric}` : ""}। তাই গরমে অস্বস্তি লাগতে পারে; শীত বা ঠান্ডা আবহাওয়ায় এটি বেশি উপযোগী।`;
  if (asksCold) return isWarm
    ? `জি, ${product.name} একটি ${product.season} season-এর ${product.warmth} item, তাই শীত বা ঠান্ডা আবহাওয়ায় পরার জন্য উপযোগী।${product.fabric ? ` এর fabric ${product.fabric}।` : ""}`
    : `${product.name} একটি ${product.season} season-এর ${product.warmth} item, তাই বেশি শীতে এটি যথেষ্ট উষ্ণ নাও হতে পারে।`;
  if (asksRain) return isRainReady
    ? `জি, ${product.name} ${product.season} weather-এর জন্য তৈরি, তাই বৃষ্টির সময় পরার জন্য উপযোগী।`
    : `${product.name} rain-ready হিসেবে catalog-এ উল্লেখ নেই। এটি ${product.season} season-এর ${product.warmth} item।`;
  return `${product.name} একটি ${product.season} season-এর ${product.warmth} item।${product.fabric ? ` এর fabric ${product.fabric}।` : ""}`;
}

/** Builds a reply from fact text only. Facts are English, so Bangla replies quote them with a Bangla lead-in. */
export function replyWithRules(analysis: MessageAnalysis, lookup: FactLookup, products: Product[], message: string): string {
  const lang = analysis.language;
  if (analysis.intent === "complaint") return templates.complaint[lang];
  if (lookup.missing.some(item => item.startsWith("The order ID"))) return templates.askOrder[lang];
  if (lookup.missing.length && !lookup.facts.length) return templates.askProduct[lang];
  if (analysis.intent === "product_advice") return productAdviceReply(analysis, products, message) ?? templates.fallback[lang];
  // When a specific size/colour was asked, answer just that (plus any policy/order facts), not the full product listing.
  const requested = lookup.facts.filter(fact => fact.id.startsWith("request:"));
  const facts = requested.length ? lookup.facts.filter(fact => fact.source !== "product") : lookup.facts.filter(fact => !fact.id.startsWith("variant:"));
  if (!facts.length) return templates.fallback[lang];
  return `${templates.greeting[lang]}${facts.map(fact => fact.text).join(" ")}`;
}
