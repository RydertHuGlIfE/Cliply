"""Native Qt desktop layer for Windows, macOS and composited X11 desktops."""
import sys
from pathlib import Path

from PySide6.QtCore import QTimer, QUrl
from PySide6.QtGui import QGuiApplication
from PySide6.QtQml import QQmlApplicationEngine


def main():
    app = QGuiApplication(sys.argv)
    app.setApplicationName("Cliply")
    engine = QQmlApplicationEngine()
    source = QUrl.fromLocalFile(str(Path(__file__).with_name("Portable.qml").resolve()))
    for index in range(len(app.screens())):
        count = len(engine.rootObjects())
        engine.setInitialProperties({"outputIndex": index})
        engine.load(source)
        if len(engine.rootObjects()) == count:
            return 1
    if "--test" in sys.argv:
        QTimer.singleShot(500, app.quit)
    return app.exec()


if __name__ == "__main__":
    sys.exit(main())
