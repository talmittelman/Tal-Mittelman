// The plan assistant: describe the apartment or the change in plain Hebrew, and the drawing
// updates. Every change goes through the editor's history, so "ביטול" always brings it back.
import { useEffect, useRef, useState } from "react";
import { useEditor } from "../editor/store";
import { useApp } from "../project/store";
import { readCommand } from "./local";
import { useFloating } from "./drag";
import { applyOps, type Op } from "./ops";
import { askClaude, type Turn } from "./remote";

interface Msg extends Turn {
  /** The drawing changed with this answer, so it can be undone. */
  changed?: boolean;
}

const START = [
  "דירת 3 חדרים",
  "דירת 4 חדרים עם מרפסת",
  "דירת 5 חדרים עם חדר עבודה",
];
const EDIT = [
  "הגדל את הסלון ל-6 על 5",
  "הוסף חדר עבודה 3 על 3",
  "הוסף מרפסת",
  "הקטן את המטבח",
  "גובה תקרה 3",
];
const TRACED = ["שנה את השם של הסלון לחדר מגורים", "גובה תקרה 2.8"];

export function AssistantPanel({
  projectId,
  onClose,
  initial,
  inTour,
}: {
  projectId: string;
  onClose: () => void;
  initial?: string;
  inTour?: boolean;
}) {
  const plan = useEditor((s) => s.plan);
  const cfg = useApp((s) => s.settings.assistant);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const sentInitial = useRef(false);
  const online = !!cfg?.url;
  const [min, setMin] = useState(false);
  const win = useFloating();
  useEffect(() => win.settle(), [min]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    list.current?.scrollTo({
      top: list.current.scrollHeight,
      behavior: "smooth",
    });
  }, [msgs, busy]);

  const send = async (raw: string) => {
    const q = raw.trim();
    if (!q || busy) return;
    setText("");
    setMsgs((m) => [...m, { role: "user", text: q }]);
    setBusy(true);
    const before = useEditor.getState().plan;
    let ops: Op[] = [];
    let reply = "";
    let note = "";
    try {
      if (online) {
        try {
          const r = await askClaude(cfg!, q, before, msgs);
          ops = r.ops;
          reply = r.reply;
        } catch {
          note = "העוזר המקוון לא ענה, אז עניתי עם הפקודות המובנות.";
          const r = readCommand(q);
          ops = r.ops;
          reply = r.help ?? "";
        }
      } else {
        const r = readCommand(q);
        ops = r.ops;
        reply = r.help ?? "";
      }
      let changed = false;
      if (ops.length) {
        const res = applyOps(before, ops);
        if (res.drawing !== before) {
          useEditor.getState().commit(() => res.drawing);
          changed = true;
        }
        const lines = [...res.done, ...res.failed];
        // Claude's own words lead when it wrote some; the checked results always follow.
        reply = [reply, lines.join(" ")].filter(Boolean).join("\n");
      }
      setMsgs((m) => [
        ...m,
        {
          role: "assistant",
          text: [note, reply || "לא היה מה לשנות."].filter(Boolean).join("\n"),
          changed,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  // Wait until the editor holds this project, or the first plan would land in the previous one.
  const ready = useEditor((s) => s.projectId === projectId);
  useEffect(() => {
    if (ready && initial && !sentInitial.current) {
      sentInitial.current = true;
      send(initial);
    }
  }, [initial, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const lastChanged = [...msgs]
    .reverse()
    .find((m) => m.role === "assistant")?.changed;
  const ideas = !plan.walls.length ? START : plan.program ? EDIT : TRACED;

  return (
    <section
      ref={win.ref}
      style={win.style}
      className={`fixed bottom-3 left-3 z-30 flex flex-col overflow-hidden rounded-tool border border-graphite bg-sheet shadow-[0_12px_32px_-12px_#000] md:absolute md:bottom-4 md:left-4 ${min ? "w-60" : "h-[55dvh] w-[calc(100vw-1.5rem)] md:h-[min(560px,calc(100%-2rem))] md:w-[380px]"}`}
      dir="rtl"
      aria-label="עוזר התוכנית"
    >
      {/* Title bar: drag to move the window, double-click to fold it. */}
      <header
        {...win.handle}
        onDoubleClick={(e) => !(e.target as HTMLElement).closest("button") && setMin((m) => !m)}
        title="גררו כדי להזיז"
        className={`flex cursor-grab touch-none select-none items-center gap-2 px-3 py-2 active:cursor-grabbing ${min ? "" : "border-b border-rule"}`}
      >
        <span
          className="grid size-7 place-items-center rounded-tool bg-survey text-sm font-bold text-graphite"
          aria-hidden
        >
          AI
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-semibold leading-tight">עוזר התוכנית</div>
          <div
            className={`truncate text-xs text-pencil ${min ? "hidden" : ""}`}
          >
            {online ? "מחובר ל-Claude" : "פקודות בעברית. לחיבור Claude: הגדרות"}
          </div>
        </div>
        {win.moved && !min && (
          <button
            onClick={win.reset}
            className="rounded-tool px-1.5 py-1 text-xs text-pencil hover:bg-black/5"
            title="החזרה למקום הרגיל"
          >
            למקום
          </button>
        )}
        <button
          onClick={() => setMin((m) => !m)}
          className="rounded-tool px-2 py-1 text-pencil hover:bg-black/5"
          aria-label={min ? "פתיחת העוזר" : "מזעור העוזר"}
          aria-expanded={!min}
        >
          {min ? "▢" : "—"}
        </button>
        <button
          onClick={onClose}
          className="rounded-tool px-2 py-1 text-pencil hover:bg-black/5"
          aria-label="סגירת העוזר"
        >
          ✕
        </button>
      </header>
      {!min && (
        <>
          <div
            ref={list}
            className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm"
          >
            {!msgs.length && (
              <p className="leading-relaxed text-pencil">
                {plan.walls.length
                  ? "כתבו מה לשנות בתוכנית, ואני אעדכן את השרטוט. אפשר לבטל כל שינוי."
                  : "תארו את הדירה, ואני אשרטט תוכנית ראשונה עם קירות, דלתות, חלונות וריהוט בסיסי. אחר כך אפשר לשנות במילים או ביד."}
              </p>
            )}
            {msgs.map((m, i) => (
              <div
                key={i}
                data-role={m.role}
                className={
                  m.role === "user"
                    ? "ms-8 rounded-tool bg-graphite px-3 py-2 text-sheet"
                    : "me-4 whitespace-pre-line leading-relaxed"
                }
              >
                {m.text}
              </div>
            ))}
            {busy && <div className="text-pencil">משרטט…</div>}
            {lastChanged && !busy && (
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => (
                    useEditor.getState().undo(),
                    setMsgs((m) => [
                      ...m,
                      { role: "assistant", text: "ביטלתי את השינוי האחרון." },
                    ])
                  )}
                  className="rounded-tool px-3 py-1.5 text-sm ring-1 ring-inset ring-rule hover:bg-black/[0.04]"
                >
                  ביטול השינוי
                </button>
                {!inTour && (
                  <a
                    href={`#/p/${projectId}/tour`}
                    className="rounded-tool bg-graphite px-3 py-1.5 text-sm text-sheet"
                  >
                    לסיור בתלת-ממד
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="flex gap-1.5 overflow-x-auto px-4 pb-2">
            {ideas.map((s) => (
              <button
                key={s}
                onClick={() => send(s)}
                disabled={busy}
                className="shrink-0 rounded-tool bg-black/[0.05] px-2.5 py-1.5 text-xs hover:bg-black/[0.09] disabled:opacity-40"
              >
                {s}
              </button>
            ))}
          </div>
          <form
            className="flex gap-2 border-t border-rule p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            onSubmit={(e) => {
              e.preventDefault();
              send(text);
            }}
          >
            <label className="sr-only" htmlFor="assistant-input">
              מה לשרטט או לשנות
            </label>
            <input
              id="assistant-input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                plan.walls.length
                  ? "למשל: הגדל את חדר הילדים ב-1 מטר"
                  : "למשל: דירת 4 חדרים עם מרפסת"
              }
              className="min-w-0 flex-1 rounded-tool bg-sheet px-3 py-2 text-sm outline-none ring-1 ring-rule focus:ring-2 focus:ring-ink"
              autoComplete="off"
            />
            <button
              disabled={busy || !text.trim()}
              className="rounded-tool bg-survey px-4 py-2 text-sm font-semibold text-graphite hover:bg-survey-deep disabled:opacity-40"
            >
              שליחה
            </button>
          </form>
        </>
      )}
    </section>
  );
}
