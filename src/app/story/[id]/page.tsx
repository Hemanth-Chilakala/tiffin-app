import { StoryView } from "@/components/private/StoryView";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata = {
  title: "Her story - Tiffin",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function StoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <>
      <SiteHeader />
      <main>
        <StoryView storyId={id} />
      </main>
    </>
  );
}
