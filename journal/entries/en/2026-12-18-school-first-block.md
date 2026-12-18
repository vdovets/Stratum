---
title: IT school 0.2.0: the map, English and concepts
date: 2026-12-18
time: 00:00
tags: infrastructure, school
summary: The closed personal IT school shipped its second version: the first block and exam are joined by seven areas, cross-cutting layers, English and concepts — still honestly shown as one of eight blocks.
---

The IT school has reached version 0.2.0 — a closed static site at a separate
address: no AI, no separate application server, access closed by an access list
(401 without signing in). The first version of 16.12 already gave the first block
and exam; the second — of 17.12 — added the map, English and concepts.

## What you can take already (since 0.1.0)

The first block is "Terminal and Security": three lessons (how to read a command;
streams and redirection; confirmations and risk). Each has questions scored from 2
to 5. The block exam is ten questions plus practice, a 70% threshold and the badge
"Clean Terminal".

Eight blocks are planned; the rest are files and text, Git, server and processes,
network and access, plugins and automation, programming and syntax, AI and
automation. The program page says honestly: "Currently the school has 1 of 8 blocks". The art of passing the
whole school in one evening is not imitated here.

## What is new in 0.2.0

Seven areas — from terminal and OS to programming and AI — are visible on the
program page, and every lesson and block has an "area" field. Cross-cutting layers
— security and English — run through all cards: security as a separate block,
English as a word and a phrase with a translation; there is a separate page with
the dictionary and links to lessons. Cards now have a mini-block "Syntax and
concepts": the concept bank already holds variables, constants, types, conditions,
loops, functions and errors, while block 1 shows concepts about commands, streams
and risk. The all-pages list on /versions.html was already in 0.1.0.

## How it works inside

Collapsible blocks — English, syntax, code, commands, security and sources — are
from 0.2.0 too; the open state is remembered in the browser. Lesson sources are not invented: links to
real repository files with an existence check and external primary documents with
a licence and a check date. Lesson commands come from a shared dictionary without
text duplication.

The build will not pass a lesson without an area, an English word, a concept, a
security block or sources — and fails if a command is not found in the dictionary.
Progress (since 0.1.0) lives in the browser: best result, attempts and an error
notebook with repetition in 1, 3 and 7 days; it can be exported and imported back.
The school can be added to the home screen — the manifest and offline shell are
there since the first version.

The first block is about how to read a command rather than paste it blindly; for
us that is exactly the skill security starts from.
