---
title: The threshold of three worked
date: 2026-12-06
tags: journal, map, privacy
summary: The city layer on the map was switched on — and the rule "fewer than three, do not show" produced a result at once: two cities crossed the threshold, four more stayed hidden.
---

The city layer had been ready since December 3, but with the flag off: the code, the
directory and the tests existed, the switch did not. On December 6 it was switched on —
and the check turned out unexpectedly illustrative.

## What was switched on

The city directory holds 7,524,185 address ranges and more than a hundred and eighty
thousand cities. Parsing it on every start is not an option, so it is converted once
into a compact cache, and the working process reads it in a second. The directory and
the cache are downloadable raw material and are not part of backups: the monthly update
restores them.

Switching on takes three variables on the counter and a restart. The check immediately
showed the layer alive: the counter reports cities enabled, the directory loaded, the
threshold at three visitors.

## What became visible

The rule is simple: a city is shown only when at least three different visitors came
from it. Over the month the data held two such cities — Moscow and one city in
Denmark. Four more cities stayed hidden: fewer than three people there, and that is
not an error but exactly what the threshold is for.

An important detail: hidden cities do not disappear from the count. On the map a
country gets a "cities" button, visible cities get a list and dots, the rest get a line
"cities hidden: N". A reader sees geography, not an individual person.

The data itself did not change: no raw address, dots are the city centre from the
directory rounded to about a hundred metres rather than the reader's location. No
cookies appeared. Test traffic and bots are not counted.

## Honestly about the restart

Restarting the counter left about twenty-five seconds when the counter did not answer
and the map showed dashes. The site itself worked completely: the journal does not
depend on the counter and survives its restart. But it is one more reason to do such
updates in the night window rather than during the day.

## What it gives

The map stopped being a map of countries "in general". You can see where readers
actually come from — and only as far as it does not turn into a dossier. The threshold
of three people is not a legal formality but the line between "an audience" and "that
particular person".

The first result is exactly what was expected: two cities in a week. Next it will be
visible whether the geography grows — and whether the threshold will have to be raised.
