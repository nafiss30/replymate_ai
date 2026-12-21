import type { Product } from "@/types";

export type SeasonTopic = "winter" | "summer" | "monsoon";

// Matches Roman Bangla, Bangla script, and English season/weather terms.
// Note: In Bangladeshi Roman Bangla ("Banglish"), "shit" / "shit kal" / "shiter" means winter (শীত), never profanity.
const WINTER_PATTERN = /\b(winter|cold|chilly|cool\s*weather|shit\s*kal|shitkal|shiter|shite|shit|sheet\s*kal|sheetkal|sheet|thanda)\b|শীতকাল|শীতের|শীতে|শীত|ঠান্ডা/i;
const SUMMER_PATTERN = /\b(summer|hot|heat|humid|gorom\s*kal|goromkal|goromer|gorome|gorme|gorom|grishmo)\b|গ্রীষ্মকাল|গ্রীষ্ম|গরমকাল|গরমের|গরমে|গরম/i;
const MONSOON_PATTERN = /\b(rain|rainy|monsoon|bristi|bristy|brishti|borsha|barsha|barsa)\b|বর্ষাকাল|বর্ষা|বৃষ্টি/i;

export function detectSeasonalQuery(text: string): SeasonTopic | null {
  if (WINTER_PATTERN.test(text)) return "winter";
  if (SUMMER_PATTERN.test(text)) return "summer";
  if (MONSOON_PATTERN.test(text)) return "monsoon";
  return null;
}

const BANGLISH_EXPANSIONS: ReadonlyArray<[RegExp, string]> = [
  [WINTER_PATTERN, "winter cold warm hoodie jacket sweater fleece"],
  [SUMMER_PATTERN, "summer hot light breathable cotton t-shirt polo"],
  [MONSOON_PATTERN, "monsoon rainy water-resistant windbreaker"],
  [/\bkalo\b|কালো/i, "black dark"],
  [/\b(shada|sada)\b|সাদা/i, "white ivory"],
  [/\blal\b|লাল/i, "red maroon"],
  [/\bnil\b|নীল/i, "blue navy"],
  [/\b(sobuj|shobuj)\b|সবুজ/i, "green olive"],
  [/\b(jama|kapor|poshak)\b|জামা|কাপড়|পোশাক/i, "clothing apparel outfit"],
  [/\b(hudi|hoodi)\b|হুডি/i, "hoodie pullover sweatshirt"],
  [/\b(tshirt|t-shirt|ti-shirt)\b|টি-শার্ট|টিশার্ট/i, "t-shirt tee"],
  [/\b(jins|jeans|pant)\b|জিন্স|প্যান্ট/i, "jeans denim pants trousers"],
  [/\b(panjabi|punjabi)\b|পাঞ্জাবি/i, "panjabi ethnic wear"],
];

/**
 * Enriches Banglish / Bangla queries with English semantic hints ONLY for
 * embedding/search retrieval. Never mutates the original stored customer message.
 */
export function expandBanglishSearchQuery(query: string): string {
  const trimmed = query.trim();
  if (!trimmed) return "";

  const hints: string[] = [];
  for (const [pattern, expansion] of BANGLISH_EXPANSIONS) {
    if (pattern.test(trimmed)) {
      hints.push(expansion);
    }
  }
  if (!hints.length) return trimmed;
  return `${trimmed} (${Array.from(new Set(hints)).join(", ")})`;
}

/**
 * Infers clothing season, warmth, and weather tags deterministically from verified
 * product metadata (name, category, description) when not explicitly stored in DB.
 */
export function inferClothingAttributes(input: {
  name: string;
  category: string;
  description: string;
}): Pick<Product, "season" | "warmth" | "weatherTags" | "fabric"> {
  const text = `${input.name} ${input.category} ${input.description}`.toLowerCase();

  let fabric = "";
  if (/fleece/.test(text)) fabric = "Fleece";
  else if (/linen/.test(text)) fabric = "Linen";
  else if (/denim/.test(text)) fabric = "Denim";
  else if (/cotton|সুতি/.test(text)) fabric = "Cotton";
  else if (/wool/.test(text)) fabric = "Wool";
  else if (/polyester|nylon/.test(text)) fabric = "Polyester";
  else if (/silk/.test(text)) fabric = "Silk";

  if (/hoodie|jacket|sweater|sweatshirt|fleece|pullover|cardigan|blazer|coat|winter|thermal|wool|shawl|warm|heavyweight|শীত|হুডি|জ্যাকেট|সোয়েটার/.test(text)) {
    return {
      season: "Winter",
      warmth: "Warm",
      weatherTags: ["cold", "warm", "cozy", "winter"],
      fabric,
    };
  }

  if (/raincoat|windbreaker|waterproof|water-resistant|monsoon|rain|বৃষ্টি|বর্ষা/.test(text)) {
    return {
      season: "Monsoon",
      warmth: "Medium",
      weatherTags: ["rainy", "rain-ready", "windy", "monsoon"],
      fabric,
    };
  }

  if (/t-shirt|tshirt|tee|polo|tank|linen|summer|breathable|short|panjabi|kurti|lightweight|light\b|cotton|গরম|টি-শার্ট|টিশার্ট|সুতি/.test(text)) {
    return {
      season: "Summer",
      warmth: "Light",
      weatherTags: ["hot", "light", "humid", "summer", "dry"],
      fabric,
    };
  }

  return {
    season: "All season",
    warmth: "Medium",
    weatherTags: ["mild", "medium", "versatile", "dry"],
    fabric,
  };
}

export function productMatchesSeason(product: Product, season: SeasonTopic): boolean {
  const tags = product.weatherTags.map(t => t.toLowerCase());
  const text = `${product.name} ${product.category} ${product.description} ${product.season}`.toLowerCase();

  if (season === "winter") {
    return (
      product.warmth === "Warm"
      || product.season.toLowerCase().includes("winter")
      || tags.some(t => ["cold", "warm", "cozy", "winter"].includes(t))
      || /hoodie|jacket|sweater|sweatshirt|fleece|pullover|winter|warm|coat|blazer/.test(text)
    );
  }
  if (season === "summer") {
    return (
      product.warmth === "Light"
      || product.season.toLowerCase().includes("summer")
      || tags.some(t => ["hot", "light", "humid", "summer"].includes(t))
      || /t-shirt|tshirt|tee|polo|cotton|linen|summer|breathable|light/.test(text)
    );
  }
  return (
    product.season.toLowerCase().includes("monsoon")
    || tags.some(t => ["rainy", "rain-ready", "windy", "monsoon"].includes(t))
    || /rain|windbreaker|waterproof|monsoon/.test(text)
  );
}
