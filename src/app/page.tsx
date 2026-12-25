import { z } from "zod";
import { DemoExperience } from "@/components/demo/DemoExperience";
import artJson from "@/content/demo-art.json";
import demoJson from "@/content/demo.json";
import { Demo } from "@/lib/contracts";

// Swapping demo.json, demo-art.json and the audio in public/demo is all it takes to change the demo.
const demo = Demo.parse(demoJson);
const art = z
  .object({ motif: z.enum(["bicycle", "flowers"]), icons: z.record(z.string(), z.enum(["bicycle", "rain", "none"])) })
  .parse(artJson);

export default function Home() {
  return <DemoExperience demo={demo} art={art} />;
}
