import { ElderRoom } from "@/components/talk/TalkRoom";

export const metadata = {
  title: "రండి, మాట్లాడుకుందాం - Tiffin",
  description: "మీరు తెలుగులోనే మాట్లాడండి. మీ మాటలు ఇంగ్లీషులో, మీ గొంతులాగే వినిపిస్తాయి.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function TalkJoinPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ElderRoom talkId={id} />;
}
