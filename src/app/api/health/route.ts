import { demoMode } from "@/lib/data/demo-store";
import { DEFAULT_GEMINI_MODEL } from "@/lib/support/llm";
import type { IntegrationCheck, IntegrationStatus } from "@/types";

const configured = (...keys: string[]) => keys.every(key => Boolean(process.env[key]));

export async function GET() {
  const checks: IntegrationCheck[] = [
    { key: "database", label: "MongoDB", configured: configured("MONGODB_URI"), detail: configured("MONGODB_URI") ? "Connection string configured" : "Waiting for MONGODB_URI" },
    { key: "gemini", label: "Google Gemini", configured: configured("GEMINI_API_KEY"), detail: configured("GEMINI_API_KEY") ? `Model ${process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL}` : "Keyword fallback is active" },
    { key: "messenger", label: "Meta Messenger", configured: configured("META_VERIFY_TOKEN", "META_APP_SECRET", "META_PAGE_ID", "META_PAGE_ACCESS_TOKEN"), detail: configured("META_VERIFY_TOKEN", "META_APP_SECRET", "META_PAGE_ID", "META_PAGE_ACCESS_TOKEN") ? "Webhook and Send API configured" : "Meta credentials incomplete" },
    { key: "weather", label: "Open-Meteo", configured: true, detail: "No API key required" },
    { key: "sslcommerz", label: "SSLCommerz", configured: configured("SSLCOMMERZ_STORE_ID", "SSLCOMMERZ_STORE_PASSWORD"), detail: configured("SSLCOMMERZ_STORE_ID", "SSLCOMMERZ_STORE_PASSWORD") ? "Gateway credentials configured" : "Sandbox credentials missing" },
    { key: "auth", label: "Owner authentication", configured: configured("AUTH_SECRET", "OWNER_EMAIL", "OWNER_PASSWORD_HASH"), detail: configured("AUTH_SECRET", "OWNER_EMAIL", "OWNER_PASSWORD_HASH") ? "Stateless owner session configured" : "Auth secrets missing" },
  ];
  const status: IntegrationStatus = {
    ready: checks.filter(check => check.key !== "database").every(check => check.configured),
    demoMode: demoMode(),
    checkedAt: new Date().toISOString(),
    checks,
  };
  return Response.json(status, { headers: { "Cache-Control": "no-store" } });
}
