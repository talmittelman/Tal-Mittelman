import { useEffect } from 'react'
import { PlanCanvas } from '../../editor/PlanCanvas'
import { SidePanel, ToolRail } from '../../editor/Panels'
import { useEditor } from '../../editor/store'
import type { Tool } from '../../editor/types'
import type { Project } from '../../project/types'

const KEY_TOOLS: Record<string, Tool> = { v: 'select', c: 'calibrate', w: 'wall', d: 'door', n: 'window', r: 'room' }

export function PlanTab({ project }: { project: Project }) {
  useEffect(() => {
    useEditor.getState().open(project.id, project.drawing)
  }, [project.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return
      const s = useEditor.getState()
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        return e.shiftKey ? s.redo() : s.undo()
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') return s.redo()
      if (e.key === 'Delete' || e.key === 'Backspace') return s.deleteSelected()
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const t = KEY_TOOLS[e.key.toLowerCase()]
      if (t) s.setTool(t)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (project.source === 'demo') {
    return (
      <div className="grid h-full place-items-center p-8 text-center">
        <div className="max-w-md">
          <div className="text-4xl">🏠</div>
          <h2 className="mt-2 text-lg font-semibold">זה פרויקט לדוגמה</h2>
          <p className="mt-1 text-sm text-black/60">הדירה הזו בנויה מראש, ולכן אין לה תוכנית לעריכה. אפשר לסייר בה, לבחור גמרים ולשלוח קישור ללקוח. כדי לשרטט על תוכנית אמיתית, צרו פרויקט חדש.</p>
          <a href="#/new" className="mt-4 inline-block rounded-full bg-[#1f2a37] px-4 py-2 text-sm text-white">+ פרויקט חדש</a>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col md:flex-row">
      <ToolRail />
      <main className="min-h-0 min-w-0 flex-1">
        <PlanCanvas />
      </main>
      <SidePanel />
    </div>
  )
}
