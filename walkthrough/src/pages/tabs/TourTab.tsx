import { useEffect, useState } from "react";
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
import { query } from "../../router";
import { TourView } from "../../tour/TourView";
import { defectMarkers } from "../../project/inspection";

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
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const focus =
    project.comments.find((c) => c.id === pinId) ??
    project.defects?.find((d) => d.id === defectId) ??
    null;

  if (!plan.walls.length) {
    return (
      <div className="grid h-full place-items-center p-8 text-center text-black/60">
        <div>
          עוד אין קירות בתוכנית.{" "}
          <a className="underline" href={`#/p/${project.id}/plan`}>
            לשרטוט התוכנית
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
          editable &&
          !assistant && (
            <button
              onClick={() => setAssistant(true)}
              className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-survey px-3 py-1.5 text-sm font-semibold text-graphite shadow-lg hover:bg-survey-deep"
            >
              <span className="rounded-[3px] bg-graphite px-1 text-[10px] font-bold leading-4 text-survey">
                AI
              </span>
              שינוי במילים
            </button>
          )
        }
        focus={focus}
        onComment={(c) =>
          useApp.getState().update(project.id, (p) => ({
            ...p,
            comments: [
              ...p.comments,
              {
                ...c,
                id: uid(),
                stage,
                author: "pro",
                authorName: useApp.getState().settings.pro.name || PRO_FALLBACK,
                createdAt: Date.now(),
                status: "open",
              },
            ],
          }))
        }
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
