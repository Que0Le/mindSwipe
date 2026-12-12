import { useRef, useState } from "react";
import { AUDIO_ACCEPT, IMAGE_ACCEPT, uploadAudio, uploadImage } from "../../api/media";
import { errText } from "../../errors";

type Kind = "audio" | "image";

const KINDS: Record<Kind, { label: string; accept: string; title: string; upload: (t: number, f: File) => Promise<string> }> = {
  audio: {
    label: "Add audio",
    accept: AUDIO_ACCEPT,
    title: ".mp3 or .m4a, up to 10 MB and 10 minutes. Students tap to play it.",
    upload: uploadAudio,
  },
  image: {
    label: "Add picture",
    accept: IMAGE_ACCEPT,
    title: ".jpg, .png or .webp. Big photos are made smaller before uploading.",
    upload: uploadImage,
  },
};

/** "Add audio" and "Add picture": upload a file and hand back the token for
 *  the text (`![name](media:id)`). The teacher never types an id. */
export default function AddMedia({ tenantId, onToken }: { tenantId: number; onToken: (token: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<Kind>("audio");
  const [busy, setBusy] = useState<Kind | null>(null);
  const [error, setError] = useState<string | null>(null);

  function open(k: Kind) {
    setKind(k);
    const el = input.current;
    if (!el) return;
    el.accept = KINDS[k].accept; // set now: the picker opens before React renders
    el.click();
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(kind);
    setError(null);
    try {
      onToken(await KINDS[kind].upload(tenantId, file));
    } catch (e) {
      setError(errText(e, "Upload failed."));
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <span className="cls-add-audio">
      {(Object.keys(KINDS) as Kind[]).map((k) => (
        <button
          key={k}
          type="button"
          className="btn-secondary btn-sm"
          disabled={busy !== null}
          title={KINDS[k].title}
          onClick={() => open(k)}
        >
          {busy === k ? "Uploading…" : KINDS[k].label}
        </button>
      ))}
      <input ref={input} type="file" hidden onChange={(e) => void pick(e.target.files?.[0])} />
      {error && <span className="form-error">{error}</span>}
    </span>
  );
}
