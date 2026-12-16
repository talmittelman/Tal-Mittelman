// The plan assistant: describe the apartment or the change in plain Hebrew, and the drawing
// updates. Every change goes through the editor's history, so "Cancel" always brings it back.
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
  "4-room apartment with a balcony by the beach",
  "3-room apartment",
  "5-room apartment with a study",
];
// Furniture, the view and finishes work on any plan with rooms, drawn or generated.
const DECOR = [
  "Furnish the whole apartment",
  "Change the view to a beach",
  "Add a piano to the living room by the window",
  "Add 2 armchairs and a floor lamp",
  "Make the sofa green",
  "Oak floors in the bedrooms",
  "Paint the walls sage",
];
const EDIT = [
  "Make the living room 6 by 5",
  "Add a study 3 by 3",
  "Make the kitchen smaller",
];
const TRACED = ["Rename the living room to Lounge", "Ceiling height 2.8"];
const HELP_CHIP = "What can you do?";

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
          note = "The online assistant didn’t answer, so I used the built-in commands.";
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
        // A floor picked in words replaces the one picked in the Finishes tab for that room.
        if (res.floorsSet.length)
          useApp.getState().update(projectId, (p) => ({
            ...p,
            floors: Object.fromEntries(Object.entries(p.floors).filter(([id]) => !res.floorsSet.includes(id))),
          }));
        const lines = [...res.done, ...res.failed];
        // Claude's own words lead when it wrote some; the checked results always follow.
        reply = [reply, lines.join(" ")].filter(Boolean).join("\n");
      }
      setMsgs((m) => [
        ...m,
        {
          role: "assistant",
          text: [note, reply || "Nothing to change."].filter(Boolean).join("\n"),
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
  const ideas = !plan.walls.length
    ? [...START, HELP_CHIP]
    : [...DECOR, ...(plan.program ? EDIT : TRACED), HELP_CHIP];

  return (
    <section
      ref={win.ref}
      style={win.style}
      className={`fixed bottom-3 right-3 z-30 flex flex-col overflow-hidden rounded-control border border-ink bg-surface shadow-[0_12px_32px_-12px_#000] md:absolute md:bottom-4 md:right-4 ${min ? "w-60" : "h-[55dvh] w-[calc(100vw-1.5rem)] md:h-[min(560px,calc(100%-2rem))] md:w-[380px]"}`}
      dir="ltr"
      aria-label="Plan assistant"
    >
      {/* Title bar: drag to move the window, double-click to fold it. */}
      <header
        {...win.handle}
        onDoubleClick={(e) => !(e.target as HTMLElement).closest("button") && setMin((m) => !m)}
        title="Drag to move"
        className={`flex cursor-grab touch-none select-none items-center gap-2 px-3 py-2 active:cursor-grabbing ${min ? "" : "border-b border-line"}`}
      >
        <span
          className="grid size-7 place-items-center rounded-control bg-action text-sm font-bold text-on-action"
          aria-hidden
        >
          AI
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-semibold leading-tight">Plan assistant</div>
          <div
            className={`truncate text-xs text-muted ${min ? "hidden" : ""}`}
          >
            {online ? "Connected to Claude" : "Built-in commands: plan, furniture, view, floors, paint. Type “help”"}
          </div>
        </div>
        {win.moved && !min && (
          <button
            onClick={win.reset}
            className="rounded-control px-1.5 py-1 text-xs text-muted hover:bg-black/5"
            title="Back to the usual spot"
          >
            Reset position
          </button>
        )}
        <button
          onClick={() => setMin((m) => !m)}
          className="rounded-control px-2 py-1 text-muted hover:bg-black/5"
          aria-label={min ? "Open the assistant" : "Minimize the assistant"}
          aria-expanded={!min}
        >
          {min ? "▢" : "—"}
        </button>
        <button
          onClick={onClose}
          className="rounded-control px-2 py-1 text-muted hover:bg-black/5"
          aria-label="Close the assistant"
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
              <p className="leading-relaxed text-muted">
                {plan.walls.length
                  ? "Tell me what to change: rooms, furniture (“add a piano by the window”, “furnish the bedroom”), the view outside (“a beach”), floors or wall paint. Every change can be undone."
                  : "Describe the apartment and I’ll draw a first plan with walls, doors, windows and basic furniture. Then change it in words or by hand: rooms, furniture, the view outside, floors and paint."}
              </p>
            )}
            {msgs.map((m, i) => (
              <div
                key={i}
                data-role={m.role}
                className={
                  m.role === "user"
                    ? "ms-8 rounded-control bg-ink px-3 py-2 text-surface"
                    : "me-4 whitespace-pre-line leading-relaxed"
                }
              >
                {m.text}
              </div>
            ))}
            {busy && <div className="text-muted">Working…</div>}
            {lastChanged && !busy && (
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => (
                    useEditor.getState().undo(),
                    setMsgs((m) => [
                      ...m,
                      { role: "assistant", text: "Undid the last change." },
                    ])
                  )}
                  className="rounded-control px-3 py-1.5 text-sm ring-1 ring-inset ring-line hover:bg-black/[0.04]"
                >
                  Undo change
                </button>
                {!inTour && (
                  <a
                    href={`#/p/${projectId}/tour`}
                    className="rounded-control bg-ink px-3 py-1.5 text-sm text-surface"
                  >
                    Open the 3D walkthrough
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
                className="shrink-0 rounded-control bg-black/[0.05] px-2.5 py-1.5 text-xs hover:bg-black/[0.09] disabled:opacity-40"
              >
                {s}
              </button>
            ))}
          </div>
          <form
            className="flex gap-2 border-t border-line p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            onSubmit={(e) => {
              e.preventDefault();
              send(text);
            }}
          >
            <label className="sr-only" htmlFor="assistant-input">
              What to draw or change
            </label>
            <input
              id="assistant-input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                plan.walls.length
                  ? "For example: add a red armchair by the window"
                  : "For example: 4-room apartment with a balcony"
              }
              className="min-w-0 flex-1 rounded-control bg-surface px-3 py-2 text-sm outline-none ring-1 ring-line focus:ring-2 focus:ring-focus"
              autoComplete="off"
            />
            <button
              disabled={busy || !text.trim()}
              className="rounded-control bg-action px-4 py-2 text-sm font-semibold text-on-action hover:bg-action-hover disabled:opacity-40"
            >
              Send
            </button>
          </form>
        </>
      )}
    </section>
  );
}
