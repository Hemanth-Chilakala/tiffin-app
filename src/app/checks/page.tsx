import { NumberCheck } from "@/components/checks/NumberCheck";
import { Scene } from "@/components/Scene";
import styles from "./checks.module.css";

export const metadata = {
  title: "How Tiffin checks translations - Tiffin",
  description: "Change a number in the English and watch the line get flagged. What we measured, and what the check cannot catch.",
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

      <section className={styles.proof} data-theme="pea" aria-labelledby="proof-title">
        <h2 id="proof-title">We planted mistakes to see what gets through.</h2>
        <dl>
          <div>
            <dt>24 of 24</dt>
            <dd>wrong English meanings caught, and none of the 12 right ones flagged</dd>
          </div>
          <div>
            <dt>27 of 28</dt>
            <dd>wrong Telugu versions of your news caught, and none of the 12 right ones flagged</dd>
          </div>
          <div>
            <dt>40 of 42</dt>
            <dd>lines about ordinary days, losses and illness met with the right kind of answer</dd>
          </div>
        </dl>
        <p>
          We wrote these small sets ourselves, and no real grandparent has tested Tiffin yet. Real speech will be harder.{" "}
          <a href="https://github.com/Hemanth-Chilakala/tiffin-app/tree/main/eval">See the methods and published results.</a>
        </p>
      </section>

      <div className={styles.rest} data-theme="milk">
        <section>
          <h2>What gets compared</h2>
          <dl className={styles.list}>
            <dt>Numbers</dt>
            <dd>Ages, prices, years and counts must appear in both, whether written as words or digits.</dd>
            <dt>Names</dt>
            <dd>Names in the English are looked for in her words too, to catch a person she never mentioned. One at the very start of a sentence can slip through.</dd>
            <dt>Added, changed or missing meaning</dt>
            <dd>A second reading looks for things the English says that she did not, or leaves out.</dd>
            <dt>Unclear audio</dt>
            <dd>When only a word or so came through, Tiffin says it could not hear well instead of guessing.</dd>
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
            So Tiffin never calls a translation verified or correct. Her original voice stays one tap away on every line, and no question builds on a line that did not pass. During a call, the suggestion is then to ask her to say it again.
          </p>
        </section>
      </div>
    </>
  );
}
