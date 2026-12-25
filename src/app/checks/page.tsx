import { NumberCheck } from "@/components/checks/NumberCheck";
import { Scene } from "@/components/Scene";
import styles from "./checks.module.css";

export const metadata = {
  title: "How Tiffin checks translations - Tiffin",
  description: "Change a number in the English and watch the line get flagged. And what the check cannot catch.",
};

export default function ChecksPage() {
  return (
    <>
      <Scene theme="mari" figure={<NumberCheck />}>
        <h1 className="big">Change the number. Tiffin notices.</h1>
        <p className="mid">
          Every line of her story is translated, then compared with her Telugu words. Where the two disagree, Tiffin says so and offers her own voice instead.
        </p>
      </Scene>

      <div className={styles.rest} data-theme="milk">
        <section>
          <h2>What gets compared</h2>
          <dl className={styles.list}>
            <dt>Numbers</dt>
            <dd>Ages, prices, years and counts must appear in both, whether written as words or digits.</dd>
            <dt>Names</dt>
            <dd>A name in the English must be in her words too, so a translation cannot invent a person.</dd>
            <dt>Added, changed or missing meaning</dt>
            <dd>A second reading looks for things the English says that she did not, or leaves out.</dd>
            <dt>Unclear audio</dt>
            <dd>Where her words were hard to make out, the line is marked rather than guessed.</dd>
          </dl>
        </section>
        <section>
          <h2>What it cannot catch</h2>
          <p>
            These checks compare text with text. If speech recognition mishears her, the Telugu text is already wrong, and a faithful translation of that wrong text will agree with it. Both texts match. Both are wrong.
          </p>
          <p>
            Say she said <span lang="te">యాభై</span> (fifty), the recogniser wrote <span lang="te">అరవై</span> (sixty), and the English says sixty. Every check above passes.
          </p>
          <p>
            So Tiffin never calls a translation verified or correct. Her original voice stays one tap away on every line, and the questions it suggests only come from lines that passed.
          </p>
        </section>
      </div>
    </>
  );
}
