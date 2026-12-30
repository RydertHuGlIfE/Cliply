import { createElement } from 'react'
import { ArrowUpRight, Eraser, Highlighter, MousePointer2, Pencil, Square, Trash2, Undo2 } from 'lucide-react'

const tools = [
    ['cursor', 'Pointer / move camera', MousePointer2],
    ['pen', 'Pen', Pencil],
    ['marker', 'Highlighter', Highlighter],
    ['arrow', 'Arrow', ArrowUpRight],
    ['box', 'Rectangle', Square],
    ['eraser', 'Eraser', Eraser],
]
const colors = { Coral: '#ff586b', Yellow: '#ffcf47', Mint: '#38d8ab', Blue: '#5597ff', White: '#ffffff' }

export default function FloatingBar({ stage, tool, setTool, color, setColor }) {
    function selectColor(value) {
        setColor(value)
        if (tool === 'cursor' || tool === 'eraser') setTool('pen')
    }
    return (
        <div className="tools" role="group" aria-label="Annotation tools">
            <div className="row">
                {tools.map(([id, label, icon]) =>
                    <button key={id} className="icon" aria-label={label} title={label}
                        aria-pressed={tool === id} onClick={() => setTool(id)}>{createElement(icon)}</button>
                )}
            </div>
            <span className="divider" />
            <div className="row colors">
                {Object.entries(colors).map(([name, value]) =>
                    <button key={name} className="swatch" style={{ '--swatch': value }}
                        aria-label={name} title={name} aria-pressed={color === value}
                        onClick={() => selectColor(value)} />
                )}
            </div>
            <span className="divider" />
            <div className="row">
                <button className="icon" aria-label="Undo" title="Undo" onClick={() => stage.current.undo()}><Undo2 /></button>
                <button className="icon" aria-label="Clear annotations" title="Clear annotations" onClick={() => stage.current.clear()}><Trash2 /></button>
            </div>
        </div>
    )
}
