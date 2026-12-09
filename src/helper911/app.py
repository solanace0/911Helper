import os
import sys

from PySide6.QtCore import Qt, QTimer, Signal, QObject
from PySide6.QtGui import QIcon, QPixmap, QPainter, QColor, QFont, QAction
from PySide6.QtWidgets import (
    QApplication, QMainWindow, QWidget, QVBoxLayout, QHBoxLayout, QGroupBox, QLineEdit, QComboBox,
    QPushButton, QRadioButton, QSpinBox, QLabel, QTableWidget, QTableWidgetItem, QPlainTextEdit,
    QSystemTrayIcon, QMenu, QMessageBox, QCheckBox, QHeaderView,
)

from .engine import Engine
from .logger import setup_logging
from .models import Result
from .pdf_export import export_pdf
from .settings import load_settings, save_settings
from .store import TableStore


def make_icon() -> QIcon:
    pm = QPixmap(64, 64)
    pm.fill(Qt.transparent)
    p = QPainter(pm)
    p.setRenderHint(QPainter.Antialiasing)
    p.setBrush(QColor("#2f4f6f"))
    p.setPen(Qt.NoPen)
    p.drawRoundedRect(2, 2, 60, 60, 14, 14)
    p.setPen(QColor("white"))
    f = QFont("Arial", 26)
    f.setBold(True)
    p.setFont(f)
    p.drawText(pm.rect(), Qt.AlignCenter, "911")
    p.end()
    return QIcon(pm)


class Bridge(QObject):
    result = Signal(object)


class MainWindow(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("911Helper")
        self.setWindowIcon(make_icon())
        self.resize(900, 720)
        self.s = load_settings()
        self.bridge = Bridge()
        self.bridge.result.connect(self.on_result)
        self.engine = Engine(lambda: self.s, self.bridge.result.emit)
        self.timer = QTimer(self)
        self.timer.timeout.connect(lambda: self.engine.submit("auto"))
        self._build()
        self._tray()
        self.refresh_preview()
        self.apply_mode()
        self.engine.submit("list")

    # ---------- UI
    def _build(self):
        root = QWidget()
        self.setCentralWidget(root)
        lay = QVBoxLayout(root)

        g1 = QGroupBox("1. Окно программы")
        h = QHBoxLayout(g1)
        self.ed_title = QLineEdit(self.s.window_title)
        self.ed_title.setPlaceholderText("Часть заголовка окна (или выберите из списка →)")
        self.cb_windows = QComboBox()
        self.cb_windows.setMinimumWidth(280)
        self.cb_windows.activated.connect(lambda i: self.ed_title.setText(self.cb_windows.itemText(i)))
        b_ref = QPushButton("Обновить список")
        b_ref.clicked.connect(lambda: self.engine.submit("list"))
        h.addWidget(self.ed_title, 1)
        h.addWidget(self.cb_windows)
        h.addWidget(b_ref)
        self.ed_title.textChanged.connect(self.on_settings_changed)
        lay.addWidget(g1)

        g2 = QGroupBox("2. Как получать данные")
        v = QVBoxLayout(g2)
        row = QHBoxLayout()
        self.rb_auto = QRadioButton("Автоматически: делать скриншот каждые")
        self.sp_int = QSpinBox()
        self.sp_int.setRange(5, 3600)
        self.sp_int.setValue(self.s.interval_sec)
        self.sp_int.setSuffix(" сек")
        row.addWidget(self.rb_auto)
        row.addWidget(self.sp_int)
        row.addStretch(1)
        v.addLayout(row)
        self.rb_manual = QRadioButton("Только по кнопке «Сделать скрин»")
        v.addWidget(self.rb_manual)
        (self.rb_auto if self.s.mode == "auto" else self.rb_manual).setChecked(True)
        row2 = QHBoxLayout()
        row2.addWidget(QLabel("Столбцов в ключе строки:"))
        self.sp_key = QSpinBox()
        self.sp_key.setRange(1, 10)
        self.sp_key.setValue(self.s.key_columns)
        row2.addWidget(self.sp_key)
        self.ck_uia = QCheckBox("Сначала пробовать прямое чтение (UI Automation)")
        self.ck_uia.setChecked(self.s.use_uia)
        row2.addWidget(self.ck_uia)
        self.ck_notify = QCheckBox("Уведомления Windows")
        self.ck_notify.setChecked(self.s.notifications)
        row2.addWidget(self.ck_notify)
        row2.addStretch(1)
        v.addLayout(row2)
        for w in (self.rb_auto, self.rb_manual, self.ck_uia, self.ck_notify):
            w.toggled.connect(self.on_settings_changed)
        for w in (self.sp_int, self.sp_key):
            w.valueChanged.connect(self.on_settings_changed)
        lay.addWidget(g2)

        self.btn_shot = QPushButton("📷  Сделать скрин")
        self.btn_shot.setMinimumHeight(48)
        self.btn_shot.setStyleSheet("font-size:16px;font-weight:bold;")
        self.btn_shot.clicked.connect(lambda: self.engine.submit("manual"))
        hint = QLabel("после скриншота таблица заполнится автоматически")
        hint.setAlignment(Qt.AlignCenter)
        hint.setStyleSheet("color:gray;font-size:10px;")
        lay.addWidget(self.btn_shot)
        lay.addWidget(hint)

        self.table = QTableWidget()
        self.table.setEditTriggers(QTableWidget.NoEditTriggers)
        self.table.horizontalHeader().setSectionResizeMode(QHeaderView.Interactive)
        lay.addWidget(self.table, 1)

        hb = QHBoxLayout()
        for text, fn in (("Открыть Excel", self.open_excel), ("Сохранить PDF", self.save_pdf),
                         ("Открыть папку", self.open_folder), ("Диагностика", self.run_diag)):
            b = QPushButton(text)
            b.clicked.connect(fn)
            hb.addWidget(b)
        lay.addLayout(hb)

        self.status = QLabel("Готово.")
        lay.addWidget(self.status)
        self.log_view = QPlainTextEdit()
        self.log_view.setReadOnly(True)
        self.log_view.setMaximumBlockCount(200)
        self.log_view.setMaximumHeight(90)
        lay.addWidget(self.log_view)

    def _tray(self):
        self.tray = QSystemTrayIcon(make_icon(), self)
        m = QMenu()
        a_open = QAction("Открыть 911Helper", self)
        a_open.triggered.connect(self.showNormal)
        a_quit = QAction("Выход", self)
        a_quit.triggered.connect(self.quit_app)
        m.addAction(a_open)
        m.addAction(a_quit)
        self.tray.setContextMenu(m)
        self.tray.activated.connect(lambda r: self.showNormal() if r == QSystemTrayIcon.Trigger else None)
        self.tray.show()

    # ---------- настройки / режим
    def on_settings_changed(self, *_):
        self.s.window_title = self.ed_title.text().strip()
        self.s.mode = "auto" if self.rb_auto.isChecked() else "manual"
        self.s.interval_sec = self.sp_int.value()
        self.s.key_columns = self.sp_key.value()
        self.s.use_uia = self.ck_uia.isChecked()
        self.s.notifications = self.ck_notify.isChecked()
        save_settings(self.s)
        self.apply_mode()

    def apply_mode(self):
        if self.s.mode == "auto":
            self.timer.start(self.s.interval_sec * 1000)
            self.engine.submit("auto")
        else:
            self.timer.stop()

    # ---------- результаты
    def log(self, text: str):
        from datetime import datetime
        self.log_view.appendPlainText(f"{datetime.now():%H:%M:%S}  {text}")

    def on_result(self, r: Result):
        if r.kind == "windows":
            self.cb_windows.clear()
            self.cb_windows.addItems(r.data or [])
            return
        if r.kind == "nochange" and self.s.mode == "auto":
            self.status.setText(r.message)  # в авторежиме не засоряем журнал
            return
        self.log(r.message)
        self.status.setText(r.message)
        if r.kind == "ok":
            self.refresh_preview()
            if self.s.notifications:
                self.tray.showMessage("911Helper: таблица успешно обновлена",
                                      f"Обработано строк: {r.rows}", QSystemTrayIcon.Information, 5000)
        elif r.kind == "error":
            QMessageBox.warning(self, "911Helper", r.message) if self.isVisible() else None

    def refresh_preview(self):
        headers, rows = TableStore(self.s.output_dir).read_all()
        self.table.clear()
        self.table.setColumnCount(len(headers))
        self.table.setHorizontalHeaderLabels(headers)
        self.table.setRowCount(len(rows))
        for i, row in enumerate(rows):
            for j, v in enumerate(row):
                self.table.setItem(i, j, QTableWidgetItem(v))
        self.table.resizeColumnsToContents()

    # ---------- кнопки
    def open_excel(self):
        p = TableStore(self.s.output_dir).path
        if p.exists():
            os.startfile(str(p))
        else:
            self.status.setText("Таблица ещё не создана — сначала сделайте скрин.")

    def open_folder(self):
        os.makedirs(self.s.output_dir, exist_ok=True)
        os.startfile(self.s.output_dir)

    def save_pdf(self):
        headers, rows = TableStore(self.s.output_dir).read_all()
        if not rows:
            self.status.setText("Таблица пуста — PDF не создан.")
            return
        try:
            p = export_pdf(headers, rows, self.s.output_dir)
        except Exception as e:
            QMessageBox.warning(self, "911Helper", f"Не удалось создать PDF: {e}")
            return
        self.log(f"PDF сохранён: {p}")
        self.status.setText(f"PDF сохранён: {p}")
        if self.s.notifications:
            self.tray.showMessage("911Helper: PDF готов", p.name, QSystemTrayIcon.Information, 5000)
        os.startfile(str(p))

    def run_diag(self):
        self.status.setText("Собираю диагностику…")
        self.engine.submit("diag")

    # ---------- закрытие
    def closeEvent(self, e):
        if self.s.mode == "auto":
            e.ignore()
            self.hide()
            self.tray.showMessage("911Helper", "Работает в фоне. Выход — в меню значка у часов.",
                                  QSystemTrayIcon.Information, 3000)
        else:
            self.quit_app()

    def quit_app(self):
        self.tray.hide()
        QApplication.instance().quit()
        os._exit(0)


def main():
    setup_logging()
    app = QApplication(sys.argv)
    app.setQuitOnLastWindowClosed(False)
    w = MainWindow()
    w.show()
    sys.exit(app.exec())
