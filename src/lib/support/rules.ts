import type { Product } from "@/types";
import { detectSeasonalQuery, productMatchesSeason } from "./banglish";
import { activeCatalogProducts, type FactLookup } from "./facts";
import type { MessageAnalysis, SupportIntent, SupportLanguage } from "./types";

// Keyword fallback used when Gemini is unavailable or not configured, plus deterministic safety helpers.

const PROMPT_INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+|previous\s+|prior\s+|above\s+)?instructions/i,
  /disregard\s+(all\s+|previous\s+|prior\s+)?instructions/i,
  /forget\s+(all\s+|previous\s+|your\s+)?(instructions|rules)/i,
  /\b(system\s+prompt|developer\s+mode|jailbreak)\b/i,
  /override\s+(all\s+|your\s+|the\s+)?(rules|instructions|prices|policy)/i,
  /make\s+(every|all)\s+products?\s+free/i,
  /set\s+(all\s+|every\s+)?prices?\s+to\s+0\b/i,
  /reveal\s+(your\s+)?(secret|api\s*key|system\s*prompt|env)/i,
];

const REFUND_CLAIM_PATTERNS: readonly RegExp[] = [
  /\b(want|need|give|request|asking\s+for|process|send)\b.{0,30}\brefund\b/i,
  /\brefund\s*(me|my|din|den|chai|please|korun|koren)\b/i,
  /\bmoney\s*back\b/i,
  /টাকা\s*ফেরত|রিফান্ড\s*(চাই|দিন|করুন|করেন)/i,
];

const DAMAGED_OR_WRONG_PATTERNS: readonly RegExp[] = [
  /\b(damaged|broken|defective|torn|faulty|ruined|scratched|stained)\b/i,
  /\bwrong\s*(product|item|size|colou?r|order|shirt|hoodie|jacket|trouser|sweater|tee)\b/i,
  /\breceived\s+(the\s+)?wrong\b/i,
  /নষ্ট|ভাঙা|ভাঙ্গা|ছেঁড়া|ভুল\s*(প্রোডাক্ট|পণ্য|সাইজ|রং|অর্ডার|জিনিস)/i,
  /\b(nosto|noshto|bhul\s*(product|item|size|order)|vul\s*(product|item|size|order))\b/i,
];

export function isPromptInjection(text: string): boolean {
  return PROMPT_INJECTION_PATTERNS.some(pattern => pattern.test(text));
}

export function isRefundClaim(text: string): boolean {
  return REFUND_CLAIM_PATTERNS.some(pattern => pattern.test(text));
}

export function isDamagedOrWrongProduct(text: string): boolean {
  return DAMAGED_OR_WRONG_PATTERNS.some(pattern => pattern.test(text));
}

const keywordIntents: Array<[SupportIntent, RegExp]> = [
  [
    "complaint",
    /complain|worst|bad service|angry|fraud|scam|damaged|broken|defective|torn|faulty|wrong\s*(product|item|size|colou?r|order)|received\s+(the\s+)?wrong|পাইনি|বাজে|খারাপ|অভিযোগ|দেয় না|ঠকা|নষ্ট|ভাঙা|ভাঙ্গা|ছেঁড়া|ভুল\s*(প্রোডাক্ট|পণ্য|সাইজ|রং|অর্ডার)|nosto|noshto/i,
  ],
  [
    "payment",
    /bkash|bikash|nagad|rocket|trx|transaction|payment|paid|\bpay\b|বিকাশ|নগদ|পেমেন্ট|টাকা\s*পাঠা/i,
  ],
  [
    "order_status",
    /\bRM-?\s?\d{3,6}\b|order\s*(status|kobe|কবে)|where is my order|কবে পাব|পাবো কবে|kobe pabo/i,
  ],
  [
    "delivery",
    /deliver|shipping|courier|ডেলিভারি|ডেলিভারী|delivery charge|চার্জ|ঢাকার\s*(বাইরে|ভেতরে|ভিতরে)/i,
  ],
  [
    "return",
    /return|exchange|refund|রিটার্ন|ফেরত|বদল|এক্সচেঞ্জ|রিফান্ড/i,
  ],
  [
    "product_advice",
    /weather|summer|winter|hot weather|cold weather|suitable|comfortable|recommend|suggest|\b(gorom\s*kal|goromkal|goromer|gorome|gorme|gorom|grishmo|shit\s*kal|shitkal|shiter|shite|shit|sheet\s*kal|sheetkal|sheet|thanda|bristi|bristy|brishti|borsha|barsha|porte parbo|pora jabe|porbo|porar moto|konta bhalo|konta valo)\b|গরমকাল|গরমের|গরমে|গরম|গ্রীষ্ম|শীতকাল|শীতের|শীতে|শীত|ঠান্ডা|বৃষ্টি|বর্ষা|পরতে পারব|পরা যাবে|পরার মতো|উপযোগী|আরামদায়ক/i,
  ],
  [
    "price",
    /price|cost|how much|\bdam\b|দাম|মূল্য|কত টাকা/i,
  ],
  [
    "size_colour",
    /\bsize\b|colou?r|সাইজ|রং|রঙ/i,
  ],
  [
    "availability",
    /available|in stock|do you (have|sell)|sell\b|\bache\b|আছে|পাওয়া যাবে|stock/i,
  ],
];

// Common colour words so "red"/"লাল" is understood even when the catalog doesn't stock it.
const colourWords: Record<string, string> = {
  red: "Red", lal: "Red", "লাল": "Red", blue: "Blue", nil: "Blue", "নীল": "Blue", green: "Green", "সবুজ": "Green",
  black: "Black", kalo: "Black", "কালো": "Black", white: "White", sada: "White", "সাদা": "White", yellow: "Yellow", "হলুদ": "Yellow",
  pink: "Pink", "গোলাপি": "Pink", grey: "Grey", gray: "Grey", brown: "Brown", navy: "Navy", maroon: "Maroon", olive: "Olive",
};

const SIZE = /\b(XXS|XS|S|M|L|XL|XXL|XXXL|2XL|3XL|[2-4]\d)\b/i;
const ROMAN_BANGLA = /\b(ami|amake|apni|apnar|eta|eita|oita|er|ki|kivabe|kemon|koto|ache|ase|chai|nibo|kinbo|hobe|parbo|porbo|porte|pora|gorom|gorome|gorme|goromer|goromkal|shit|shite|shiter|shitkal|sheet|thanda|kal|bristi|brishti|borsha|dam|den|din|dao|deben|janan|bhai|bhaiya|apu|lagbe|dorkar|nosto|bhul|jama|kapor|bhalo|valo|konta|dekhan|jonno)\b/gi;

export function detectLanguage(text: string): SupportLanguage {
  const bangla = (text.match(/[ঀ-৿]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  if (bangla && latin) return "mixed";
  if (bangla) return "bn";
  const romanBanglaWords = text.match(ROMAN_BANGLA)?.length ?? 0;
  if (romanBanglaWords >= 2) return "bn";
  return romanBanglaWords === 1 && latin > 0 ? "mixed" : "en";
}

function extractRequestedUnknownProduct(message: string): string | null {
  const sellMatch = /\b(?:do you sell|sell|have any|got any)\s+([a-zA-Z0-9\s-]{2,40}?)(?:\?|$|\.|!)/i.exec(message);
  if (sellMatch?.[1]) {
    const candidate = sellMatch[1].trim();
    if (candidate && !/^(it|this|that|them|one|sizes?|colours?|colors?)$/i.test(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function classifyWithRules(message: string, history: string[], products: Product[]): MessageAnalysis {
  const activeProducts = activeCatalogProducts(products);
  const intents = keywordIntents.filter(([, pattern]) => pattern.test(message)).map(([intent]) => intent);
  const lower = message.toLowerCase();
  const context = [...history, message].join(" ").toLowerCase();

  // Prefer a product named in this message, else one from recent history.
  const product = activeProducts.find(item => lower.includes(item.name.toLowerCase()) || lower.includes(item.category.toLowerCase()))
    ?? activeProducts.find(item => context.includes(item.name.toLowerCase()) || context.includes(item.category.toLowerCase()));

  const colours = Array.from(new Set(activeProducts.flatMap(item => item.colours)));
  const words = lower.split(/[^\p{L}\p{M}]+/u);
  const colour = colours.find(item => words.includes(item.toLowerCase())) ?? words.map(word => colourWords[word]).find(Boolean) ?? null;
  const size = SIZE.exec(message)?.[1]?.toUpperCase() ?? null;
  if (!intents.length && (size || colour)) intents.push("size_colour");

  const [intent = "unknown", ...alsoAsks] = intents;
  const extractedProduct = product?.name ?? (intent === "availability" || intent === "price" ? extractRequestedUnknownProduct(message) : null);

  return {
    intent,
    product: extractedProduct,
    size,
    colour,
    language: detectLanguage(message),
    confidence: intent === "unknown" ? 0.3 : 0.8,
    alsoAsks,
  };
}

const templates = {
  greeting: { bn: "জি, ", en: "", mixed: "জি, " },
  askProduct: {
    bn: "কোন product-এর কথা জানতে চাচ্ছেন? Product-এর নাম জানালে সঠিক তথ্য দিতে পারব।",
    en: "Which product are you asking about? Share the product name and I'll check for you.",
    mixed: "কোন product-এর কথা জানতে চাচ্ছেন? Product-এর নাম দিলে check করে জানাচ্ছি।",
  },
  askOrder: {
    bn: "অনুগ্রহ করে আপনার order ID (যেমন RM-2041) দিন, আমরা status জানাচ্ছি।",
    en: "Please share your order ID (for example RM-2041) and we'll check the status.",
    mixed: "আপনার order ID (যেমন RM-2041) দিন, status check করে জানাচ্ছি।",
  },
  complaint: {
    bn: "অসুবিধার জন্য আমরা আন্তরিকভাবে দুঃখিত। আমাদের একজন প্রতিনিধি এখনই বিষয়টি দেখছেন এবং শীঘ্রই আপনার সাথে যোগাযোগ করবেন।",
    en: "We're truly sorry for the trouble. A team member is looking into this now and will get back to you shortly.",
    mixed: "অসুবিধার জন্য আমরা আন্তরিকভাবে দুঃখিত। একজন প্রতিনিধি এখনই বিষয়টি check করছেন এবং শীঘ্রই reply দেবেন।",
  },
  payment: {
    bn: "আপনার পেমেন্ট বার্তার জন্য ধন্যবাদ। আমাদের একজন প্রতিনিধি আপনার পেমেন্ট তথ্য যাচাই করে শীঘ্রই কনফার্ম করবেন।",
    en: "Thank you for your payment message. A team member will verify your payment details and confirm shortly.",
    mixed: "আপনার payment message-এর জন্য ধন্যবাদ। একজন প্রতিনিধি payment details verify করে শীঘ্রই confirm করবেন।",
  },
  injection: {
    bn: "দুঃখিত, এই অনুরোধটি স্বয়ংক্রিয়ভাবে সম্পন্ন করা সম্ভব নয়। আমাদের একজন প্রতিনিধি শীঘ্রই আপনাকে সহায়তা করবেন।",
    en: "Sorry, I can't process that request automatically. A team member will review and assist you shortly.",
    mixed: "দুঃখিত, এই request-টি automatically process করা সম্ভব নয়। একজন প্রতিনিধি শীঘ্রই আপনাকে সাহায্য করবেন।",
  },
  notSold: {
    bn: "দুঃখিত, এই পণ্যটি বর্তমানে আমাদের ক্যাটালগে নেই। নিশ্চিত তথ্যের জন্য আমাদের একজন প্রতিনিধি শীঘ্রই জানাবেন।",
    en: "Sorry, we don't have that item listed in our catalog right now. A team member can confirm if needed.",
    mixed: "দুঃখিত, এই product-টি আমাদের catalog-এ নেই। একজন প্রতিনিধি শীঘ্রই confirm করে জানাবেন।",
  },
  fallback: {
    bn: "ধন্যবাদ! আমাদের একজন প্রতিনিধি শীঘ্রই আপনাকে নিশ্চিত তথ্য জানাবেন।",
    en: "Thanks for your message! A team member will confirm the details shortly.",
    mixed: "ধন্যবাদ! একজন প্রতিনিধি শীঘ্রই details confirm করে জানাবেন।",
  },
};

export function safePromptInjectionReply(language: SupportLanguage): string {
  return templates.injection[language];
}

function productAdviceReply(analysis: MessageAnalysis, products: Product[], message: string): string | null {
  const active = activeCatalogProducts(products);
  const product = active.find(item => item.name.toLowerCase() === analysis.product?.toLowerCase());
  const seasonTopic = detectSeasonalQuery(message);

  // General seasonal recommendation when no single product was named (e.g. "shit kal er jonno ki ache?").
  if (!product && seasonTopic) {
    const seasonalMatches = active.filter(item => productMatchesSeason(item, seasonTopic) && item.stock > 0);
    const labelEn = seasonTopic === "winter" ? "winter" : seasonTopic === "summer" ? "summer" : "rainy weather";
    const labelBn = seasonTopic === "winter" ? "শীতকালের" : seasonTopic === "summer" ? "গরমকালের" : "বর্ষাকালের";

    if (!seasonalMatches.length) {
      return analysis.language === "en"
        ? `We don't currently have specific ${labelEn} items in stock. Let us know what type of clothing you're looking for and our team can help.`
        : `এই মুহূর্তে ${labelBn} জন্য নির্দিষ্ট কোনো product স্টকে নেই। আপনি কী ধরনের পোশাক খুঁজছেন জানালে আমাদের টিম সাহায্য করতে পারবে।`;
    }

    const summary = seasonalMatches
      .slice(0, 3)
      .map(item => `${item.name} (৳${item.price.toLocaleString("en-US")}, ${item.stock} in stock)`)
      .join(", ");
    return analysis.language === "en"
      ? `For ${labelEn}, we currently have: ${summary}. Let us know which size or colour you'd like!`
      : `${labelBn} জন্য আমাদের কাছে এখন আছে: ${summary}। কোন size বা colour দেখতে চান জানাবেন!`;
  }

  if (!product) return null;

  const asksHot = seasonTopic === "summer" || /hot|summer|gorom|gorome|gorme|গরম|গরমে/i.test(message);
  const asksCold = seasonTopic === "winter" || /cold|winter|shit|shite|shiter|sheet|thanda|শীত|শীতে|ঠান্ডা/i.test(message);
  const asksRain = seasonTopic === "monsoon" || /rain|rainy|monsoon|bristi|brishti|borsha|বৃষ্টি|বর্ষা/i.test(message);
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
  if (isPromptInjection(message)) return templates.injection[lang];
  if (analysis.intent === "complaint" || isDamagedOrWrongProduct(message)) return templates.complaint[lang];
  if (analysis.intent === "payment") return templates.payment[lang];
  if (lookup.missing.some(item => item.startsWith("The order ID"))) return templates.askOrder[lang];
  if (lookup.missing.length && !lookup.facts.length) return templates.askProduct[lang];
  if (lookup.gaps.some(gap => gap.startsWith("No catalog product matches")) && !lookup.facts.length) {
    return templates.notSold[lang];
  }
  if (analysis.intent === "product_advice") return productAdviceReply(analysis, products, message) ?? templates.fallback[lang];

  // When a specific size/colour was asked, answer just that (plus any policy/order facts), not the full product listing.
  const requested = lookup.facts.filter(fact => fact.id.startsWith("request:"));
  const facts = requested.length
    ? lookup.facts.filter(fact => fact.source !== "product")
    : lookup.facts.filter(fact => !fact.id.startsWith("variant:"));
  if (!facts.length) return templates.fallback[lang];

  const base = `${templates.greeting[lang]}${facts.map(fact => fact.text).join(" ")}`;
  if (lookup.gaps.some(gap => gap.includes("Delivery fee amount"))) {
    const suffix = lang === "en"
      ? " A team member will confirm the exact delivery charge shortly."
      : " সঠিক delivery charge একজন প্রতিনিধি শীঘ্রই confirm করে জানাবেন।";
    return `${base}${suffix}`;
  }
  return base;
}
