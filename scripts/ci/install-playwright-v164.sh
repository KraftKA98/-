#!/bin/bash
# Предел всего прохода: установка системных пакетов + браузеры + запуск каждого браузера.
# Важно: timeout системных пакетов запускается ОТ ROOT, а не снаружи sudo,
# иначе после окончания первой попытки apt-get продолжает держать dpkg lock.
set -euo pipefail
export PW_INSTALL_TIMEOUT=${PW_INSTALL_TIMEOUT:-8m}
exec python3 - "$@" <<'PY'
import os
import pathlib
import re
import shutil
import subprocess
import sys
import time

browsers = sys.argv[1:]
if not browsers or any(b not in ('chromium', 'webkit', 'firefox') for b in browsers):
    sys.exit('Укажите браузеры Playwright: chromium, webkit, firefox')
m = re.fullmatch(r'(\d+(?:\.\d+)?)([sm]?)', os.environ['PW_INSTALL_TIMEOUT'])
if not m:
    sys.exit('Неверный предел установки')
limit = float(m[1]) * (60 if m[2] == 'm' else 1)
if not 0 < limit <= 480:
    sys.exit('Предел одной попытки должен быть не больше 8 минут')
node = shutil.which('node')
cli = pathlib.Path('node_modules/playwright/cli.js').resolve()
if not node or not cli.is_file():
    sys.exit('Playwright не установлен через npm')

# Проверяем реальный запуск, включая Chromium headless shell, библиотеки
# WebKit/Firefox. Успешный код загрузчика или наличие кеша недостаточны.
verify = """
const pw=require('playwright');
(async()=>{
  for(const name of process.argv.slice(1)){
    const browser=await pw[name].launch({headless:true,timeout:15000});
    try{
      const page=await browser.newPage();
      await page.goto('data:text/html,<title>gimmi-ci</title>');
      if(await page.title()!=='gimmi-ci')throw Error('Не запустился '+name);
      console.log('Запуск '+name+' проверен');
    }finally{await browser.close();}
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
"""

def phase(deadline, command, root=False):
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        return False
    # Один общий монотонный deadline, а не по 8 минут на каждый шаг.
    argv = ['/usr/bin/timeout', '--signal=TERM', '--kill-after=10s',
            f'{max(remaining, 0.001):.3f}s', *command]
    if root and os.geteuid() != 0:
        # CLI работает под root: install-deps больше не создаёт вложенный sudo.
        argv = ['sudo', '-n', *argv]
    try:
        # Ограничение самого управляющего процесса — на случай сбоя sudo.
        # Основной timeout внутри root имеет время завершить/убить всё дерево.
        return subprocess.run(argv, timeout=remaining + 12).returncode == 0
    except (OSError, subprocess.TimeoutExpired) as error:
        print(f'Не завершилась установка: {error}', file=sys.stderr)
        return False

for attempt in (1, 2):
    deadline = time.monotonic() + limit
    if (phase(deadline, [node, str(cli), 'install-deps', *browsers], root=True)
        and phase(deadline, [node, str(cli), 'install', *browsers])
        and phase(deadline, [node, '-e', verify, *browsers])):
        sys.exit(0)
    print(f'Установка браузеров не прошла, попытка {attempt} из 2', file=sys.stderr, flush=True)
sys.exit(1)
PY
