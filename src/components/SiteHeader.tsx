import Link from "next/link";
import { Carrier } from "./Carrier";
import styles from "./SiteHeader.module.css";

export function SiteHeader() {
  return (
    <header className={styles.header}>
      <Link href="/" className={styles.brand}>
        <Carrier tiers={3} width={26} />
        <span>Tiffin</span>
      </Link>
      <nav aria-label="Main" className={styles.nav}>
        <Link href="/start">Your family</Link>
        <Link href="/listen">During a call</Link>
        <Link href="/checks">How checks work</Link>
      </nav>
    </header>
  );
}
