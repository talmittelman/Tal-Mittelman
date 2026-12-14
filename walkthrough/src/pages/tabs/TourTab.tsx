import { useEffect, useRef, useState } from "react";
import { AssistantPanel } from "../../assistant/AssistantPanel";
import { useEditor } from "../../editor/store";
import type { Plan, Room } from "../../data/plan";
import { uid, useApp } from "../../project/store";
import {
  PRO_FALLBACK,
  type FinishOption,
  type Project,
  type StageId,
} from "../../project/types";
import { go, query } from "../../router";
import { planToDrawing } from "../../project/convert";
import { TourView, type TourViewProps } from "../../tour/TourView";
import { defectMarkers } from "../../project/inspection";

/** A comment the professional pins while walking, saved on the project. */
export const proComment = (projectId: string, stage: StageId): NonNullable<TourViewProps["onComment"]> => (c) =>
  useApp.getState().update(projectId, (p) => ({
    ...p,
    comments: [...p.comments, { ...c, id: uid(), stage, author: "pro", authorName: useApp.getState().settings.pro.name || PRO_FALLBACK, createdAt: Date.now(), status: "open" }],
  }));

/** Show what the assistant just changed: new furniture in the Furniture stage, paint and floors from Finish on. */
export function useFollowChanges(project: Project, setStage: (f: (s: StageId) => StageId) => void) {
  const furn = project.drawing?.furniture;
  const looks = `${project.drawing?.wallPaint}|${project.drawing?.rooms.map((r) => r.floor).join()}`;
  const seen = useRef({ furn, looks });
  useEffect(() => {
    if (seen.current.furn !== furn && furn?.length) setStage(() => "furniture");
    else if (seen.current.looks !== looks) setStage((s) => (s === "structure" || s === "plaster" ? "finish" : s));
    seen.current = { furn, looks };
  }, [furn, looks]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function TourTab({
  project,
  plan,
  floorOf,
  wallColor,
}: {
  project: Project;
  plan: Plan;
  floorOf: (r: Room) => FinishOption | undefined;
  wallColor: string;
}) {
  const hasFurniture = plan.furniture.length > 0;
  const [stage, setStage] = useState<StageId>(
    hasFurniture ? "furniture" : "finish",
  );
  const q = query();
  const pinId = q.get("pin");
  const defectId = q.get("defect");
  // The assistant edits the drawing through the editor store, so open this project in it here too.
  const editable = project.source !== "demo";
  const [assistant, setAssistant] = useState(false);
  useEffect(() => {
    if (editable) useEditor.getState().open(project.id, project.drawing);
    setAssistant(editable && query().get("ai") != null);
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // The demo apartment stays clean: asking the assistant there makes an editable copy first.
  const ask = async () => {
    if (editable) return setAssistant(true);
    const copy = await useApp.getState().create({
      name: `${project.name} (editable copy)`,
      client: project.client,
      address: project.address,
      drawing: planToDrawing(project),
    });
    go(`/p/${copy.id}/tour?ai=1`);
  };
  useFollowChanges(project, setStage);
  useFurnitureKeys(editable);
  const focus =
    project.comments.find((c) => c.id === pinId) ??
    project.defects?.find((d) => d.id === defectId) ??
    null;

  if (!plan.walls.length) {
    return (
      <div className="grid h-full place-items-center p-8 text-center text-muted">
        <div>
          No walls in the plan yet.{" "}
          <a className="underline" href={`#/p/${project.id}/plan`}>
            Draw the plan
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full">
      <TourView
        plan={plan}
        title={project.name}
        stage={stage}
        stages={
          hasFurniture
            ? ["structure", "plaster", "finish", "furniture"]
            : ["structure", "plaster", "finish"]
        }
        onStage={setStage}
        floorOf={floorOf}
        wallColor={wallColor}
        pins={project.comments}
        markers={defectMarkers(project.defects ?? [])}
        toolbar={
          !assistant && (
            <button
              onClick={ask}
              title={editable ? undefined : "Opens a copy of the demo apartment so the demo itself stays clean"}
              className="flex items-center gap-1.5 rounded-[8px] bg-action px-3 py-2 text-sm font-bold text-on-action hover:bg-action-hover"
            >
              <span className="text-[11px] tracking-wide">AI</span>
              Change in words
            </button>
          )
        }
        focus={focus}
        onComment={proComment(project.id, stage)}
        editable={editable}
      />
      {assistant && (
        <AssistantPanel
          projectId={project.id}
          inTour
          onClose={() => setAssistant(false)}
        />
      )}
    </div>
  );
}

/** In the walk: Delete, R (turn) and Ctrl+Z / Ctrl+D for the picked piece of furniture. The plan page has its own keys. */
function useFurnitureKeys(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      const s = useEditor.getState();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        return e.shiftKey ? s.redo() : s.undo();
      }
      const f = s.plan.furniture?.find((x) => x.id && x.id === s.selectedId);
      if (!f?.id) return;
      if (e.key === "Delete" || e.key === "Backspace") return s.deleteSelected();
      if (e.key === "Escape") return s.select(null);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        return s.duplicateFurniture(f.id);
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === "r") s.rotateFurniture(f.id, e.shiftKey ? Math.PI / 2 : -Math.PI / 2);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on]);
}
