import { useEffect, useState, type ReactNode } from 'react'
import { useStageStore } from '../stages'
import { WrongPasswordError, isLocked } from './codec'
import { ExpiredLinkError, openShareToken, type SharedProject } from './link'

type State =
  | { kind: 'loading' }
  | { kind: 'password'; error?: string }
  | { kind: 'error'; message: string }
  | { kind: 'open'; project: SharedProject }

/**
 * Client side: opens a share token, asks for the password when the link is locked,
 * applies the allowed stages, then renders the walkthrough in read-only mode.
 */
export function ClientGate<M>({ token, children }: { token: string; children: (p: SharedProject<M>) => ReactNode }) {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [password, setPassword] = useState('')
  const setAllowed = useStageStore((s) => s.setAllowed)

  const tryOpen = async (pw?: string) => {
    try {
      const project = await openShareToken(token, pw)
      setAllowed(project.stages, project.openOn)
      setState({ kind: 'open', project })
    } catch (e) {
      if (e instanceof WrongPasswordError) setState({ kind: 'password', error: pw ? 'סיסמה שגויה' : undefined })
      else if (e instanceof ExpiredLinkError) setState({ kind: 'error', message: 'תוקף הקישור פג. בקשו קישור חדש.' })
      else setState({ kind: 'error', message: 'הקישור פגום או לא שלם.' })
    }
  }

  useEffect(() => {
    if (isLocked(token)) setState({ kind: 'password' })
    else void tryOpen()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  if (state.kind === 'open') return <>{children(state.project as SharedProject<M>)}</>

  return (
    <div className="gate">
      <div className="panel">
        {state.kind === 'loading' && <p>טוען...</p>}
        {state.kind === 'error' && <p>{state.message}</p>}
        {state.kind === 'password' && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              setState({ kind: 'loading' })
              void tryOpen(password)
            }}
          >
            <h2>הפרויקט מוגן בסיסמה</h2>
            <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
            {state.error && <p className="error">{state.error}</p>}
            <button type="submit" disabled={!password}>
              כניסה
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
