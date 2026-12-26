import { CallExperience } from "@/components/call/CallExperience";

export const metadata = {
  title: "Call Ammamma - Tiffin",
  description: "A live practice call in Telugu. She is made up, but she hears you and answers. How far past “Tinnava?” can you get?",
};

export default async function CallPage({ searchParams }: { searchParams: Promise<{ ring?: string }> }) {
  return <CallExperience ringing={(await searchParams).ring !== undefined} />;
}
