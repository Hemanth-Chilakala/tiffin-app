import { TalkStart } from "@/components/talk/TalkStart";

export const metadata = {
  title: "Talk together - Tiffin",
  description: "You speak English, they speak Telugu. Each of you hears the other in your own language, in the other's own voice.",
};

export default async function TalkPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <TalkStart together={"with" in (await searchParams)} />;
}
