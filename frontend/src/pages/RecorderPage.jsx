import { hosted } from '../modules/cloud'
import { useEffect, useRef, useState } from 'react'
import { AlertCircle, LockKeyhole, Maximize, Minimize, MonitorUp, Timer, X } from 'lucide-react'
import FloatingBar from '../components/FloatingBar'
import SetupPanel from '../components/SetupPanel'
import RecordingPanel from '../components/RecordingPanel'
import PreviewPanel from '../components/PreviewPanel'
import { chooseScreen, Recording, stopStream } from '../modules/recorder'
import { CanvasCompositor } from '../modules/compositor'

const defaults = { delay: false, mic: false, systemAudio: false, monitor: false, desktop: false, camera: false, resolution: 1080, fps: 60 }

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
    const [count, setCount] = useState(0)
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
        if (!hosted) fetch('/api/desktop/capabilities', { signal: controller.signal })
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

    useEffect(() => {
        function shortcuts(event) {
            if (event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
                event.target.closest?.('input, select, dialog') || busy) return
            const key = event.key.toLowerCase()
            const tools = { v: 'cursor', p: 'pen', h: 'marker', a: 'arrow', b: 'box', e: 'eraser' }
            if (!options.desktop && tools[key]) setTool(tools[key])
            if (key === 'f') setExpanded(value => !value)
            if (recording && key === ' ' && !event.target.closest?.('button')) {
                event.preventDefault()
                setPaused(session.current.pause())
            }
        }
        window.addEventListener('keydown', shortcuts)
        return () => window.removeEventListener('keydown', shortcuts)
    }, [recording, options.desktop, busy])

    function resetCapture() {
        session.current?.close()
        session.current = null
        stopStream(stage.current.video?.srcObject)
        stage.current.stop()
        setSource(null)
        setCount(0)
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
                if (hosted && options.systemAudio && !video.srcObject.getAudioTracks().length) {
                    throw new Error('No audio shared. Choose a browser tab and enable audio sharing, or turn off System audio.')
                }
                if (options.delay) {
                    for (let n = 3; n > 0; n--) {
                        setCount(n)
                        await new Promise(resolve => setTimeout(resolve, 1000))
                        if (session.current !== capture || !stage.current) return
                    }
                    setCount(0)
                }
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
            <div className="heading review-heading">
                <h1>{recording ? paused ? 'Recording paused' : 'Recording in progress' : 'New recording'}</h1>
                {!recording && <button className="secondary delay" disabled={busy} aria-pressed={options.delay}
                    onClick={() => change('delay', !options.delay)}>
                    <Timer />3s countdown<span className="toggle" />
                </button>}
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
                        {count > 0 && <div className="countdown" role="status"><strong>{count}</strong>
                            <button className="secondary" onClick={resetCapture}>Cancel</button></div>}
                        <div className="preview-state">
                            <i className={recording && !paused ? 'red' : ''} />
                            {recording ? paused ? 'Paused' : 'Recording' : source ? 'Screen selected' : options.resolution + 'p / ' + options.fps + ' fps'}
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
                                <img src="/screen.svg" alt="" />
                                <strong><MonitorUp size={17} />{busy ? 'Waiting for permission' : 'Select screen'}</strong>
                                <small>Tab, window, or entire screen</small>
                            </button>
                        )}
                    </div>
                    {options.desktop ? <div className="tools desktop-tip">Share the entire display to include desktop ink.</div>
                        : <FloatingBar {...{ stage, tool, setTool, color, setColor }} />}
                </section>
                {recording ?
                    <RecordingPanel {...{ session, stage, options, paused, setPaused }} onStop={stop}
                        onDiscard={() => { if (window.confirm('Discard this recording?')) resetCapture() }} /> :
                    <SetupPanel {...{ options, change, busy, capabilities, count }} start={() => begin(true)} />}
            </div>
            <div className="studio-footer">
            <div className="footnote"><LockKeyhole size={15} />
                {!source && tool !== 'cursor' ? 'Practice canvas. Select a screen to start fresh.' :
                    hosted ? 'Only clips you share are uploaded.' :
                        'Stays in this tab until you download or share.'}
            </div>
            {!options.desktop && <div className="shortcut-tip"><kbd>P</kbd> Pen <kbd>E</kbd> Erase <kbd>F</kbd> Expand</div>}
            </div>
        </>
    )
}
