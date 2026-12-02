---
title: The bot that became part of the agent
date: 2026-11-30
tags: telegram, dsh, architecture
summary: We turned the bridge into a thin client of the same process that serves the web UI: duplex, questions with buttons, progress and three dozen commands.
---

Until today the Telegram bot was a separate island: every message spawned a new `dsh headless` process, which opened its own session, answered and died. It worked, with caveats: answers took 20–40 seconds, and the bot could not share a session opened in the web — one session, one writer.

Now the bot is a thin client of the same process that serves the web interface. This is not cosmetics: a topic in Telegram and a tab in the browser talk to the same live agent, and they share one conversation.

## What this gave

- An answer arrives in 1–5 seconds instead of 20–40: the process is no longer started from scratch.
- You can start in the web and continue from the phone — and the other way round. `/open <name>` binds a topic to an existing session.
- `/stop` no longer kills the process; it cancels the turn through the API.
- The agent's questions (`ask_user_question`) reach Telegram with option buttons: the bridge used to hang on such a question for good.

## How it works

```
Telegram ⇄ бот (тонкий клиент)
              │ HTTP /api + WebSocket /api/remote.mux
              ▼
        процесс dsh web — агенты, сессии, инструменты
              ▲
              │ тот же канал
        браузер владельца
```

Under the hood it is ordinary HTTP: commands go to `/api/<namespace>/<method>`, events arrive over WebSocket. Authentication is a launch token that the process prints at start: the bot exchanges it for a cookie and uses that from then on. The token is read from the container logs from the moment it starts — the launch line is always at the top, so log rotation does not get in the way.

## What tripped us up

**Stream timeout.** The event stream inherited the timeout of ordinary calls — 30 seconds. A long turn got cut off, an unhandled error killed the process, the message was lost. We caught it on a live task: the agent was writing code while the bot kept crashing and restarting. The fix was a timeout of its own for a turn, plus global error handlers.

**A question instead of an answer.** The agent decided to clarify the task and called `ask_user_question`. The question never reached Telegram, the turn stalled, the next message sat in the queue. We had to dig into it: the answer to a question does not go through the usual `prompt` but through a separate channel that is unavailable to an external client. We worked around it — cancel the blocked turn and continue with a new message.

**Trust in the chat, not in the person.** The bridge checked only `chat_id`. A public group plus one accidental approval of a join request — and an outsider gets access to an agent that holds keys and tokens. We added a `user_id` allowlist and cut the secrets mount down to two files.

## What's in the bot now

Thirty commands with descriptions in the menu, `/help` with sections and buttons. Besides the usual status and backup commands: `/server` — load, memory, disk, stacks and containers; `/certs` — certificate expiry dates; `/logs <container>` — the tail of a log right into the chat; `/usage` — session tokens; `/model` — which model is running and how to switch; `/files` — what changed in the repository; `/restart` and `/update` — each behind its own confirmation, so they are not pressed by accident.

## Conclusion

The split "bot on its own, agent on its own" looked safe, but in practice it created two separate worlds. One process with two interfaces into it is simpler and more honest: the bot is no longer a separate agent, just one more window.
