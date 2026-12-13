import { useEffect, useState } from 'react'
import { PlanCanvas } from './editor/PlanCanvas'
import { SidePanel, ToolRail, TopBar } from './editor/Panels'
import { Scene3D } from './editor/Scene3D'
import { useEditor } from './editor/store'
import type { Tool } from './editor/types'

const KEY_TOOLS: Record<string, Tool> = { v: 'select', c: 'calibrate', w: 'wall', d: 'door', n: 'window' }

export function App() {
  const [view, setView] = useState<'split' | '2d' | '3d'>('split')
  const walkMode = useEditor((s) => s.walkMode)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      const s = useEditor.getState()
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        return e.shiftKey ? s.redo() : s.undo()
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') return s.redo()
      if (e.key === 'Delete' || e.key === 'Backspace') return s.deleteSelected()
      if (s.walkMode || e.ctrlKey || e.metaKey || e.altKey) return // WASD belongs to walking
      const t = KEY_TOOLS[e.key.toLowerCase()]
      if (t) s.setTool(t)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="flex h-full flex-col">
      <TopBar view={view} setView={setView} />
      <div className="flex min-h-0 flex-1">
        <ToolRail />
        <main className="flex min-w-0 flex-1" dir="ltr">
          {view !== '3d' && !walkMode && (
            <section className="min-w-0 flex-1 border-e border-white/10">
              <PlanCanvas />
            </section>
          )}
          {(view !== '2d' || walkMode) && (
            <section className="min-w-0 flex-1">
              <Scene3D />
            </section>
          )}
        </main>
        <SidePanel />
      </div>
    </div>
  )
}
