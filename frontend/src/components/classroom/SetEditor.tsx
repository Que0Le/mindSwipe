import { useEffect, useRef, useState } from "react";
import type { SetDraft, Visibility } from "../../types";
import { getSet, getSetQuestions, saveSet } from "../../api";
import { importTex, type ImportResult } from "../../texImport";
import type { ClassCtx } from "./Classroom";
import AssignDialog from "./AssignDialog";
import EditTips from "./EditTips";
import ShareDialog, { ShareButton } from "./ShareDialog";
import TagsInput from "./TagsInput";
import { EXAMPLE_TEX } from "./exampleTex";
import QuestionsForm, { draftProblem, missingAnswers } from "./QuestionsForm";
import { copyText, plural, useUnsavedWarning } from "./format";
import { errText } from "../../errors";
import { useLoad } from "../useLoad";
import { ask } from "../Ask";

interface Props {
  ctx: ClassCtx;
  setId: number | null;
  groupId: number | null;
}

/** The library editor: a list's questions with parts, live preview, LaTeX import. */
export default function SetEditor({ ctx, setId, groupId }: Props) {
  const { go, tenantId } = ctx;
  const [draft, setDraft] = useState<SetDraft | null>(setId == null ? { title: "", folder: "", description: "", tags: [], subject: onlySubject(ctx), questions: [] } : null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assignId, setAssignId] = useState<number | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [visibility, setVis] = useState<Visibility>("private");
  const [sharing, setSharing] = useState(false);

  const saved = useLoad(
    setId == null
      ? null
      : async (): Promise<SetDraft> => {
          const [s, questions] = await Promise.all([getSet(setId), getSetQuestions(setId)]);
          if (!s || !s.mine) throw new Error("Only your own lists can be edited. Copy a template to your library first.");
          setVis(s.visibility);
          return { id: s.id, title: s.title, folder: s.folder ?? "", description: s.description ?? "", tags: s.tags, subject: s.subject ?? "", questions };
        },
    [setId],
    "Could not load the list."
  );
  useEffect(() => {
    if (!saved.data) return;
    setDraft(saved.data);
    go({ page: "set", setId, groupId, title: saved.data.title }, true); // the saved title in the URL
  }, [saved.data]); // eslint-disable-line react-hooks/exhaustive-deps

  useUnsavedWarning(dirty);

  if (saved.error && !draft) return <p className="form-error">{saved.error}</p>;
  if (!draft) return <p className="sec-empty">Loading…</p>;
  const missing = missingAnswers(draft.questions);

  const update = (fn: (d: SetDraft) => SetDraft) => {
    setDraft((d) => (d ? fn(d) : d));
    setDirty(true);
  };

  async function save(thenAssign = false) {
    if (!draft) return;
    const problem = draftProblem(draft);
    setError(problem);
    if (problem) return;
    setSaving(true);
    try {
      const id = await saveSet(tenantId, draft);
      setDirty(false);
      setDraft({ ...draft, id, questions: await getSetQuestions(id) });
      if (thenAssign) setAssignId(id);
      else go({ page: "library", groupId }, draft.id == null);
    } catch (e) {
      setError(errText(e, "Could not save."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="cls-page cls-editor">
      <div className="cls-edhead">
        <input
          className="cls-title-input"
          value={draft.title}
          placeholder={draft.id ? "Title" : "New exercise list: title"}
          aria-label="Title"
          autoFocus={draft.id == null}
          onChange={(e) => update((d) => ({ ...d, title: e.target.value }))}
        />
      </div>
      <div className="cls-edmeta">
        <SubjectField ctx={ctx} value={draft.subject} onChange={(subject) => update((d) => ({ ...d, subject }))} />
        <input
          className="cls-edfolder"
          value={draft.folder}
          placeholder="Folder (topic)"
          aria-label="Folder (topic)"
          onChange={(e) => update((d) => ({ ...d, folder: e.target.value }))}
        />
        <TagsInput tags={draft.tags} onChange={(tags) => update((d) => ({ ...d, tags }))} />
        <span className="cls-edtools">
          <button className="btn-secondary btn-sm" onClick={() => setShowImport((v) => !v)}>
            {showImport ? "Hide import" : "Import LaTeX"}
          </button>
          <EditTips />
          <ShareButton setId={draft.id ?? null} visibility={visibility} onClick={() => setSharing(true)} />
        </span>
      </div>
      <textarea
        className="cls-ednote"
        rows={Math.min(8, Math.max(2, draft.description.split("\n").length))}
        value={draft.description}
        placeholder={
          visibility === "private"
            ? "Note, only you see it: where it comes from, what to watch for, ideas for next time …"
            : "Description, shown with the shared list: what it practises, for whom …"
        }
        aria-label={visibility === "private" ? "Note (only you see this)" : "Description (shown with the shared list)"}
        onChange={(e) => update((d) => ({ ...d, description: e.target.value }))}
      />

      {showImport && (
        <ImportPanel
          onImport={(r) => {
            update((d) => ({
              ...d,
              title: d.title || r.title || "",
              questions: [
                ...d.questions.filter((q) => q.text || q.parts.some((p) => p.prompt || p.key.value)),
                ...r.questions.map((q) => ({
                  text: q.text,
                  topic: d.folder,
                  parts: q.parts.map((p) => ({
                    prompt: p.prompt,
                    answerType: p.answerType,
                    choices: p.choices,
                    key: p.key,
                    solution: p.solution,
                    points: p.points,
                  })),
                })),
              ],
            }));
            setShowImport(false);
          }}
        />
      )}

      <QuestionsForm
        questions={draft.questions}
        topic={draft.folder}
        tenantId={tenantId}
        onChange={(fn) => update((d) => ({ ...d, questions: fn(d.questions) }))}
      />

      {missing.length > 0 && (
        <p className="cls-notice">
          {missing.join(", ")} still need{missing.length === 1 ? "s" : ""} an answer. You can save now, but not assign yet.
        </p>
      )}
      {error && <p className="form-error">{error}</p>}
      <div className="author-actions cls-sticky">
        <button className="btn-primary" disabled={saving} onClick={() => save(false)}>
          {saving ? "Saving…" : "Save"}
        </button>
        {ctx.groups.length > 0 && (
          <button className="btn-secondary" disabled={saving || missing.length > 0} onClick={() => save(true)}>
            Save and hand out
          </button>
        )}
        <button
          className="btn-secondary"
          onClick={async () => {
            if (!dirty || (await ask({ title: "Leave without saving?", message: "Your changes are lost.", confirm: "Leave", danger: true }))) go({ page: "library", groupId });
          }}
        >
          Cancel
        </button>
      </div>

      {sharing && draft.id != null && (
        <ShareDialog
          setId={draft.id}
          title={draft.title}
          visibility={visibility}
          note={draft.description}
          unsaved={dirty}
          onChanged={(v) => setVis(v)}
          onClose={() => setSharing(false)}
        />
      )}

      {assignId != null && (
        <AssignDialog
          ctx={ctx}
          setId={assignId}
          groupId={null}
          initial={groupId != null ? [groupId] : undefined}
          onClose={() => setAssignId(null)}
          onDone={(ids) => go(ids.length === 1 ? { page: "group", groupId: ids[0] } : { page: "library", groupId: null })}
        />
      )}
    </div>
  );
}

/** Every subject I teach, in any of my classes, in my order. */
function mySubjects(ctx: ClassCtx): string[] {
  return [...new Set(ctx.groups.flatMap((g) => g.subjects))];
}
/** A new list's subject: mine, if I teach just one. */
function onlySubject(ctx: ClassCtx): string {
  const s = mySubjects(ctx);
  return s.length === 1 ? s[0] : "";
}

/** The list's subject: one of mine, or (typed) any other. */
function SubjectField({ ctx, value, onChange }: { ctx: ClassCtx; value: string; onChange: (s: string) => void }) {
  const options = mySubjects(ctx);
  if (value && !options.includes(value)) options.push(value);
  return (
    <select className="cls-edsubject" value={value} aria-label="Subject" onChange={(e) => onChange(e.target.value)}>
      <option value="">Subject …</option>
      {options.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
  );
}

/** Paste or drop a .tex file, see what will be imported and what was not readable. */
function ImportPanel({ onImport }: { onImport: (r: ImportResult) => void }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [over, setOver] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const read = (src: string) => {
    setText(src);
    setResult(src.trim() ? importTex(src) : null);
  };
  const readFile = (f: File | undefined) => {
    if (!f) return;
    if (f.size > 1_000_000) {
      setResult({ format: "none", title: null, questions: [], issues: [{ line: 1, level: "error", message: "That file is too large for a worksheet." }] });
      return;
    }
    f.text().then(read);
  };

  const parts = result?.questions.reduce((n, q) => n + q.parts.length, 0) ?? 0;

  return (
    <div
      className={`cls-box cls-import ${over ? "over" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        readFile(e.dataTransfer.files?.[0]);
      }}
    >
      <div className="cls-row">
        <strong>Import from LaTeX</strong>
        <span className="cls-muted">
          <a href="/latex/mindswipe.sty" download>
            mindswipe.sty
          </a>{" "}
          ·{" "}
          <a href="/latex/beispiel.tex" download>
            example
          </a>{" "}
          ·{" "}
          <button
            className="link"
            onClick={() => void copyText(EXAMPLE_TEX).then(setCopied)}
          >
            {copied ? "example copied ✓" : "copy an example"}
          </button>{" "}
          ·{" "}
          <button className="link" onClick={() => read(EXAMPLE_TEX)}>
            try it here
          </button>{" "}
          · the <code>exam</code> class works too
        </span>
      </div>
      <textarea
        rows={6}
        className="cls-tex"
        value={text}
        spellCheck={false}
        placeholder={"Paste the .tex source here, or drop the file.\n\n\\aufgabe{A phone plan costs 5\\,€ a month and 0.10\\,€ a minute.}\n\\teil{Cost of 30 minutes in €?}   \\loesung{8}"}
        onChange={(e) => read(e.target.value)}
      />
      <div className="cls-row">
        <span>
          <input ref={fileRef} type="file" accept=".tex,text/x-tex,text/plain" hidden onChange={(e) => readFile(e.target.files?.[0])} />
          <button className="btn-secondary btn-sm" onClick={() => fileRef.current?.click()}>
            Choose file…
          </button>
        </span>
        {result && result.questions.length > 0 && (
          <button className="btn-primary btn-sm" onClick={() => onImport(result)}>
            Add {plural(result.questions.length, "question")} ({plural(parts, "part")})
          </button>
        )}
      </div>
      {result && (
        <ul className="cls-issues">
          {result.format !== "none" && (
            <li className="info">
              Read as {result.format === "exam" ? "an exam-class sheet" : "a mindSwipe sheet"}: {plural(result.questions.length, "question")}
              {result.title ? `, title “${result.title}”` : ""}.
            </li>
          )}
          {result.issues.map((i, n) => (
            <li key={n} className={i.level}>
              Line {i.line}: {i.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
