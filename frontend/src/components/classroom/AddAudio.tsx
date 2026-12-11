import { useRef, useState } from "react";
import { AUDIO_ACCEPT, uploadAudio } from "../../api/media";

/** "Add audio": uploads an .mp3 or .m4a and hands back the token for the
 *  text (`![name](media:id)`). The teacher never types an id. */
export default function AddAudio({ tenantId, onToken }: { tenantId: number; onToken: (token: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onToken(await uploadAudio(tenantId, file));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <span className="cls-add-audio">
      <button
        type="button"
        className="btn-ghost btn-sm"
        disabled={busy}
        title=".mp3 or .m4a, up to 10 MB and 10 minutes. Students tap to play it."
        onClick={() => input.current?.click()}
      >
        {busy ? "Uploading…" : "Add audio"}
      </button>
      <input
        ref={input}
        type="file"
        accept={AUDIO_ACCEPT}
        hidden
        onChange={(e) => void pick(e.target.files?.[0])}
      />
      {error && <span className="form-error">{error}</span>}
    </span>
  );
}
