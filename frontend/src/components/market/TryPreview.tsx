import { useCallback, useState } from "react";
import type { PartFeedback } from "../../types";
import { checkPreview, getListing } from "../../api";
import QuestionPlayer from "../classroom/QuestionPlayer";
import { Unavailable } from "../classroom/BackBar";
import { errText } from "../../errors";
import { useLoad } from "../useLoad";

// /market/<id>/try: the listing's preview questions.
export default function TryPreview({ id, onBack }: { id: number; onBack: () => void }) {
  const loaded = useLoad(() => getListing(id).catch(() => null), [id]);
  const [feedback, setFeedback] = useState<Record<number, PartFeedback>>({});
  const onCheck = useCallback(
    async (answers: Parameters<typeof checkPreview>[1]) => {
      try {
        const fb = await checkPreview(id, answers);
        setFeedback((cur) => {
          const next = { ...cur };
          for (const f of fb) next[f.partId] = f;
          return next;
        });
      } catch (e) {
        throw new Error(errText(e, "Could not check. Try again."));
      }
    },
    [id]
  );
  const l = loaded.data;
  if (l === undefined) return <div className="splash">Loading…</div>;
  if (l === null || l.preview.length === 0)
    return <Unavailable backLabel="← Listing" onBack={onBack} message="There is nothing to try for this listing." />;
  return (
    <QuestionPlayer
      title={l.title}
      sub={`Preview: ${l.preview.length} of ${l.questions} questions · by ${l.author}`}
      questions={l.preview}
      totalPoints={l.previewPoints}
      feedback={feedback}
      summaryNote={<p className="cls-muted">That was the preview. The full list has {l.questions} questions.</p>}
      onCheck={onCheck}
      onClose={onBack}
      backLabel="← Listing"
      closeLabel="Back to the listing"
    />
  );
}
