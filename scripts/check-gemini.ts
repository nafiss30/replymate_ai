import { handleCustomerMessage } from "@/lib/support/pipeline";
import { DEFAULT_GEMINI_MODEL } from "@/lib/support/llm";

const samples = [
  { language: "Bangla", message: "ঢাকায় ডেলিভারি চার্জ কত?" },
  { language: "English", message: "Is the black hoodie available in large?" },
  { language: "Roman Bangla", message: "black hoodie er dam koto?" },
] as const;

async function main() {
  const keyConfigured = Boolean(process.env.GEMINI_API_KEY);
  console.log(`Model: ${process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL}`);
  console.log(keyConfigured ? "Gemini key configured; testing live calls." : "Gemini key missing; testing rules fallback.");

  let liveFailures = 0;
  for (const sample of samples) {
    const result = await handleCustomerMessage({ message: sample.message });
    console.log(`\n${sample.language}: ${sample.message}`);
    console.log(`Engine: ${result.engine}`);
    console.log(`Decision: ${result.decision}`);
    console.log(`Reply: ${result.reply}`);
    if (result.engine === "rules") {
      console.log(`Fallback: ${result.reasons.find(reason => reason.startsWith("AI unavailable")) ?? "Gemini key is not configured"}`);
      if (keyConfigured) liveFailures++;
    }
  }

  if (liveFailures) {
    console.error(`\nLive Gemini check failed for ${liveFailures} of ${samples.length} samples. Rules fallback stayed active.`);
    process.exitCode = 1;
  } else {
    console.log(keyConfigured ? "\nAll three samples used Gemini." : "\nAll three samples used rules fallback.");
  }
}

main().catch(() => {
  console.error("Gemini check could not complete. No key was printed.");
  process.exitCode = 1;
});
