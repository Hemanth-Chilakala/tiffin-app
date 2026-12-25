import { StartFlow } from "@/components/private/StartFlow";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata = {
  title: "Ask for a story - Tiffin",
  robots: { index: false },
};

export default function StartPage() {
  return (
    <>
      <SiteHeader />
      <main>
        <StartFlow />
      </main>
    </>
  );
}
