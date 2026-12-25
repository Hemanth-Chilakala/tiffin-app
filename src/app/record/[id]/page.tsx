import { ElderRecorder } from "@/components/private/ElderRecorder";

export const metadata = {
  title: "కథ రికార్డ్ - Tiffin",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function RecordPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main>
      <ElderRecorder storyId={id} />
    </main>
  );
}
