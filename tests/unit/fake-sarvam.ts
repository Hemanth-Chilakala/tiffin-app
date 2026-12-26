import { jsonResponse } from "./helpers";

/** A hand-made Sarvam for the story worker: answers by path and counts every call. */
export interface FakeOptions {
  /** Batch status answers, in order; the last one repeats. */
  states?: string[];
  /** Makes a chat call fail the way fetch does when its timeout fires. */
  hangChat?: boolean;
  onStatus?: () => void | Promise<void>;
}

export const STORY_WORDS = [
  { text: "మా", start: 0.0, end: 0.3 }, { text: "నాన్నగారు", start: 0.35, end: 1.0 }, { text: "40", start: 1.05, end: 1.5 },
  { text: "రూపాయలకి", start: 1.55, end: 2.2 }, { text: "సైకిల్", start: 2.25, end: 2.8 }, { text: "కొన్నారు.", start: 2.85, end: 3.5 },
  { text: "ఒక", start: 4.6, end: 4.8 }, { text: "సంవత్సరం", start: 4.85, end: 5.5 }, { text: "పెద్ద", start: 5.55, end: 5.9 },
  { text: "వరద", start: 5.95, end: 6.4 }, { text: "వచ్చింది.", start: 6.45, end: 7.2 },
];

export function fakeSarvam(options: FakeOptions = {}) {
  const calls: string[] = [];
  let status = 0;
  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const key = `${init?.method ?? "GET"} ${url.host === "sarvam.test" ? url.pathname : url.host}`;
    calls.push(key);
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    switch (true) {
      case key === "POST /speech-to-text/job/v1":
        return jsonResponse({ job_id: "job-1", storage_container_type: "AWS", job_parameters: {}, job_state: "Accepted" }, 202);
      case key === "POST /speech-to-text/job/v1/upload-files":
        return jsonResponse({ job_id: "job-1", job_state: "Accepted", storage_container_type: "AWS", upload_urls: { [body.files[0]]: { file_url: "https://upload.test/put" } } });
      case key === "PUT upload.test":
        return new Response(null, { status: 200 });
      case key === "POST /speech-to-text/job/v1/job-1/start":
        return jsonResponse({ job_state: "Pending", created_at: "", updated_at: "", job_id: "job-1", storage_container_type: "AWS" });
      case key === "GET /speech-to-text/job/v1/job-1/status": {
        await options.onStatus?.();
        const states = options.states ?? ["Completed"];
        const state = states[Math.min(status++, states.length - 1)]!;
        return jsonResponse({ job_state: state, created_at: "", updated_at: "", job_id: "job-1", storage_container_type: "AWS", job_details: [{ outputs: [{ file_name: "0.json" }], state }] });
      }
      case key === "POST /speech-to-text/job/v1/download-files":
        return jsonResponse({ job_id: "job-1", job_state: "Completed", storage_container_type: "AWS", download_urls: { "0.json": { file_url: "https://download.test/0.json" } } });
      case key === "GET download.test":
        return jsonResponse({ transcript: STORY_WORDS.map((w) => w.text).join(" "), words: STORY_WORDS });
      case key === "POST /v2/chat/completions": {
        if (options.hangChat) {
          throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
        }
        const name = body.response_format.json_schema.name as string;
        const content = name === "story_translation"
          ? { s1: "My father bought a bicycle for 40 rupees.", s2: "One year a big flood came.", title: "The flood" }
          : {
              q1_segment: "s2", q1_te: "అమ్మమ్మ, ఆ వరద ఎప్పుడు వచ్చింది?", q1_en: "Ammamma, when did that flood come?", q1_roman: "Ammamma, aa varada eppudu vachchindi?", q1_detail: "పెద్ద వరద", q1_why: "She did not say when.",
              q2_segment: "s1", q2_te: "ఆ సైకిల్ ఎలా ఉండేది?", q2_en: "What did that bicycle look like?", q2_roman: "Aa saikil ela undedi?", q2_detail: "సైకిల్", q2_why: "She did not describe it.",
              q3_segment: "s1", q3_te: "మీ ధైర్యం గొప్పది", q3_en: "Your courage is great", q3_roman: "", q3_detail: "", q3_why: "x",
              q4_segment: "s9", q4_te: "x?", q4_en: "x?", q4_roman: "", q4_detail: "", q4_why: "x",
              q5_segment: "s9", q5_te: "x?", q5_en: "x?", q5_roman: "", q5_detail: "", q5_why: "x",
              ...Object.fromEntries([6, 7, 8].flatMap((n) => [["segment", "s9"], ["te", "x?"], ["en", "x?"], ["roman", ""], ["detail", ""], ["why", "x"]].map(([k, v]) => [`q${n}_${k}`, v]))),
            };
        return jsonResponse({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: "stop" }], usage: { prompt_tokens: 300, completion_tokens: 200 } });
      }
      case key === "POST /v2/systemone": {
        // Every check passes except respect and gloss, which must be high to pass.
        const answers = Object.fromEntries(Object.keys(body.questions).map((k) => [k, { type: "noul", noul: /respect|gloss/.test(k) ? 0.9 : 0.05 }]));
        return jsonResponse({ answers, usage: { input_tokens: 400 } });
      }
      case key === "POST /transliterate":
        return jsonResponse({ request_id: null, transliterated_text: "Ammamma, aa varada eppudu vachchindi?", source_language_code: "te-IN" });
      case key === "POST /text-to-speech":
        return jsonResponse({ request_id: null, audios: [Buffer.from("RIFF0000WAVE").toString("base64")] });
      default:
        return jsonResponse({ error: { code: "not_found_error" } }, 404);
    }
  };
  return { fetch, calls, count: (k: string) => calls.filter((c) => c === k).length };
}

/** A real WAV header around silence, so the audio checks accept it. */
export function silentWav(seconds: number, rate = 16000): Uint8Array {
  const data = rate * 2 * seconds;
  const b = Buffer.alloc(44 + data);
  b.write("RIFF", 0); b.writeUInt32LE(36 + data, 4); b.write("WAVE", 8); b.write("fmt ", 12); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(data, 40);
  return new Uint8Array(b);
}
