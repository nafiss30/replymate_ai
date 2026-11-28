import { ConversationLoader } from "@/components/inbox/conversation-loader";

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ConversationLoader id={id} />;
}
