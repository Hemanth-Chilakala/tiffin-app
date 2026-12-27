/** The only way the app reaches Sarvam. Every function here reserves and settles through the spend ledger. */
export { transcribeClip, REST_MAX_SECONDS, type Transcript, type Word } from "./stt";
export { createBatchJob, uploadBatchAudio, startBatchJob, batchStatus, finishBatch, abandonBatch, type BatchJob } from "./batch";
export { chatJson, type ChatMessage } from "./chat";
export { decide, IncompleteAnswers, probability, type PrismAnswers, type PrismQuestion } from "./prism";
export { romanise } from "./transliterate";
export { translate, type TranslateInput } from "./translate";
export { speak, SLOW_PACE } from "./tts";
export { speakAs, CLONE_MAX_CHARS } from "./clone";
export { getLedger, setLedger, BusyError, SarvamError, AmbiguousCallError } from "./client";
export { asBackground } from "./chat-pace";
export { readPage, type PageBlock, type PageText } from "./document";
