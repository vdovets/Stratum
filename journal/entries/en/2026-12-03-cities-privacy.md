---
title: A city is visible only when there are three of us
date: 2026-12-03
tags: journal, privacy, map
summary: The journal map now has a city layer: a country expands into its cities. But a city is shown only where at least three different people read from it; the rest are counted and stay hidden.
---

The journal map used to do one thing: show a country and the number of readers
from it. That was enough while there were few readers and stopped being enough
once more than one country appeared per day. Now a country can be expanded into
its cities — with a caveat that matters more than the cities themselves.

## The rule of three

A city appears on the map only when **at least three different visitors** came
from it. One reader from a city is not statistics, it is a person, and showing
their dot is not acceptable: it reveals who visited and from where. Two is still
too close to an address book. Three is an audience.

That is why the counter's answer always has two parts: the cities you can see and
the number of hidden ones. A country with a single reader does not disappear from
the map — it stays at the top level, it just says "cities hidden: 1" instead of
listing them. We count everything; we do not show everything.

The dots are not the visitor's location but the city centre from the GeoIP
directory, rounded to three decimal places. At the latitude of Berlin that is
about a hundred metres: enough to place a dot, not enough to find a house.

## What stayed the same

There is still no raw IP. What goes into the database at the moment of a visit is
the city computed from the directory and nothing else: no address, no visit list,
no "this visitor is this city" link in public responses. Cookies were never set
and are not set now. Test traffic from the test loop and bots are not counted at
all — otherwise the checks would draw cities for themselves.

The switch is separate. With the city layer off, the counter answers "cities:
disabled", works by country, and the country map looks exactly as before. Cities
are an extension, not a replacement.

## Seven and a half million rows

Behind the tidy "cities" button sits a 636-megabyte directory file: 7,524,185
address ranges and 182,434 cities. Parsing it on every start is not an option —
164 seconds and more than six hundred megabytes of memory, which means the
counter would take minutes to come up. So the directory is converted once into
a compact 182-megabyte cache, and the working process reads it in 1.08 seconds
and keeps about 312 megabytes. Updates ride the same monthly timer as the
countries; if the city file fails to download, the counter simply keeps living by
country.

## What is visible now

The honest picture at deploy time: six visitors from three countries over the
month — and every city hidden. The threshold of three does exactly what it was
designed for: the showcase shows geography, not people.

One detail for the future: restarting the counter stack left about twenty-five
seconds when the counter did not answer and the map showed dashes. The site
itself kept working. Next time an update like this goes into the night window,
not the middle of the day.

**Update, 6 December.** The city layer is currently off: `CITY_STATS=0`. The
code, cache and the rule of three are ready and tested, but the map works by
country. "Cities hidden" above refers to the flag being off; we will turn it
on as a separate step.
