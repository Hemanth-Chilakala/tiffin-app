"use client";

import { useEffect, useState } from "react";
import { elderLink, savedTalk, tokenFromHash, useJoin, useTalk } from "@/lib/client/talk";
import { ElderJoin, ElderTalk } from "./ElderTalk";
import { YoungTalk } from "./YoungTalk";

/** The part of the address after "#", read once the page is in the browser. Undefined until then. */
function useHashToken(): string | null | undefined {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => setToken(tokenFromHash(window.location.hash)), []);
  return token;
}

/** What the elder finds in WhatsApp, in Telugu, with the English beside it so the sender knows what they are sending. */
const message = (elder: string, url: string) => `${elder}, రండి, కాసేపు మాట్లాడుకుందాం. ఈ లింక్ నొక్కండి.\n(Come, let's talk for a while. Tap this link.)\n${url}`;

export function YoungRoom({ talkId }: { talkId: string }) {
  const token = useHashToken();
  const phone = useTalk({ talkId, token: token ?? null });
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const talk = savedTalk();
    setUrl(talk?.talkId === talkId ? elderLink(window.location.origin, talk) : null);
  }, [talkId]);
  const elder = phone.state?.elder.te;
  return (
    <YoungTalk
      phone={token === null ? { ...phone, connection: "invalid" } : phone}
      invite={url && elder ? { url, whatsapp: `https://wa.me/?text=${encodeURIComponent(message(elder, url))}` } : null}
    />
  );
}

export function ElderRoom({ talkId }: { talkId: string }) {
  const invite = useHashToken();
  // Nothing is looked up until the address has been read, or a good link would first be called broken.
  if (invite === undefined) return <ElderJoin phone={{ status: "looking", names: null, join: () => {} }} />;
  return <Joining talkId={talkId} invite={invite} />;
}

function Joining({ talkId, invite }: { talkId: string; invite: string | null }) {
  const j = useJoin({ talkId, invite });
  if (j.token) return <Joined talkId={talkId} token={j.token} />;
  return <ElderJoin phone={{ ...j, join: j.status === "offline" ? j.retry : j.join }} />;
}

function Joined({ talkId, token }: { talkId: string; token: string }) {
  return <ElderTalk phone={useTalk({ talkId, token })} />;
}
