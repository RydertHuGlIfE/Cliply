import { createElement } from 'react'
import { ChevronDown, CircleDot, Gauge, LoaderCircle, Mic, Monitor, Video, Volume2 } from 'lucide-react'

const devices = [
    ['mic', 'Microphone', Mic],
    ['systemAudio', 'System audio', Volume2],
    ['camera', 'Webcam', Video],
]

export default function SetupPanel({ options, change, start, busy }) {
    return (
        <aside className="settings panel">
            <h2>Recording settings</h2>
            <fieldset disabled={busy}>
                {devices.map(([field, label, icon]) =>
                    <button key={field} role="switch" type="button" aria-checked={options[field]}
                        className="setting" onClick={() => change(field, !options[field])}>
                        {createElement(icon)}{label}<span className="toggle" />
                    </button>
                )}
                <hr />
                <label className="setting">
                    <Monitor />Resolution
                    <span className="select">
                        <select value={options.resolution} onChange={e => change('resolution', Number(e.target.value))}>
                            <option value={1080}>1080p</option>
                            <option value={720}>720p</option>
                        </select>
                        <ChevronDown size={15} />
                    </span>
                </label>
                <div className="setting">
                    <Gauge />Frame rate
                    <div className="segment" aria-label="Frame rate" role="group">
                        {[30, 60].map(n => <button key={n} aria-pressed={options.fps === n}
                            onClick={() => change('fps', n)}>{n} fps</button>)}
                    </div>
                </div>
            </fieldset>
            <button className="primary start" disabled={busy} onClick={start}>
                {busy ? <><LoaderCircle className="spin" />Waiting for access</> : <><CircleDot />Start recording</>}
            </button>
        </aside>
    )
}
