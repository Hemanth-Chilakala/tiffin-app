import { NumberCheck } from "@/components/checks/NumberCheck";
import { SiteHeader } from "@/components/SiteHeader";
import styles from "./checks.module.css";

export const metadata = {
  title: "How Tiffin checks translations - Tiffin",
  description: "Change a number in the English and watch the line get flagged. And what the check cannot catch.",
};

export default function ChecksPage() {
  return (
    <>
      <SiteHeader />
      <main className={styles.wrap}>
        <h1>How Tiffin checks translations</h1>
        <p className={styles.lede}>
          Every line of her story is translated, then compared with her Telugu words. Where the two texts disagree, the line is not trusted: it says the translation may be wrong and offers her own voice instead.
        </p>

        <h2>Try it</h2>
        <NumberCheck />

        <h2>What gets compared</h2>
        <ul className={styles.list}>
          <li>
            <strong>Numbers.</strong> Ages, prices, years and counts must appear in both, whether written as words or digits.
          </li>
          <li>
            <strong>Names.</strong> A name in the English must be in her words too, so a translation cannot invent a person.
          </li>
          <li>
            <strong>Added, changed or missing meaning.</strong> A second reading looks for things the English says that she did not, or leaves out.
          </li>
          <li>
            <strong>Unclear audio.</strong> Where her words were hard to make out, the line is marked rather than guessed.
          </li>
        </ul>

        <h2>What it cannot catch</h2>
        <div className={styles.limit}>
          <p>
            These checks compare text with text. If speech recognition mishears her, the Telugu text is already wrong, and a faithful translation of that wrong text will agree with it. Both texts match. Both are wrong.
          </p>
          <p className="small" style={{ margin: 0 }}>
            Say she said <span lang="te">యాభై</span> (fifty), the recogniser wrote <span lang="te">అరవై</span> (sixty), and the English says sixty. Every check above passes.
          </p>
        </div>
        <p>
          So Tiffin never calls a translation verified or correct. Her original voice stays one tap away on every line, and the questions it suggests only come from lines that passed.
        </p>
      </main>
    </>
  );
}
