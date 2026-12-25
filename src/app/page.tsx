import { DemoExperience } from "@/components/demo/DemoExperience";
import { SiteHeader } from "@/components/SiteHeader";
import demoJson from "@/content/demo.json";
import { Demo } from "@/lib/contracts";

// Swapping demo.json and the audio files in public/demo is all it takes to change the demo.
const demo = Demo.parse(demoJson);

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        <DemoExperience demo={demo} />
      </main>
    </>
  );
}
