"""OPS-003: необязательный наблюдатель на своём сервере — не на том, где сайт и база, и не на GitHub. Сам по себе не запускается.
Открывает то же, что внешняя проверка GitHub: главную, один публичный запрос каталога, хранилище, такт фоновых задач. Ничего не пишет
в базу. Сообщает после двух неудач подряд и один раз при восстановлении.
  GIMMI_NOTIFY='команда, которая прочитает текст из стандартного ввода и пришлёт его' python3 deploy/watch/gimmi-watch.py
Запуск раз в 2 минуты: */2 * * * * в crontab отдельного пользователя. Адрес сайта — site.config.json или SITE_URL."""
import datetime
import importlib.util
import json
import os
import pathlib
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('health', HERE.parent.parent / 'scripts/ci/gimmi-health-v149.py')
health = importlib.util.module_from_spec(spec)
spec.loader.exec_module(health)
STATE = pathlib.Path(os.environ.get('GIMMI_WATCH_STATE') or pathlib.Path.home() / '.gimmi-watch.json')


def notify(text):
    command = os.environ.get('GIMMI_NOTIFY')
    if not command:
        raise SystemExit('Не задано, как сообщать: GIMMI_NOTIFY')
    subprocess.run(command, shell=True, input=text, text=True, check=True, timeout=30)


def step(state, check, now):
    """Одна проверка: новое состояние и текст сообщения или None."""
    try:
        mode, since = check()
        reason = 'работы не завершены с ' + since if mode == 'overdue' else ''
    except Exception as error:  # наблюдатель обязан пережить любую ошибку сети и назвать её вид
        reason = type(error).__name__ + (': ' + str(error) if isinstance(error, RuntimeError) else '')
    if not reason:
        text = 'ГИММИ снова работает. Сбой начался ' + state['since'] + '.' if state.get('told') else None
        return {'fails': 0, 'since': '', 'told': False, 'at': now}, text
    fails, since = state.get('fails', 0) + 1, state.get('since') or now
    text = 'ГИММИ не прошёл проверку два раза подряд с ' + since + ': ' + reason if fails >= 2 and not state.get('told') else None
    return {'fails': fails, 'since': since, 'told': bool(state.get('told') or text), 'at': now}, text


def main():
    try:
        state = json.loads(STATE.read_text('utf-8'))
    except (OSError, ValueError):
        state = {}
    now = datetime.datetime.now(datetime.timezone.utc).strftime('%d.%m.%Y %H:%M UTC')
    state, text = step(state, health.check, now)
    if text:
        notify(text)  # не дошло — состояние не сохраняем, в следующий раз попробуем снова
    STATE.write_text(json.dumps(state), 'utf-8')
    print(text or ('сбой ' + str(state['fails']) if state['fails'] else 'работает'), file=sys.stderr)


if __name__ == '__main__':
    main()
