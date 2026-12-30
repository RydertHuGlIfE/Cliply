import { useState, useEffect } from 'react'
import { Download, RotateCcw, Share2, LockKeyhole } from 'lucide-react'
import { uploadBlob, formatBytes } from '../modules/uploader'
import SharePanel from './SharePanel'

export default function PreviewPanel({ blob, reset }) {
    const [url, setUrl] = useState('')
    const [progress, setProgress] = useState(null)
    const [share, setShare] = useState(null)
    const [error, setError] = useState('')
    const type = blob.type.includes('mp4') ? 'mp4' : 'webm'

    useEffect(() => {
        const localUrl = URL.createObjectURL(blob)
        setUrl(localUrl)
        return () => URL.revokeObjectURL(localUrl)
    }, [blob])

    async function upload() {
        setProgress(0)
        setError('')
        try {
            const result = await uploadBlob(blob, setProgress)
            setShare({ ...result, expires: Date.now() + result.ttl * 1000 })
        } catch (err) {
            setError(err.message)
        } finally {
            setProgress(null)
        }
    }

    return (
        <>
            <div className="heading"><h1>{share ? 'Share recording' : 'Review recording'}</h1>
                <p>{formatBytes(blob.size)} &middot; {type.toUpperCase()}</p>
            </div>
            <div className="workspace">
                <section className="panel player">
                    <video src={url || undefined} className="video-preview" controls playsInline />
                    <div className="spread">
                        <button className="quiet" disabled={progress !== null} onClick={reset}><RotateCcw />New recording</button>
                        <a className="secondary" href={url} download={'cliply.' + type}><Download />Download</a>
                    </div>
                </section>
                {share ? <SharePanel share={share} reset={() => setShare(null)} /> :
                    <aside className="panel sharing">
                        <div className="tile"><LockKeyhole /></div>
                        <h2>Private link</h2>
                        <p>Upload an encrypted copy and get a password to share. The link expires after 15 minutes.</p>
                        {error && <p role="alert">{error}</p>}
                        {progress !== null && <progress max={100} value={progress} />}
                        <button className="primary" disabled={progress !== null} onClick={upload}>
                            <Share2 />{progress !== null ? 'Uploading ' + progress + '%' : 'Upload & share'}
                        </button>
                    </aside>}
            </div>
        </>
    )
}
