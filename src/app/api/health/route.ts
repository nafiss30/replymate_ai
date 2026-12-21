import { DEFAULT_GEMINI_MODEL } from "@/lib/support/llm";
import { isDemoFallbackAllowed } from "@/lib/supabase/validation";
import type { IntegrationCheck, IntegrationStatus } from "@/types";

const configured = (...keys: string[]) => keys.every(key => Boolean(process.env[key]?.trim()));

export async function GET() {
  const supabaseConfigured = configured("NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  const checks: IntegrationCheck[] = [
    {
      key: "database",
      label: "Supabase Postgres (RLS)",
      configured: supabaseConfigured,
      detail: supabaseConfigured ? "Supabase URL & publishable key configured" : "Waiting for Supabase environment variables",
    },
    {
      key: "auth",
      label: "Supabase Auth",
      configured: supabaseConfigured,
      detail: supabaseConfigured ? "SSR cookie sessions & RLS active" : "Supabase Auth credentials missing",
    },
    {
      key: "gemini",
      label: "Google Gemini",
      configured: configured("GEMINI_API_KEY"),
      detail: configured("GEMINI_API_KEY") ? `Model ${process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL}` : "Keyword fallback is active",
    },
    {
      key: "messenger",
      label: "Meta Messenger",
      configured: configured("META_VERIFY_TOKEN", "META_APP_SECRET", "META_PAGE_ID", "META_PAGE_ACCESS_TOKEN"),
      detail: configured("META_VERIFY_TOKEN", "META_APP_SECRET", "META_PAGE_ID", "META_PAGE_ACCESS_TOKEN") ? "Webhook and Send API configured" : "Meta credentials incomplete",
    },
    {
      key: "weather",
      label: "Open-Meteo",
      configured: true,
      detail: "No API key required",
    },
  ];
  const status: IntegrationStatus = {
    ready: checks.filter(check => check.key !== "messenger").every(check => check.configured),
    demoMode: isDemoFallbackAllowed() && !supabaseConfigured,
    checkedAt: new Date().toISOString(),
    checks,
  };
  return Response.json(status, { headers: { "Cache-Control": "no-store" } });
}
