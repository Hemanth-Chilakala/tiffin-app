import { FamilyView } from "@/components/family/FamilyView";

export const metadata = {
  title: "A story from the family - Tiffin",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function FamilyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <FamilyView storyId={id} />;
}
