import { Canvas } from '@react-three/fiber'
import { useEffect, useState } from 'react'
import { DemoScene } from './demo/DemoScene'
import { demoModel, type DemoModel } from './demo/model'
import { ClientGate, ShareDialog, readShareToken } from './share'
import { StageToggle } from './stages'

function Viewer({ model, title }: { model: DemoModel; title: string }) {
  return (
    <>
      <Canvas shadows camera={{ position: [5, 15, 9], fov: 45 }}>
        <DemoScene model={model} />
      </Canvas>
      <div className="hud-top">
        <h1>{title}</h1>
      </div>
      <div className="hud-bottom">
        <StageToggle />
      </div>
    </>
  )
}

export default function App() {
  const [token, setToken] = useState(readShareToken)
  const [sharing, setSharing] = useState(false)

  useEffect(() => {
    const onHash = () => setToken(readShareToken())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // Client mode: read-only, no share button.
  if (token) {
    return (
      <ClientGate<DemoModel> token={token}>
        {(p) => <Viewer model={p.model} title={p.name} />}
      </ClientGate>
    )
  }

  // Contractor mode.
  const project = { id: 'demo-apt-3', name: 'דירה לדוגמה', model: demoModel }
  return (
    <>
      <Viewer model={project.model} title={project.name} />
      <button className="share-btn" onClick={() => setSharing(true)}>
        שיתוף עם לקוח
      </button>
      {sharing && <ShareDialog project={project} onClose={() => setSharing(false)} />}
    </>
  )
}
