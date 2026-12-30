import { useState, useEffect, useRef } from 'react'
import { Camera, Download, RotateCcw, Share2, LockKeyhole, Gauge, PencilLine } from 'lucide-react'
import { uploadBlob, formatBytes } from '../modules/uploader'
import { hosted } from '../modules/cloud'
import SharePanel from './SharePanel'

export default function PreviewPanel({ blob, reset }) {
    const [url, setUrl] = useState('')
    const [progress, setProgress] = useState(null)
    const [share, setShare] = useState(null)
    const [error, setError] = useState('')
    const [name, setName] = useState('Recording ' + new Date().toISOString().slice(0, 10))
    const [ttl, setTtl] = useState(900)
    const player = useRef(null)
    const type = blob.type.includes('mp4') ? 'mp4' : 'webm'
    const filename = name.trim().replace(/[^a-z0-9 _.-]/gi, '_') || 'cliply'

    useEffect(() => {
        const localUrl = URL.createObjectURL(blob)
        setUrl(localUrl)
        return () => URL.revokeObjectURL(localUrl)
    }, [blob])

    async function upload(event) {
        event.preventDefault()
        const code = event.currentTarget.elements.code?.value
        setProgress(0)
        setError('')
        try {
            const result = await uploadBlob(blob, setProgress, { code, ttl })
            setShare({ ...result, expires: Date.now() + result.ttl * 1000 })
        } catch (err) {
            setError(err.message)
        } finally {
            setProgress(null)
        }
    }

    function snapshot() {
        const video = player.current
        if (video.readyState < 2) return
        const frame = document.createElement('canvas')
        frame.width = video.videoWidth
        frame.height = video.videoHeight
        frame.getContext('2d').drawImage(video, 0, 0)
        frame.toBlob(image => {
            if (!image) return
            const link = document.createElement('a')
            link.href = URL.createObjectURL(image)
            link.download = filename + '-' + video.currentTime.toFixed(2) + 's.png'
            link.click()
            setTimeout(() => URL.revokeObjectURL(link.href), 10000)
        })
    }

    return <>
        <div className="heading review-heading">
            <div><h1>{share ? 'Share recording' : 'Review recording'}</h1>
                <p>{formatBytes(blob.size)} &middot; {type.toUpperCase()}</p></div>
            <button className="secondary" disabled={progress !== null} onClick={reset}><RotateCcw />New recording</button>
        </div>
        <div className="workspace">
            <section className="panel player">
                <video src={url || undefined} ref={player} className="video-preview" controls playsInline />
                <div className="review-controls">
                    <label className="filename"><PencilLine size={16} />
                        <input aria-label="Download name" value={name} maxLength={80} onChange={e => setName(e.target.value)} />
                    </label>
                    <label className="speed"><Gauge size={17} />
                        <select aria-label="Playback speed" defaultValue="1" onChange={e => { player.current.playbackRate = Number(e.target.value) }}>
                            {[0.5, 0.75, 1, 1.25, 1.5, 2].map(n => <option key={n} value={n}>{n}×</option>)}
                        </select>
                    </label>
                    <button className="quiet" onClick={snapshot}><Camera />Save frame</button>
                    <a className="secondary" href={url} download={filename + '.' + type}><Download />Download</a>
                </div>
            </section>
            {share ? <SharePanel share={share} reset={() => setShare(null)} /> :
                <form className="panel sharing" onSubmit={upload}>
                    <div className="tile"><LockKeyhole /></div>
                    <h2>Private link</h2>
                    <p>{hosted ? 'Create a password-protected link for your viewers.' :
                        'Create a local link for this computer. It expires in 15 minutes.'}</p>
                    {hosted && <>
                        <label>Link lifetime</label>
                        <div className="segment expiry">{[300,900,3600].map(n =>
                            <button key={n} type="button" disabled={progress !== null} aria-pressed={ttl === n} onClick={() => setTtl(n)}>
                                {n === 3600 ? '1 hour' : n / 60 + ' min'}
                            </button>)}</div>
                        <label>Uploader code
                            <input name="code" type="password" required placeholder="From the site owner" autoComplete="off" />
                        </label>
                    </>}
                    {error && <p role="alert">{error}</p>}
                    {progress !== null && <progress max={100} value={progress} />}
                    <button className="primary" disabled={progress !== null}>
                        <Share2 />{progress !== null ? 'Uploading ' + progress + '%' : 'Upload & share'}
                    </button>
                </form>}
        </div>
    </>
}
