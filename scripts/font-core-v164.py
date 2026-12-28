#!/usr/bin/env python3
"""Набор Manrope «цифры и знаки» с рублём и стрелками (аудит 117, п. 9).

В ядре шрифта (fonts/manrope-core-v158.woff2) не было знаков ₽ → ← ≈: цены и ссылки рисовались знаками из системного шрифта.
Скрипт переносит их в набор из того же Manrope (npm: @fontsource-variable/manrope 6.0.0, наборы latin-ext и extra)
с тем же диапазоном толщин. Лицензия OFL 1.1 изменять шрифт разрешает; у Manrope нет зарезервированного имени.

  python3 -I scripts/font-core-v164.py <manrope-core-v158.woff2> <куда.woff2> <набор.woff2> …
"""
import copy, sys
from fontTools.ttLib import TTFont

WANT = '₽→←≈'
core, sources = TTFont(sys.argv[1]), [TTFont(p) for p in sys.argv[3:]]
axes = lambda f: [(a.axisTag, a.minValue, a.defaultValue, a.maxValue) for a in f['fvar'].axes]
order = core.getGlyphOrder()
_ = [core['glyf'][g] for g in order], core['gvar'].variations, core['hmtx'].metrics
for char in WANT:
    ext = next(f for f in sources if ord(char) in f.getBestCmap())
    assert axes(core) == axes(ext) and core['head'].unitsPerEm == ext['head'].unitsPerEm, 'наборы от разных шрифтов'
    name = ext.getBestCmap()[ord(char)]
    glyph = ext['glyf'][name]
    assert not glyph.isComposite(), char + ': знак составной, переносить надо и его части'
    assert name not in order, char + ': знак уже есть'
    order = order + [name]
    core.setGlyphOrder(order)
    core['glyf'].glyphOrder = order
    core['glyf'].glyphs[name] = copy.deepcopy(glyph)
    core['hmtx'].metrics[name] = ext['hmtx'].metrics[name]
    core['gvar'].variations[name] = copy.deepcopy(ext['gvar'].variations.get(name, []))
    for table in core['cmap'].tables:
        if table.isUnicode():
            table.cmap[ord(char)] = name
del core['HVAR']  # необязательная таблица ширин построена по старому списку знаков; ширины берутся из gvar
core.flavor = 'woff2'
core.save(sys.argv[2])
print(sys.argv[2], len(TTFont(sys.argv[2]).getBestCmap()), 'знаков')
