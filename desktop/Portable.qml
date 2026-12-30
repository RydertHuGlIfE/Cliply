import QtQuick

Window {
    id: desktop
    required property int outputIndex
    screen: Qt.application.screens[outputIndex]
    x: screen.virtualX
    y: screen.virtualY
    width: screen.width
    height: screen.height
    readonly property int baseFlags: Qt.FramelessWindowHint | Qt.WindowStaysOnTopHint
                                     | Qt.WindowDoesNotAcceptFocus | Qt.Tool | Qt.NoDropShadowWindowHint
    flags: baseFlags | (ink.drawing ? 0 : Qt.WindowTransparentForInput)
    // A nonzero alpha lets transparent Windows surfaces receive drawing events.
    color: ink.drawing ? "#01000000" : "transparent"
    visible: true
    title: "Cliply desktop drawing"

    Ink {
        id: ink
        anchors.fill: parent
        toolbarHost: tools.contentItem
    }

    // Keep the toolbar clickable even when the ink window passes input through.
    Window {
        id: tools
        screen: desktop.screen
        transientParent: desktop
        width: ink.toolbar.width
        height: ink.toolbar.height
        x: desktop.x + Math.round((desktop.width - width) / 2)
        y: desktop.y + (ink.bottomEdge ? desktop.height - height - 16 : 16)
        flags: desktop.baseFlags
        color: "transparent"
        visible: true
        title: "Cliply tools"
    }
}
