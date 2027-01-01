"""Внешняя проверка только публичных ответов (без записи и данных пользователей)."""
import datetime
import json
import os
import re
import sys
import time
import urllib.request

# MIG-014: адрес сайта — из site.config.json (или SITE_URL), адрес базы и публичный ключ — из config.js самого сайта.
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')


def site():
    with open(os.path.join(ROOT, 'site.config.json'), encoding='utf-8') as file:
        return (os.environ.get('SITE_URL') or json.load(file)['site']).rstrip('/') + '/'


def check(base=None, db=None, opener=urllib.request.urlopen):
    base = base or site()
    with opener(base + 'config.js', timeout=12) as response:
        config = response.read().decode()
    key = re.search(r'supabaseKey:\s*[\x22\x27](sb_publishable_[a-zA-Z0-9_-]+)', config)[1]
    db = db or re.search(r'supabaseUrl:\s*[\x22\x27](https://[a-zA-Z0-9.-]+)', config)[1] + '/'

    def rpc(name):
        req = urllib.request.Request(db + 'rest/v1/rpc/' + name, data=b'{}', method='POST',
                                     headers={'apikey': key, 'Content-Type': 'application/json'})
        with opener(req, timeout=12) as response:
            return json.load(response)

    state = rpc('gimmi_maintenance_status')
    if not isinstance(state, dict) or type(state.get('enabled')) is not bool:
        raise RuntimeError('Invalid maintenance status')
    mode, changed = 'normal', ''
    if state['enabled']:
        if type(state.get('overdue')) is not bool:
            raise RuntimeError('Invalid maintenance deadline')
        changed = datetime.datetime.fromisoformat(state['changed_at'].replace('Z', '+00:00')).isoformat()
        mode = 'overdue' if state['overdue'] else 'planned'

    # Запланированные работы не объясняют недоступность чтения: сайт, каталог и Storage проверяем всегда.
    with opener(base, timeout=12) as response:
        if 'id="home"' not in response.read().decode():
            raise RuntimeError('Missing home screen')
    catalog = urllib.request.Request(db + 'rest/v1/requests?select=id&status=eq.open&limit=1', headers={'apikey': key})
    with opener(catalog, timeout=12) as response:
        if not isinstance(json.load(response), list):
            raise RuntimeError('Catalog unavailable')
    with opener(db + 'storage/v1/status', timeout=12) as response:
        if response.status != 200:
            raise RuntimeError('Storage unavailable')
    # Диспетчер намеренно остановлен при работах. Истечение срока не означает отказ чтения.
    if mode == 'normal':
        age = rpc('gimmi_heartbeat_v158').get('tick_age_min')
        if age is None or age > 30:
            raise RuntimeError('Dispatcher silent: %s min' % age)
    return mode, changed


def main():
    try:
        mode, changed = check()
    except Exception:
        time.sleep(15)
        mode, changed = check()
    print({'normal': 'Сайт работает', 'planned': 'Идут плановые работы, чтение доступно',
           'overdue': 'Работы не завершены, запись закрыта с ' + changed}[mode])
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as out:
            print('maintenance=' + mode, file=out)
            print('maintenance_since=' + changed, file=out)


if __name__ == '__main__':
    main()
