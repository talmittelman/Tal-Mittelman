import type { Plan } from '../../data/plan'
import { ils } from '../../project/catalog'
import { roomArea } from '../../project/convert'
import { baseFloorId } from '../../project/pricing'
import { useApp } from '../../project/store'
import type { FinishOption, Project } from '../../project/types'
import { card, input } from '../Shell'

const priceText = (o: FinishOption) => (o.standard ? 'סטנדרט' : `+${ils(o.price)}${o.unit === 'sqm' ? ' למ"ר' : ''}`)

export function FinishesTab({ project, plan, catalog }: { project: Project; plan: Plan; catalog: FinishOption[] }) {
  const floors = catalog.filter((o) => o.category === 'floor')
  const walls = catalog.filter((o) => o.category === 'wall')
  const update = (fn: (p: Project) => Project) => useApp.getState().update(project.id, fn)

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto max-w-3xl space-y-6 p-6">
        <div>
          <h2 className="text-xl font-semibold">גמרים בסיסיים</h2>
          <p className="text-sm text-black/55">
            מה שנבחר כאן מופיע בשלב "גמר" בסיור. בקישור ללקוח הוא יוכל לבחור שדרוגים מהקטלוג, ויראה את תוספת המחיר. את הקטלוג והמחירים עורכים ב<a className="underline" href="#/settings">הגדרות</a>.
          </p>
        </div>

        <div className={`${card} overflow-hidden`}>
          <table className="w-full text-sm">
            <thead className="bg-black/[0.03] text-black/55">
              <tr>
                <th className="p-3 text-start font-medium">חדר</th>
                <th className="p-3 text-start font-medium">שטח</th>
                <th className="p-3 text-start font-medium">ריצוף</th>
              </tr>
            </thead>
            <tbody>
              {plan.rooms.map((r) => (
                <tr key={r.id} className="border-t border-black/5">
                  <td className="p-3 font-medium">{r.name}</td>
                  <td className="p-3 text-black/60">{roomArea(r).toFixed(1)} מ"ר</td>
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
                  <td colSpan={3} className="p-6 text-center text-black/50">עוד אין חדרים. סמנו חדרים בלשונית "תוכנית" עם הכלי "חדר".</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <label className={`${card} block p-4 text-sm`}>
          <span className="mb-1 block font-medium">צבע קירות</span>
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
