import { useEffect, useRef, useState } from 'react'
import { AlertCircle, LockKeyhole, Maximize, Minimize, MonitorUp, X } from 'lucide-react'
import FloatingBar from '../components/FloatingBar'
import SetupPanel from '../components/SetupPanel'
import RecordingPanel from '../components/RecordingPanel'
import PreviewPanel from '../components/PreviewPanel'
import { chooseScreen, Recording, stopStream } from '../modules/recorder'
import { CanvasCompositor } from '../modules/compositor'

const defaults = { mic: false, systemAudio: false, monitor: false, desktop: false, camera: false, resolution: 1080, fps: 60 }

export default function RecorderPage() {
    const [options, setOptions] = useState(defaults)
    const [blob, setBlob] = useState(null)
    return (
        <main className="wrap">
            {blob ? <PreviewPanel blob={blob} reset={() => setBlob(null)} /> :
                <Studio options={options} setOptions={setOptions} onComplete={setBlob} />}
        </main>
    )
}

function Studio({ options, setOptions, onComplete }) {
    const [recording, setRecording] = useState(false)
    const [paused, setPaused] = useState(false)
    const [busy, setBusy] = useState(false)
    const [source, setSource] = useState(null)
    const [tool, setTool] = useState('cursor')
    const [color, setColor] = useState('#ff586b')
    const [message, setMessage] = useState('')
    const [expanded, setExpanded] = useState(false)
    const [capabilities, setCapabilities] = useState({})
    const canvas = useRef(null)
    const stage = useRef(null)
    const session = useRef(null)

    useEffect(() => {
        const controller = new AbortController()
        fetch('/api/desktop/capabilities', { signal: controller.signal })
            .then(res => res.json()).then(setCapabilities).catch(() => {})
        const compositor = stage.current = new CanvasCompositor(canvas.current)
        function keydown(e) {
            if (e.key === 'Escape') setExpanded(false)
            if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
                e.preventDefault()
                compositor.undo()
            }
        }
        window.addEventListener('keydown', keydown)
        return () => {
            controller.abort()
            window.removeEventListener('keydown', keydown)
            session.current?.close()
            stopStream(compositor.video?.srcObject)
            compositor.stop()
            stage.current = null
        }
    }, [])

    function resetCapture() {
        session.current?.close()
        session.current = null
        stopStream(stage.current.video?.srcObject)
        stage.current.stop()
        setSource(null)
        setRecording(false)
        setPaused(false)
        setBusy(false)
        setMessage('')
        setTool('cursor')
    }

    function change(field, value) {
        const next = { ...options, [field]: value }
        setOptions(next)
        if (['systemAudio', 'monitor', 'desktop'].includes(field) && source) {
            resetCapture()
            setMessage('Choose the screen again to apply the new capture settings.')
        } else if (source && (field === 'resolution' || field === 'fps')) {
            stage.current.show(source, next.resolution, next.fps)
        }
    }

    function stop() {
        session.current?.stop()
    }

    function handleError(error) {
        if (!stage.current) return
        resetCapture()
        setMessage(error.name === 'NotAllowedError'
            ? 'Permission was declined. Allow capture or switch off optional devices and try again.'
            : error.message)
    }

    async function begin(startImmediately) {
        if (busy || recording) return
        setBusy(true)
        setMessage('')
        try {
            const video = source || await chooseScreen(options)
            if (!stage.current) return stopStream(video.srcObject)
            if (!source) {
                stage.current.show(video, options.resolution, options.fps)
                setSource(video)
                setTool('cursor')
                video.srcObject.getVideoTracks()[0].onended = () => {
                    if (session.current?.recorder) stop()
                    else if (stage.current) resetCapture()
                }
            }
            if (!startImmediately && options.systemAudio && !options.monitor && !video.srcObject.getAudioTracks().length) {
                setMessage(capabilities.monitor ? 'The browser shared video only. Cliply will ask for desktop audio when you start.'
                    : 'No audio was shared. Choose a tab with audio or turn off System audio.')
            }
            if (startImmediately) {
                const capture = session.current = new Recording(stage.current)
                await capture.start(options, onComplete, handleError, setMessage)
                if (session.current === capture) setRecording(true)
            }
        } catch (error) {
            if (!source || session.current) handleError(error)
        } finally {
            setBusy(false)
        }
    }

    function point(event) {
        const rect = canvas.current.getBoundingClientRect()
        return {
            x: (event.clientX - rect.left) * canvas.current.width / rect.width,
            y: (event.clientY - rect.top) * canvas.current.height / rect.height,
        }
    }

    const desktopActive = options.desktop && source
    const aspect = source ? source.videoWidth / source.videoHeight : 16 / 9
    return (
        <>
            <div className="heading">
                <h1>Screen recorder</h1>
                <p>Record your screen, annotate live, and share a private link.</p>
            </div>
            {message && <div className="notice" role="alert"><AlertCircle />{message}
                <button className="icon" onClick={() => setMessage('')} aria-label="Dismiss"><X /></button>
            </div>}
            <div className={'workspace' + (expanded ? ' expanded' : '')}>
                <section className="panel studio" aria-label="Screen preview">
                    <div className={'stage' + (source ? ' selected' : '')}>
                        <canvas ref={canvas} aria-label="Draw on screen preview" className={desktopActive ? 'concealed' : tool}
                            style={{ '--aspect': aspect }}
                            onPointerDown={event => {
                                if (event.button !== 0 || !event.isPrimary) return
                                event.currentTarget.setPointerCapture(event.pointerId)
                                stage.current.start(point(event), tool, color)
                            }}
                            onPointerMove={event => {
                                if (event.currentTarget.hasPointerCapture(event.pointerId)) stage.current.move(point(event))
                            }}
                            onLostPointerCapture={() => stage.current.end()} />
                        {desktopActive && <div className="desktop-info">
                            <MonitorUp size={32} />
                            <strong>{recording ? 'Desktop drawing enabled' : 'Screen selected'}</strong>
                            <small>{recording ? 'Use the floating toolbar over any app. Right-click to return to Pointer.'
                                : 'Choose Start recording to show the desktop toolbar.'}</small>
                        </div>}
                        <div className="preview-state">
                            <i className={recording && !paused ? 'red' : ''} />
                            {recording ? paused ? 'Paused' : 'Recording' : source ? 'Screen selected' : 'Preview'}
                        </div>
                        <div className="stage-actions row">
                            {source && !recording && !busy &&
                                <button className="icon" onClick={resetCapture} aria-label="Remove screen" title="Remove screen"><X /></button>}
                            <button className="icon" aria-label={expanded ? 'Shrink preview' : 'Expand preview'}
                                title={expanded ? 'Shrink preview' : 'Expand preview'} onClick={() => setExpanded(!expanded)}>
                                {expanded ? <Minimize /> : <Maximize />}
                            </button>
                        </div>
                        {!source && tool === 'cursor' && (
                            <button className="choose" disabled={busy} onClick={() => begin(false)}>
                                <span><MonitorUp size={32} strokeWidth={1.65} /></span>
                                <strong>{busy ? 'Waiting for permission' : 'Select screen'}</strong>
                                <small>Choose a tab, window, or entire screen</small>
                            </button>
                        )}
                    </div>
                    {options.desktop ? <div className="tools desktop-tip">Share the entire display to include desktop ink.</div>
                        : <FloatingBar {...{ stage, tool, setTool, color, setColor }} />}
                </section>
                {recording ?
                    <RecordingPanel {...{ session, stage, options, paused, setPaused }} onStop={stop}
                        onDiscard={() => { if (window.confirm('Discard this recording?')) resetCapture() }} /> :
                    <SetupPanel {...{ options, change, busy, capabilities }} start={() => begin(true)} />}
            </div>
            <div className="footnote"><LockKeyhole size={15} />
                {!source && tool !== 'cursor' ? 'Practice canvas. Select a screen to start fresh.' :
                    'Recordings stay on your device until you choose to share.'}
            </div>
        </>
    )
}
