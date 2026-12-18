import { useState } from 'react'
import { STAGES, STAGE_LABELS, type Stage } from '../stages'
import { buildShareLink } from './link'

/** Contractor side: choose what the client sees, then copy the link. */
export function ShareDialog<M>({
  project,
  onClose,
}: {
  project: { id: string; name: string; model: M }
  onClose: () => void
}) {
  const [stages, setStages] = useState<Stage[]>([...STAGES])
  const [openOn, setOpenOn] = useState<Stage>('furniture')
  const [password, setPassword] = useState('')
  const [days, setDays] = useState(30)
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)

  const toggle = (s: Stage) => {
    setLink('')
    setStages((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]))
  }

  const create = async () => {
    setLink(
      await buildShareLink(project, {
        stages,
        openOn,
        password: password.trim() || undefined,
        expiresInDays: days > 0 ? days : undefined,
      }),
    )
    setCopied(false)
  }

  const copy = async () => {
    await navigator.clipboard.writeText(link)
    setCopied(true)
  }

  return (
    <div className="panel share-dialog" role="dialog" aria-label="שיתוף עם לקוח">
      <h2>שיתוף "{project.name}" עם לקוח</h2>

      <fieldset>
        <legend>שלבים שהלקוח יראה</legend>
        {STAGES.map((s) => (
          <label key={s}>
            <input type="checkbox" checked={stages.includes(s)} onChange={() => toggle(s)} />
            {STAGE_LABELS[s]}
          </label>
        ))}
      </fieldset>

      <label>
        נפתח על שלב
        <select value={openOn} onChange={(e) => (setOpenOn(e.target.value as Stage), setLink(''))}>
          {STAGES.filter((s) => stages.includes(s)).map((s) => (
            <option key={s} value={s}>
              {STAGE_LABELS[s]}
            </option>
          ))}
        </select>
      </label>

      <label>
        סיסמה (רשות)
        <input
          type="text"
          value={password}
          placeholder="בלי סיסמה, כל מי שיש לו את הקישור יכול לצפות"
          onChange={(e) => (setPassword(e.target.value), setLink(''))}
        />
      </label>

      <label>
        תוקף בימים (0 = ללא)
        <input type="number" min={0} value={days} onChange={(e) => (setDays(Number(e.target.value)), setLink(''))} />
      </label>

      <div className="row">
        <button onClick={create} disabled={!stages.length}>
          צור קישור
        </button>
        <button className="ghost" onClick={onClose}>
          סגור
        </button>
      </div>

      {link && (
        <div className="link-box">
          <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} dir="ltr" />
          <button onClick={copy}>{copied ? 'הועתק' : 'העתק'}</button>
          <a href={link} target="_blank" rel="noreferrer">
            פתח כמו לקוח
          </a>
          {password.trim() && <p className="hint">שלחו את הסיסמה ללקוח בערוץ נפרד, לא באותה הודעה עם הקישור.</p>}
        </div>
      )}
    </div>
  )
}
