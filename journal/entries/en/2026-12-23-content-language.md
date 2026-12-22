---
title: Content language — memory that does not translate silently
date: 2026-12-23
time: 00:00
tags: infrastructure, memory, interface
summary: On 22 December the project memory learned to store the language of every text without touching the text itself: five labels ru, en, zh, mixed and und, a language filter for search, a translation registry that catches staleness, a core-language guard and counters in the memory interface.
---

Notes, plans, documents and project memory are written in different languages. On 22 December they gained language as a separate property of the text — with no automatic translation or rewriting. This is the first layer of a larger task: detection, metadata, search and explicit marks.

## Language is a property of the text

Content language is not an interface setting and not a core dependency: it is a property of the text itself, one of five values — `ru`, `en`, `zh`, `mixed` or `und`. Detection is deterministic, by writing system: Cyrillic, Latin, CJK, with no model and no network. “und” means no letters, “mixed” means no script takes half the text (for Chinese the threshold is three tenths). It is classification by letters, not linguistic expertise, and the documentation says so.

Nothing is translated silently: notes, memory, the plan, session titles and history stay as they were. The detector only reads text and writes metadata into a sidecar outside git: language, confidence, hash and file size. Writes are atomic; if the sidecar is missing or corrupt, search works without language instead of failing.

An explicit author’s word is respected too: if a markdown file declares `lang` in its YAML frontmatter, the scanner trusts it without re-checking by detection. An unknown code is ignored, and ordinary writing-system detection is used instead.

## Searching in the right language

Memory search gained a language filter: the answer now shows the fragment’s language, and one can ask for Russian, English or mixed fragments only. An unknown code is an honest error, not an empty result. Semantic search on `bge-m3` stayed multilingual: the filter narrows fragments and is not a separate index. The Russian stemmer still affects only the lexical part.

The lexical layer itself was fixed too: Chinese characters are now split into bigrams — shared tokens for query and text — and Latin diacritics are folded (`café` and `cafe` match). Cyrillic keeps “й” and “ё” for the stemmer, and stop words were left alone. Bigrams are not dictionary segmentation: exact Chinese terms may produce extra matches, and that is named as remaining work.

## Translations with a mark

The second step is an explicit translation registry. A “source → translation” pair is stored with the target language, hashes of both files and the time of marking. The check turns red if a file disappears or the source or translation changes after marking: the reasons “source”, “translation” and “language” are distinguishable. The text itself is never translated or rewritten — a human or an external tool makes the translation, and the system only records that the two versions match.

The registry currently lives outside git: when it moves to a shared contour, the team will decide whether to keep it in the repository. Content-language and search tests: 30 of 30.

## Visible in the interface and under a guard

Spiral Home 0.15.0 added a “Content language” type to the memory snapshot: counters for the five languages, the number of marked translations, and how many are stale or missing. Texts are not served to the interface and there is no auto-translation. The type is shown by the shared Memory panel; the Spiral and Dispatcher suite is 126 of 126, and the live check passed after restart.

To keep the core from depending on language, a separate guard appeared: it inspects 13 computational modules — 11 Spiral and 2 finance ones — and forbids importing translations, touching the locale and using dictionary paths. As of 22 December: 0 violations, 3 tests. Russian texts in data remain: they are content, not a dependency of calculation on the interface.

Honest gaps remain: there is no separate translation screen with a diff, dictionary segmentation for BM25 was not done, and language currently lives in the sidecar and frontmatter rather than in headers. But memory no longer pretends that all texts share one language, and it does not rewrite them for the author.
