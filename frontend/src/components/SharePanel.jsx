import { cloud, hosted } from '../modules/cloud'
import { useState, useEffect } from 'react'
import { ExternalLink, Check, Copy, Clock, Link2Off } from 'lucide-react'
import { formatTime } from '../modules/uploader'

function CopyField({ label, value }) {
    const [copied, setCopied] = useState(false)
    async function copy(event) {
        event.currentTarget.previousElementSibling.select()
        try { await navigator.clipboard.writeText(value) }
        catch { if (!document.execCommand('copy')) return }
        setCopied(true)
        setTimeout(() => setCopied(false), 1600)
    }
    return (
        <div className="field">
            <span>{label}</span>
            <div className="input">
                <input aria-label={label} readOnly value={value} onFocus={e => e.target.select()} />
                <button className="icon" title={'Copy ' + label} aria-label={'Copy ' + label} onClick={copy}>
                    {copied ? <Check /> : <Copy />}
                </button>
            </div>
        </div>
    )
}

export default function SharePanel({ share, reset }) {
    const [ttl, setTtl] = useState(share.ttl)
    const [error, setError] = useState('')
    useEffect(() => {
        const timer = setInterval(() => setTtl(Math.ceil((share.expires - Date.now()) / 1000)), 1000)
        return () => clearInterval(timer)
    }, [share])
    async function revoke() {
        try {
            if (hosted) {
                await cloud('revoke', { id: share.id, owner: share.owner })
                reset()
                return
            }
            const response = await fetch('/video/' + share.id, { method: 'DELETE' })
            if (response.ok || response.status === 404) reset()
            else setError('Could not revoke the link.')
        } catch { setError('Check your connection and try again.') }
    }
    if (ttl <= 0) return <aside className="panel sharing">
        <h2>Link expired</h2><button className="secondary" onClick={reset}>Back to review</button>
    </aside>
    return (
        <aside className="panel sharing">
            <h2>Private link ready</h2>
            <p className="row"><Clock size={16} />Expires in {formatTime(ttl)}</p>
            <CopyField label="Link" value={share.shareUrl} />
            <CopyField label="Password" value={share.password} />
            <p>Send the password separately.</p>
            <a className="primary" target="_blank" rel="noreferrer" href={share.shareUrl}><ExternalLink />Open viewer</a>
            <button className="quiet" onClick={revoke}><Link2Off />Revoke link</button>
            {error && <p role="alert">{error}</p>}
        </aside>
    )
}
