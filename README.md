# 911Helper

Windows-приложение: следит за окном аптечной программы, делает скриншоты, распознаёт таблицу
и сам заполняет Excel (`Документы\911Helper\911Helper_таблица.xlsx`). Есть PDF и уведомления Windows.

## Для пользователя
1. Скачайте `911Helper.exe` из GitHub → Releases → «latest» (или Actions → последний запуск → Artifacts).
2. Запустите. Выберите окно программы в списке, выберите режим (авто каждые N сек или по кнопке).
Устанавливать Python/Tesseract не нужно — всё внутри EXE.
Windows SmartScreen может предупредить о неподписанной программе: «Подробнее → Выполнить в любом случае».

## Как получить EXE (один раз)
Залейте папку проекта в GitHub (ветка main). Вкладка Actions → «Build 911Helper.exe» соберёт EXE
на Windows автоматически (~5–10 мин) и выложит в Releases → latest.

## Разработка
    pip install -r requirements-dev.txt
    set PYTHONPATH=src && python run.py
    python -m pytest tests
Настройки: `%APPDATA%\911Helper\settings.json`, журнал: `%APPDATA%\911Helper\logs\911helper.log`.
Кнопка «Диагностика» сохраняет снимок окна, дерево UIA и результат OCR в `Документы\911Helper\diagnostics`.

## Приватность
Скриншоты хранятся только в памяти и сразу удаляются (кроме явной «Диагностики»). Ключей и внешних запросов нет.
