import { StoryView } from "@/components/private/StoryView";

export const metadata = {
  title: "Her story - Tiffin",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function StoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StoryView storyId={id} />;
}
