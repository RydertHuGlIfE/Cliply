pragma ComponentBehavior: Bound

import QtQuick
import "ink.mjs" as Drawing

Item {
    id: overlay
    property Item toolbarHost: overlay
    readonly property bool detached: toolbarHost !== overlay
    readonly property alias toolbar: bar
    property string tool: "Pointer"
    property color ink: "#ff586b"
    property bool folded: false
    property bool bottomEdge: false
    readonly property bool drawing: tool !== "Pointer"

    Canvas {
        id: marks
        anchors.fill: parent
        readonly property var model: new Drawing.Ink()
        function start(x, y) {
            const tools = { Pen: "pen", Highlight: "marker", Arrow: "arrow", Box: "box", Erase: "eraser" }
            model.begin({x, y}, tools[overlay.tool], overlay.ink.toString(), 0.75)
            requestPaint()
        }
        function append(x, y) {
            if (model.move({x, y})) requestPaint()
        }
        onPaint: model.paint(getContext("2d"), width, height)
    }

    MouseArea {
        anchors.fill: parent
        enabled: overlay.drawing
        cursorShape: Qt.CrossCursor
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        onPressed: mouse => {
            if (mouse.button === Qt.RightButton) overlay.tool = "Pointer"
            else marks.start(mouse.x, mouse.y)
        }
        onReleased: marks.model.end()
        onCanceled: marks.model.end()
        onPositionChanged: mouse => {
            if (pressedButtons & Qt.LeftButton) marks.append(mouse.x, mouse.y)
        }
    }

    Rectangle {
        id: bar
        parent: overlay.toolbarHost
        color: "#1c1d1a"
        border.color: "#52534d"
        radius: 14
        width: Math.min(overlay.width - 16, overlay.folded ? 120 : 840)
        height: controls.height + 16
        x: overlay.detached ? 0 : Math.round((overlay.width - width) / 2)
        y: overlay.detached ? 0 : (overlay.bottomEdge ? overlay.height - height - 16 : 16)

        // A blank part of the toolbar must not start a stroke.
        MouseArea { anchors.fill: parent }
        component Action: Rectangle {
            id: action
            required property string label
            property bool selected: false
            signal clicked()
            color: selected ? "#ad3914" : hit.containsMouse ? "#393a36" : "transparent"
            radius: 7
            width: caption.implicitWidth + 18
            height: 32
            Text {
                id: caption
                anchors.centerIn: parent
                text: action.label
                color: "#faf9f5"
                font.pixelSize: 13
                font.weight: Font.Medium
            }
            MouseArea {
                id: hit
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: action.clicked()
            }
        }

        Flow {
            id: controls
            x: 8
            y: 8
            width: bar.width - 16
            spacing: 3
            Action {
                label: overlay.folded ? "Cliply tools" : "Hide"
                onClicked: {
                    overlay.tool = "Pointer"
                    overlay.folded = !overlay.folded
                }
            }
            Repeater {
                model: overlay.folded ? [] : ["Pointer", "Pen", "Highlight", "Arrow", "Box", "Erase"]
                Action {
                    required property string modelData
                    label: modelData
                    selected: overlay.tool === modelData
                    onClicked: overlay.tool = modelData
                }
            }
            Repeater {
                model: overlay.folded ? [] : ["#ff586b", "#ffcf47", "#38d8ab", "#5597ff", "#ffffff"]
                Item {
                    id: swatch
                    required property string modelData
                    width: 25
                    height: 32
                    Rectangle {
                        anchors.centerIn: parent
                        color: swatch.modelData
                        width: 18
                        height: width
                        radius: width / 2
                        border.width: overlay.ink.toString() === swatch.modelData ? 3 : 0
                        border.color: "#ff865f"
                    }
                    MouseArea {
                        anchors.fill: parent
                        onClicked: {
                            overlay.ink = swatch.modelData
                            if (!overlay.drawing || overlay.tool === "Erase") overlay.tool = "Pen"
                        }
                    }
                }
            }
            Action {
                visible: !overlay.folded
                label: "Undo"
                onClicked: { marks.model.undo(); marks.requestPaint() }
            }
            Action {
                visible: !overlay.folded
                label: "Clear"
                onClicked: { marks.model.clear(); marks.requestPaint() }
            }
            Action {
                visible: !overlay.folded
                label: "Move"
                onClicked: overlay.bottomEdge = !overlay.bottomEdge
            }
            Action { visible: !overlay.folded; label: "Close"; onClicked: Qt.quit() }
        }
    }
}
