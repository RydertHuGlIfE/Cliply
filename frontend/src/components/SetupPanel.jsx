import { createElement } from 'react'
import { ChevronDown, CircleDot, Gauge, LoaderCircle, Mic, Monitor, PencilLine, Video, Volume2 } from 'lucide-react'

const devices = [
    ['mic', 'Microphone', Mic],
    ['systemAudio', 'System audio', Volume2],
    ['camera', 'Webcam', Video],
]

export default function SetupPanel({ options, change, start, busy, capabilities, count }) {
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
                {options.systemAudio && capabilities.monitor && (
                    <label className="audio-source">Audio source
                        <select value={options.monitor ? 'monitor' : 'auto'} onChange={e => change('monitor', e.target.value === 'monitor')}>
                            <option value="auto">Automatic</option>
                            <option value="monitor">Desktop output</option>
                        </select>
                    </label>
                )}
                {capabilities.overlay && (
                    <button key="desktop" role="switch" type="button" aria-checked={options.desktop}
                        className="setting" onClick={() => change('desktop', !options.desktop)}>
                        <PencilLine />Draw on desktop<span className="toggle" />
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
                {busy ? <><LoaderCircle className="spin" />{count ? 'Starting in ' + count : 'Waiting for access'}</> : <><CircleDot />Start recording</>}
            </button>
        </aside>
    )
}
