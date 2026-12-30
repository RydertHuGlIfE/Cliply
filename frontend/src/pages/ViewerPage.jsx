import { cloud, hosted, loadCloud } from '../modules/cloud'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Clock, Download, LockKeyhole, Unlock } from 'lucide-react'
import { formatBytes, formatTime } from '../modules/uploader'

export default function ViewerPage() {
    const { id } = useParams()
    return <Viewer key={id} id={id} />
}

function Viewer({ id }) {
    const [info, setInfo] = useState(null)
    const [ttl, setTtl] = useState(null)
    const [unlocked, setUnlocked] = useState(false)
    const transfer = useRef(null)
    const [progress, setProgress] = useState(null)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [unavailable, setUnavailable] = useState('')
    const api = '/api/video/' + id
    const src = hosted ? unlocked : '/video/' + id

    useEffect(() => () => {
        if (hosted && unlocked) URL.revokeObjectURL(unlocked)
    }, [unlocked])

    useEffect(() => {
        const controller = new AbortController()
        let interval
        const load = hosted ? cloud('info', { id }, controller.signal) : fetch(api + '/info', { signal: controller.signal })
            .then(response => {
                if (!response.ok) throw Error('This recording has expired or the link is invalid.')
                return response.json()
            })
        load
            .then(data => {
                if (controller.signal.aborted) return
                setInfo(data)
                setTtl(data.ttl)
                const deadline = Date.now() + data.ttl * 1000
                interval = setInterval(() => {
                    const remaining = Math.ceil((deadline - Date.now()) / 1000)
                    if (remaining <= 0) {
                        clearInterval(interval)
                        transfer.current?.abort()
                        setUnlocked(false)
                        setUnavailable('This recording has expired.')
                    } else setTtl(remaining)
                }, 1000)
            })
            .catch(err => {
                if (!controller.signal.aborted) setUnavailable(err.message)
            })
        return () => { transfer.current?.abort(); controller.abort(); clearInterval(interval) }
    }, [api, id])

    async function verify(event) {
        event.preventDefault()
        const password = event.target.elements.password.value.trim()
        setBusy(true)
        setError('')
        try {
            if (hosted) {
                const controller = transfer.current = new AbortController()
                const blob = await loadCloud(id, password, info, setProgress, controller.signal)
                if (!controller.signal.aborted) setUnlocked(URL.createObjectURL(blob))
                return
            }
            const response = await fetch(api + '/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password }),
            })
            const data = await response.json()
            if (response.ok && data.success) setUnlocked(true)
            else if (response.status === 404) setUnavailable(data.error)
            else setError(data.error)
        } catch (err) { setError(err.message) }
        finally { setBusy(false); setProgress(null) }
    }

    return (
        <main className="wrap viewer">
            {unavailable ? <div className="panel sharing"><h2>Recording unavailable</h2><p>{unavailable}</p></div>
                : !info ? <p>Opening recording…</p>
                    : !unlocked ? (
                        <form className="panel sharing" onSubmit={verify}>
                            <div className="tile"><LockKeyhole /></div>
                            <h2>Private recording</h2>
                            <p>Enter the password from the person who sent you this link.</p>
                            <input name="password" type="password" autoComplete="off" placeholder="Password" required maxLength={128} aria-label="Password" />
                            {error && <p role="alert">{error}</p>}
                            {progress !== null && <progress max={100} value={progress} />}
                            <button className="primary" disabled={busy} type="submit"><Unlock />
                                {busy ? progress === null ? 'Verifying…' : 'Loading ' + progress + '%' : 'Unlock recording'}
                            </button>
                            <p className="row"><Clock size={16} />Expires in {formatTime(ttl)}</p>
                        </form>
                    ) : (
                        <section className="panel player">
                            <video src={src} controls playsInline preload="metadata"
                                onError={() => setError('Playback failed. The link may have been revoked.')} />
                            {error && <p role="alert">{error}</p>}
                            <div className="spread">
                                <p>{formatBytes(info.size)} &middot; Expires in {formatTime(ttl)}</p>
                                <a className="secondary" download={'cliply.' + info.mime.split('/')[1]} href={src}><Download />Download</a>
                            </div>
                        </section>
                    )}
            <Link className="quiet" to="/"><ArrowLeft />Open recorder</Link>
        </main>
    )
}
