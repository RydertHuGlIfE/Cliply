import { hosted } from '../modules/cloud'
import { useRef, useState } from 'react'
import { CircleHelp, Moon, Sun, X } from 'lucide-react'

export default function Header() {
    const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark')
    const help = useRef(null)
    function toggleTheme() {
        const theme = dark ? 'light' : 'dark'
        document.documentElement.dataset.theme = theme
        try { localStorage.setItem('cliply-theme', theme) } catch { /* Storage can be disabled. */ }
        setDark(!dark)
    }
    return (
        <header>
            <div className="wrap nav">
                <div className="brand"><img src="/cliply.svg" width="34" height="34" alt="" />Cliply</div>
                <div className="row nav-items">
                    <button className="quiet" onClick={() => help.current.showModal()}>
                        <CircleHelp size={17} /> How it works
                    </button>
                    <span className="divider" />
                    <button className="icon" aria-label={'Switch to ' + (dark ? 'light' : 'dark') + ' mode'} onClick={toggleTheme}>
                        {dark ? <Sun /> : <Moon />}
                    </button>
                </div>
            </div>
            <dialog ref={help} aria-label="How it works">
                <div className="spread"><h2>How it works</h2>
                    <button className="icon" aria-label="Close help" onClick={() => help.current.close()}><X /></button>
                </div>
                <h3>1. Choose your source</h3>
                <p>Select a different tab or window to avoid a repeating preview. {!hosted && 'For desktop drawing, turn on Draw on desktop and share the entire display.'} For tab audio, enable audio in the browser picker.</p>
                <h3>2. Record and annotate</h3>
                <p>Press Start recording. Draw over the preview. {!hosted && 'In the desktop toolbar, right-click to return to Pointer and use other apps.'} Use the pointer tool to move your camera. Keep this tab visible for smoother capture.</p>
                <h3>3. Save or share</h3>
                <p>Stop to review your clip. Download it locally or upload a private copy. {hosted ? 'Use the uploader code and choose when to expire the link.' : 'Local links expire after 15 minutes.'} Send the link and password separately.</p>
                <h3>Preview shortcuts</h3>
                <div className="key-grid">{Object.entries({V:'Pointer', P:'Pen', H:'Highlight', A:'Arrow', B:'Box', E:'Eraser', F:'Expand', Space:'Pause'}).map(([key, action]) =>
                    <span key={key}><kbd>{key}</kbd>{action}</span>)}</div>
            </dialog>
        </header>
    )
}
