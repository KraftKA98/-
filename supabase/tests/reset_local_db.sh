#!/bin/bash
# Пересоздаёт локальную тестовую базу: заглушки + все миграции раздела. Тестовая оплата включается только здесь.
set -e
cd "$(dirname "$0")/../.."
P="psql -h 127.0.0.1 -p 54329 -U postgres -v ON_ERROR_STOP=1 -q"
$P -c "drop database if exists gimi_test" 2>/dev/null
$P -c "create database gimi_test"
$P -d gimi_test -f supabase/tests/meet_v101_stubs.sql
for f in supabase/migrations/*gimi_meet*.sql; do $P -d gimi_test -f "$f"; done
$P -d gimi_test -c "update gimi_meet_private.config set value = 'test' where key = 'pay_mode'"
