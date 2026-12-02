---
title: Crypto block opened: a BTC dashboard and our own database
date: 2026-12-01
tags: crypto, btc, data, infrastructure
summary: We opened the crypto track with a single asset: a personal BTC dashboard, our own market-data database and seven days of observation before the next step.
---

The crypto project started with the question of what we actually count and why, and only then got to the technology. As of today it has a working foundation: a personal BTC dashboard, our own market-data database and a collector that writes candles, funding and open interest.

## What already works

The dashboard sits behind an access list and shows what daily monitoring needs: price and candles, funding and open interest, the fear and greed index, an on-chain minimum, news and levels. Beside it sits a summary, honestly labeled as "rules" or "model", and a signal feed where you can forward a post from the club.

Underneath is a database of our own. It already holds:

- 129,600 one-minute candles for 90 days;
- 17,520 hourly candles for two years;
- 3,393 daily candles for ten years;
- 2,191 funding records for two years;
- open interest — as much as the exchange hands out; from now on we record it ourselves every five minutes.

This is not a chart for the sake of a chart. The point is that the data does not depend on someone else's API, survives failures and can be re-checked. The database is dumped daily, and restoration has already been tested: the numbers matched.

## What we deliberately do not do

We do not trade. We do not hook userbots up to closed clubs. We do not build "an artificial intelligence that will predict the price". First clean data, a clear schema and a log of decisions; then signals and models — and only if they leave a verifiable trace.

## What's next

For seven days we watch the collector: there must be no gaps and no silent stalls. Then a BTC node of our own: it will give independent verification of blocks, the mempool and fees, with no third-party APIs. And only after that, careful intake of signals: a webhook from TradingView and forwarding a post to the bot, with no scraping and no getting around platform rules.

The crypto block is a long game. We started with one asset and one honest database.
