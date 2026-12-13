import { isTouch, useTour } from '../store/useTour'

export function StartOverlay({ title }: { title: string }) {
  const { started, start } = useTour()
  if (started) return null

  const go = () => {
    start()
    // Desktop: capture the mouse straight away so the first move already looks around.
    if (!isTouch) document.querySelector('canvas')?.requestPointerLock?.()?.catch?.(() => {})
  }

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-gradient-to-b from-black/30 to-black/70 p-6 backdrop-blur-[2px]">
      <div className="max-w-md rounded-2xl border border-white/15 bg-black/55 p-7 text-center shadow-2xl backdrop-blur-xl">
        <p className="mb-1 text-xs uppercase tracking-[0.2em] opacity-60">סיור וירטואלי</p>
        <h1 className="mb-4 text-2xl font-semibold">{title}</h1>
        <p className="mb-5 leading-relaxed opacity-80">
          הסתובבו בדירה כאילו היא כבר בנויה. עברו בין החדרים, צאו למרפסת והסתכלו על כל פינה בגובה העיניים.
        </p>
        <ul className="mb-6 space-y-1 text-sm opacity-75">
          {isTouch ? (
            <>
              <li>ג'ויסטיק משמאל — הליכה</li>
              <li>גרירה על המסך — הסתכלות</li>
              <li>לחיצה על חדר במפה — קפיצה אליו</li>
            </>
          ) : (
            <>
              <li>W A S D או חיצים — הליכה · Shift — מהר יותר</li>
              <li>עכבר — הסתכלות · Esc — שחרור העכבר</li>
              <li>לחיצה על חדר במפה — קפיצה אליו</li>
            </>
          )}
        </ul>
        <button
          onClick={go}
          className="rounded-full bg-[#ffcf8a] px-8 py-3 text-base font-semibold text-black shadow-lg transition hover:bg-white active:scale-95"
        >
          כניסה לדירה
        </button>
      </div>
    </div>
  )
}
