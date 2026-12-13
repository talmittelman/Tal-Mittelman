import { useApp } from '../project/store'
import { card, primary, Shell } from './Shell'

export function Dashboard() {
  const projects = useApp((s) => s.projects)
  return (
    <Shell actions={<a href="#/new" className={primary}>+ פרויקט חדש</a>}>
      <div className="mx-auto max-w-5xl p-6">
        <h1 className="mb-1 text-2xl font-semibold">הפרויקטים שלי</h1>
        <p className="mb-6 text-sm text-black/55">תוכנית אחת לכל הפרויקט: ליקויים מהטלפון בכל ביקור, דוח ממותג בלחיצה, וסיור תלת-ממד שהלקוח מבין.</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => {
            const open = p.comments.filter((c) => c.status !== 'done').length
            const defects = (p.defects ?? []).filter((d) => d.status !== 'verified').length
            return (
              <a key={p.id} href={`#/p/${p.id}`} className={`${card} group block overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md`}>
                <div className="relative h-32 bg-[#e9e5dd]">
                  {p.drawing.image ? (
                    <img src={p.drawing.image.src} alt="" className="h-full w-full object-cover opacity-80" />
                  ) : (
                    <div className="grid h-full place-items-center text-4xl text-black/20">{p.source === 'demo' ? '🏠' : '▦'}</div>
                  )}
                  {p.source === 'demo' && <span className="absolute right-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-xs">דוגמה</span>}
                </div>
                <div className="p-4">
                  <div className="font-semibold group-hover:underline">{p.name}</div>
                  <div className="truncate text-sm text-black/55">{[p.client, p.address].filter(Boolean).join(' · ') || 'ללא פרטי לקוח'}</div>
                  <div className="mt-3 flex gap-3 text-xs text-black/55">
                    <span className={defects ? 'font-semibold text-rose-600' : ''}>{defects} ליקויים פתוחים</span>
                    <span>{p.visits?.length ?? 0} ביקורים</span>
                    <span className={open ? 'font-semibold text-orange-600' : ''}>{open} הערות</span>
                  </div>
                </div>
              </a>
            )
          })}
          <a href="#/new" className="grid min-h-48 place-items-center rounded-2xl border-2 border-dashed border-black/15 text-black/45 transition hover:border-black/30 hover:text-black/70">
            + פרויקט חדש
          </a>
        </div>
      </div>
    </Shell>
  )
}
