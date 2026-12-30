"""Offline external health probe using the actual disposable official database."""
import importlib.util
import io
import json
import os
import pathlib
import subprocess

assert os.environ.get('GITHUB_ACTIONS') == 'true'
assert os.environ.get('RUNNER_ENVIRONMENT') == 'github-hosted'
assert os.environ.get('PGDATABASE') == 'gimmi_official'
assert pathlib.Path(os.environ['PGHOST']).is_dir()  # only the private Unix socket, never TCP
owner = '{"sub":"f14b0000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}'
spec = importlib.util.spec_from_file_location('health', 'scripts/ci/gimmi-health-v149.py')
health = importlib.util.module_from_spec(spec)
spec.loader.exec_module(health)


def sql(query):
    return subprocess.check_output(
        ['psql', '-XqAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-c', query],
        encoding='utf-8',
    ).strip().splitlines()[-1]


def admin(enabled):
    until = "now()+interval '10 minutes'" if enabled else 'null'
    return json.loads(sql(
        f"select set_config('request.jwt.claims','{owner}',false);"
        f"select public.gimmi_maintenance_admin({str(enabled).lower()},"
        f"{until});"
    ))


class Reply(io.BytesIO):
    status = 200


calls = []


def opener(req, timeout):
    url = req if isinstance(req, str) else req.full_url
    calls.append(url)
    assert url.startswith(('https://fixture-site.invalid/', 'https://fixture-db.invalid/'))
    if url.endswith('config.js'):
        return Reply(b"supabaseKey: 'sb_publishable_fake'")
    if url.endswith('gimmi_maintenance_status'):
        return Reply(sql('set role anon; select public.gimmi_maintenance_status()').encode())
    if url.endswith('gimmi_heartbeat_v158'):
        return Reply(sql('set role anon; select public.gimmi_heartbeat_v158()').encode())
    if url.endswith('storage/v1/status'):
        return Reply(b'{}')
    if 'requests?' in url:
        return Reply(sql(
            "set role anon; select coalesce(jsonb_agg(x),'[]'::jsonb) from "
            "(select id from public.requests where status='open' limit 1) x"
        ).encode())
    return Reply(b'<div id="home"></div>')


try:
    admin(False)
    sql("update gimmi_ops_v151.state set last_tick_at=now()-interval '40 minutes' returning id")
    assert json.loads(sql('set role anon; select public.gimmi_heartbeat_v158()'))['tick_age_min'] >= 40
    assert admin(True)['enabled']
    for overdue, expected in [(False, 'planned'), (True, 'overdue')]:
        if overdue:
            # Only the private operational maintenance state is modified on the synthetic stand.
            sql("update gimmi_maintenance.state set until_at=now()-interval '1 minute' where singleton returning singleton")
        calls.clear()
        assert health.check('https://fixture-site.invalid/', 'https://fixture-db.invalid/', opener)[0] == expected
        assert not any('heartbeat' in url for url in calls)
    assert not admin(False)['enabled']
    try:
        health.check('https://fixture-site.invalid/', 'https://fixture-db.invalid/', opener)
    except RuntimeError as err:
        assert str(err).startswith('Dispatcher silent:')
    else:
        raise AssertionError('Ordinary outage was hidden by maintenance handling')
finally:
    admin(False)
print('OK: official local DB gives planned vs overdue; ordinary dispatcher silence still fails')
