import { useEffect, useState } from 'react'
import { FlipHorizontal2, Pause, Play, Square, Trash2 } from 'lucide-react'
import { formatTime } from '../modules/uploader'

export default function RecordingPanel({ session, stage, options, onStop, onDiscard, paused, setPaused }) {
    const [elapsed, setElapsed] = useState(0)
    const [meters, setMeters] = useState([])
    const [size, setSize] = useState(24)
    useEffect(() => {
        const timer = setInterval(() => {
            if (session.current) {
                setElapsed(session.current.seconds())
                setMeters(session.current.meters.map(meter => ({ name: meter.name, level: meter.level() })))
            }
        }, 200)
        return () => clearInterval(timer)
    }, [session])

    return (
        <aside className="settings panel live">
            <div className="row live-label"><i className={paused ? '' : 'red'} />{paused ? 'Paused' : 'Recording'}</div>
            <strong className="timer">{formatTime(elapsed)}</strong>
            {!options.desktop && <p>Draw on the preview to add annotations to your recording.</p>}
            {meters.map(({ name, level }) => <label key={name} className="audio-level">
                {name}<meter min="0" max="1" value={level} />
            </label>)}
            {options.camera && <div className="row camera">
                <label>Camera size<input type="range" min="14" max="48" value={size} onChange={e => {
                    setSize(e.target.value)
                    stage.current.resizeCamera(Number(e.target.value))
                }} /></label>
                <button className="icon" title="Mirror camera" aria-label="Mirror camera"
                    onClick={() => stage.current.mirrorCamera()}><FlipHorizontal2 /></button>
            </div>}
            <div className="row pause">
                <button className="secondary" onClick={() => setPaused(session.current.pause())}>
                    {paused ? <><Play />Resume</> : <><Pause />Pause</>}
                </button>
                <button className="secondary" onClick={onDiscard}><Trash2 />Discard</button>
            </div>
            <button className="primary stop" onClick={onStop}><Square fill="currentColor" size={15} />Stop recording</button>
        </aside>
    )
}
