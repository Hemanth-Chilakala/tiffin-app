import { ListenScreen } from "@/components/listen/ListenScreen";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata = {
  title: "During a call - Tiffin",
  description: "Hold while she speaks, let go, and get one question to ask back in Telugu.",
};

export default function ListenPage() {
  return (
    <>
      <SiteHeader />
      <main>
        <ListenScreen />
      </main>
    </>
  );
}
