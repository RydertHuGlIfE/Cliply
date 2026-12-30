import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Ink } from '../../desktop/ink.mjs'

function drag(ink, tool, ...points) {
    const [x, y] = points.shift()
    ink.begin({ x, y }, tool, 'red', 1)
    for (const [x, y] of points) ink.move({ x, y })
    ink.end()
}

test('contact erases the whole freehand stroke, leaving its neighbor', () => {
    const ink = new Ink()
    drag(ink, 'pen', [0, 0], [100, 140], [300, 0])
    drag(ink, 'marker', [0, 220], [300, 220])
    drag(ink, 'eraser', [50, 70])
    assert.deepEqual(ink.strokes.map(s => s.tool), ['marker'])
    ink.undo()
    assert.equal(ink.strokes[0].points.length, 3)
})

test('a swipe across two strokes is one undo action, misses do not count', () => {
    const ink = new Ink()
    drag(ink, 'marker', [0, 35], [300, 35])
    drag(ink, 'pen', [0, 120], [300, 120])
    drag(ink, 'eraser', [150, 0], [150, 90], [150, 200])
    assert.equal(ink.strokes.length, 0)
    drag(ink, 'eraser', [400, 400])
    ink.undo()
    assert.deepEqual(ink.strokes.map(s => s.tool), ['marker', 'pen'])
})

test('an empty box interior is a miss and one edge removes the entire box', () => {
    const ink = new Ink()
    drag(ink, 'box', [200, 200], [0, 0])
    drag(ink, 'eraser', [100, 100])
    assert.equal(ink.strokes.length, 1)
    drag(ink, 'eraser', [0, 100])
    assert.equal(ink.strokes.length, 0)
})

test('the arrowhead belongs to the arrow and single dots are erasable', () => {
    const ink = new Ink()
    drag(ink, 'arrow', [0, 0], [100, 0])
    drag(ink, 'eraser', [71, 18])
    assert.equal(ink.strokes.length, 0)
    drag(ink, 'pen', [40, 40])
    drag(ink, 'eraser', [40, 40])
    assert.equal(ink.strokes.length, 0)
})
