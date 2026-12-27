import { YoungRoom } from "@/components/talk/TalkRoom";

export const metadata = {
  title: "Your talk - Tiffin",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function TalkRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <YoungRoom talkId={id} />;
}
