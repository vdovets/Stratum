# DSH 0.3.0-rc.4 — снимок исходников (фаза 0, 24.12.2026)

Цель — зафиксировать точную версию до любых работ фазы 1; снимок не коммитится (5,8 МБ), фиксируется его отпечаток и способ повторить.

## npm-пакет
- `@deepseek-ai/dsh@0.3.0-rc.4` (registry.npmjs.org), tarball: `https://registry.npmjs.org/@deepseek-ai/dsh/-/dsh-0.3.0-rc.4.tgz`
- `dist.integrity`: `sha512-oFCpk2UMNSwwVECCq7HIbOD7zwg7z9CXkaDKXhUd00AdsE7fG6WFd4P32AN+qmO+uwvloK5QqHMReu1823p37Q==`
- `dist.shasum`: `d8f8a28fb7d7534d44f9ef921933a0e2c9f68b28`
- SHA-256 скачанного tarball (24.12): `b4fb1d441a2249ad0fbfdadbe43962dc9361ec90186921b9c8e93d615ace8382`
- Размер: 5 862 840 байт; файлов в архиве: 843; зависимостей package.json: 98
- `engines.node`: `^24.22.3 || >=26.13.1`; на сервере `v24.22.3` — подходит.

## Как повторить снимок
```sh
node --input-type=module -e "const r=await fetch('https://registry.npmjs.org/@deepseek-ai/dsh/0.3.0-rc.4');const j=await r.json();console.log(j.dist.tarball,j.dist.integrity)"
curl -fsSL https://registry.npmjs.org/@deepseek-ai/dsh/-/dsh-0.3.0-rc.4.tgz -o /tmp/dsh-0.3.0-rc.4.tgz
sha256sum /tmp/dsh-0.3.0-rc.4.tgz   # сверить с b4fb1d44… выше
mkdir -p /tmp/dsh-030 && tar xzf /tmp/dsh-0.3.0-rc.4.tgz -C /tmp/dsh-030
```

## GitHub
- Тег релиза `dsh-v0.3.0-rc.4` (17.12.2026), по docs/dsh-upgrade-0.3.md; rc.4 — правка Bash-инструмента без `description`.
- Исходники в архиве: `package/src` + `docs/` (включая `docs/cordis-api`, `docs/cordis-tutorial`, `docs/tool-execution-pipeline.md`, `docs/persistence-schema.json`).
