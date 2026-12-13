import type { Plan } from '../../data/plan'
import { ils } from '../../project/catalog'
import { roomArea } from '../../project/convert'
import { baseFloorId } from '../../project/pricing'
import { useApp } from '../../project/store'
import type { FinishOption, Project } from '../../project/types'
import { card, input } from '../Shell'

const priceText = (o: FinishOption) => (o.standard ? 'Standard' : `+${ils(o.price)}${o.unit === 'sqm' ? ' per m²' : ''}`)

export function FinishesTab({ project, plan, catalog }: { project: Project; plan: Plan; catalog: FinishOption[] }) {
  const floors = catalog.filter((o) => o.category === 'floor')
  const walls = catalog.filter((o) => o.category === 'wall')
  const update = (fn: (p: Project) => Project) => useApp.getState().update(project.id, fn)

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto max-w-3xl space-y-6 p-6">
        <div>
          <h2 className="text-xl font-semibold">Standard finishes</h2>
          <p className="text-sm text-muted">
            What you choose here shows in the "Finish" stage of the walkthrough. In the client link, the client can pick upgrades from the catalog and see the added cost. Edit the catalog and prices in <a className="underline" href="#/settings">Settings</a>.
          </p>
        </div>

        <div className={`${card} overflow-hidden`}>
          <table className="w-full text-sm">
            <thead className="bg-black/[0.03] text-muted">
              <tr>
                <th className="p-3 text-start font-medium">Room</th>
                <th className="p-3 text-start font-medium">Area</th>
                <th className="p-3 text-start font-medium">Flooring</th>
              </tr>
            </thead>
            <tbody>
              {plan.rooms.map((r) => (
                <tr key={r.id} className="border-t border-black/5">
                  <td className="p-3 font-medium">{r.name}</td>
                  <td className="p-3 text-muted">{roomArea(r).toFixed(1)} m²</td>
                  <td className="p-3">
                    <select className={input} value={baseFloorId(project, r)} onChange={(e) => update((p) => ({ ...p, floors: { ...p.floors, [r.id]: e.target.value } }))}>
                      {floors.map((o) => (
                        <option key={o.id} value={o.id}>{o.name} · {priceText(o)}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
              {!plan.rooms.length && (
                <tr>
                  <td colSpan={3} className="p-6 text-center text-muted">No rooms yet. Mark rooms in the "Plan" tab with the Room tool.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <label className={`${card} block p-4 text-sm`}>
          <span className="mb-1 block font-medium">Wall colour</span>
          <select className={input} value={project.wallFinish} onChange={(e) => update((p) => ({ ...p, wallFinish: e.target.value }))}>
            {walls.map((o) => (
              <option key={o.id} value={o.id}>{o.name} · {priceText(o)}</option>
            ))}
          </select>
        </label>
      </div>
    </div>
  )
}
