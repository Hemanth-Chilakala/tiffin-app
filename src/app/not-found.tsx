import Link from "next/link";
import { Carrier } from "@/components/art/Carrier";
import { Scene } from "@/components/Scene";
import say from "@/components/say/SayScreen.module.css";

export const metadata = { title: "Page not found - Tiffin" };

export default function NotFound() {
  return (
    <Scene theme="mari" figure={<Carrier className={say.carrier} tiers={[{ key: "a", colour: "pea" }, { key: "b", colour: "aub" }]} />}>
      <h1 className="big">Nobody picked up.</h1>
      <p className="mid">There is no page at this address. The link may have been cut short on its way to you.</p>
      <Link className="tier go" href="/" style={{ ["--c" as string]: "var(--pink)" }}>
        <b>Start with Ammamma</b>
      </Link>
    </Scene>
  );
}
