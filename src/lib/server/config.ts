import path from "node:path";

/** Read at call time, so a changed environment (tests, kill switch) takes effect without a restart. */
export function config() {
  const env = process.env;
  return {
    sarvamKey: env.SARVAM_API_KEY ?? "",
    store: env.STORE === "cloud" ? ("cloud" as const) : ("local" as const),
    dataDir: env.TIFFIN_DATA_DIR || path.join(process.cwd(), ".data"),
    capCredits: numberOr(env.SPEND_CAP_CREDITS, 200),
    killSwitch: env.SPEND_KILL_SWITCH === "true",
    /** Who is spending, recorded on each ledger entry: "app", or an agent's letter in scripts. */
    actor: env.SPEND_ACTOR || "app",
    sarvamBaseUrl: env.SARVAM_BASE_URL || "https://api.sarvam.ai",
    limits: {
      listenPerVisitorPerHour: numberOr(env.LIMIT_LISTEN_PER_VISITOR_HOUR, 60),
      listenPerDay: numberOr(env.LIMIT_LISTEN_PER_DAY, 600),
      practicePerVisitorPerHour: numberOr(env.LIMIT_PRACTICE_PER_VISITOR_HOUR, 40),
      practicePerDay: numberOr(env.LIMIT_PRACTICE_PER_DAY, 1500),
      callPerVisitorPerHour: numberOr(env.LIMIT_CALL_PER_VISITOR_HOUR, 60),
      callPerDay: numberOr(env.LIMIT_CALL_PER_DAY, 1000),
      /**
       * Two readings of a photo cost a credit, far more than anything else a visitor can start. Judges in one office
       * share one address, so one visitor gets room for several people; the spending cap still bounds the total.
       */
      lettersPerVisitorPerHour: numberOr(env.LIMIT_LETTERS_PER_VISITOR_HOUR, 20),
      lettersPerDay: numberOr(env.LIMIT_LETTERS_PER_DAY, 100),
      /** One story is one recording of up to 3 minutes, a few credits at most. */
      storiesPerVisitorPerDay: numberOr(env.LIMIT_STORIES_PER_VISITOR_DAY, 20),
      storiesPerDay: numberOr(env.LIMIT_STORIES_PER_DAY, 100),
      /**
       * Talk together. A talk is two people for up to two hours, at most 60 turns; judges in one office share one address,
       * so these leave room for several talks at once. The spending cap still bounds the total.
       */
      talksPerVisitorPerDay: numberOr(env.LIMIT_TALKS_PER_VISITOR_DAY, 40),
      talksPerDay: numberOr(env.LIMIT_TALKS_PER_DAY, 300),
      talkTurnsPerVisitorPerHour: numberOr(env.LIMIT_TALK_TURNS_PER_VISITOR_HOUR, 400),
      talkTurnsPerDay: numberOr(env.LIMIT_TALK_TURNS_PER_DAY, 4000),
      /** Voice clips checked and consent lines read aloud. A person needs one or two of each. */
      talkVoicesPerVisitorPerHour: numberOr(env.LIMIT_TALK_VOICES_PER_VISITOR_HOUR, 60),
      talkVoicesPerDay: numberOr(env.LIMIT_TALK_VOICES_PER_DAY, 600),
      liveConcurrent: numberOr(env.LIMIT_LIVE_CONCURRENT, 6),
    },
    cloud: {
      project: env.GOOGLE_CLOUD_PROJECT ?? "",
      /** Firestore database id; empty means "(default)". The deployed project uses a named database. */
      firestoreDatabase: env.FIRESTORE_DATABASE ?? "",
      bucket: env.STORAGE_BUCKET ?? "",
      tasksLocation: env.TASKS_LOCATION ?? "",
      tasksQueue: env.TASKS_QUEUE ?? "",
      /** Public URL of POST /api/worker/story; also the audience of the identity token. */
      workerUrl: env.WORKER_URL ?? "",
      /** Service account Cloud Tasks signs as; the worker accepts only this identity. */
      tasksServiceAccount: env.TASKS_SERVICE_ACCOUNT ?? "",
    },
    /** Salt for hashing visitor addresses in rate limits. */
    visitorSalt: env.VISITOR_SALT || "tiffin-local",
  };
}

function numberOr(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return value !== undefined && value !== "" && Number.isFinite(n) ? n : fallback;
}
