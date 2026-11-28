import { PageHeader } from "@/components/page-header";
import { ChatSimulator } from "@/components/simulator/chat-simulator";

export default function SimulatorPage() {
  // On xl screens the page fills the viewport below the top bar (h-20) minus main padding (p-8), so it never scrolls.
  return <div className="animate-fade-in xl:flex xl:h-[calc(100dvh-9rem)] xl:flex-col"><PageHeader eyebrow="Credential-free demonstration" title="Customer chat simulator" description="Test Bangla-English replies and conversational order collection without Meta credentials." /><ChatSimulator /></div>;
}
