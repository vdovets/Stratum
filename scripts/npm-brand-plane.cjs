#!/usr/bin/env node
/**
 * @file scripts/npm-brand-plane.cjs
 * @role Бренд Plane на уровне NPM: своя пиктограмма вкладки и свой заголовок,
 *       без изменений внутри контейнера Plane.
 * @exports — (CLI)
 * @invariants JWT читается из /data/keys.json и не печатается; хост виден в UI NPM
 *             (Advanced и Custom locations). Идемпотентно: повтор перезаписывает
 *             те же строки, лишнего не трогает.
 *
 * Зачем через NPM: Plane отдаёт статику из Caddy внутри контейнера, имена файлов
 * содержат хеши сборки (`favicon-32x32-cfWXc3P9.png`) — при обновлении образа они
 * меняются. Подмена на прокси переживает обновления: браузер видит наш знак и
 * заголовок «Стратум · Планер», а внутрь Plane мы не лезем.
 *
 * Запуск (внутри контейнера `npm`):
 *   sudo docker cp scripts/npm-brand-plane.cjs npm:/tmp/ && sudo docker exec npm node /tmp/npm-brand-plane.cjs
 *
 * Перед этим файлы знака должны лежать в контейнере (их кладёт вызывающий скрипт):
 *   /data/custom/plane/favicon.svg, favicon-32.png, apple-touch-icon.png
 *
 * Откат: node /tmp/npm-brand-plane.cjs --revert — снимает Advanced и Custom
 * locations, возвращая заводские подписи Plane.
 */
const fs = require('node:fs');
const { createRequire } = require('node:module');
const req = createRequire('/app/package.json');
const jwt = req('jsonwebtoken');

const BASE = process.env.NPM_API || 'http://127.0.0.1:81/api/nginx';
const USER_ID = Number(process.env.NPM_USER_ID || 1);
const DOMAIN = 'plane.offlinenet.io';
const CUSTOM_DIR = '/data/custom/plane';
const REVERT = process.argv.includes('--revert');

const keys = JSON.parse(fs.readFileSync('/data/keys.json', 'utf8'));
const token = jwt.sign({ attrs: { id: USER_ID }, scope: ['user'] }, keys.key,
  { algorithm: 'RS256', expiresIn: '10m' });

async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(60000),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

// Заголовок и три ссылки на иконки — ровно те строки, что отдаёт Plane 1.5.1.
// Если Plane обновит сборку, подмены просто перестанут совпадать: сайт продолжит
// работать, вернётся заводская пиктограмма — это безопасный отказ.
const ADVANCED = `# Стратум: бренд вкладки Plane (см. infra/plane/brand-npm.md)
proxy_set_header Accept-Encoding "";
sub_filter '<title>Plane | Simple, extensible, open-source project management tool.</title>' '<title>Стратум · Планер</title>';
sub_filter '<link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32x32-cfWXc3P9.png"/>' '<link rel="icon" type="image/svg+xml" href="/favicon.svg"/>';
sub_filter '<link rel="shortcut icon" href="/assets/favicon-DJlV-mcI.ico"/>' '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png"/>';
sub_filter '<link rel="apple-touch-icon" sizes="180x180" href="/assets/icon-180x180-ArenqHjH.png"/>' '<link rel="apple-touch-icon" href="/apple-touch-icon.png"/>';
sub_filter '<link rel="icon" type="image/png" sizes="16x16" href="/assets/favicon-16x16-B_Opgp1K.png"/>' '';
# Plane — SPA: заголовок вкладки ставит скрипт после загрузки, поэтому одной
# подмены <title> в HTML мало. Вставляем маленький фикс: он держит префикс «Стратум · »
# при каждой смене заголовка роутером.
sub_filter '</head>' '<script>;(function(){var P="Стратум · ",T="Планер";function icon(){var l=document.querySelector("link[rel=\"icon\"]");if(!l){l=document.createElement("link");l.rel="icon";document.head.appendChild(l);}if(l.getAttribute("href")!=="/favicon.svg"){l.setAttribute("href","/favicon.svg");l.setAttribute("type","image/svg+xml");}}function fix(){icon();var el=document.querySelector("title");var cur=el?el.textContent:document.title;if(!cur||cur.indexOf("Стратум")===0)return;var name=cur.replace(/\s*[-|·]\s*Plane.*/i,"").trim();document.title=P+(name||T);}try{new MutationObserver(fix).observe(document.head,{childList:true,subtree:true,characterData:true});}catch(e){}document.addEventListener("DOMContentLoaded",fix);window.addEventListener("load",fix);setTimeout(fix,400);})();</script></head>';
sub_filter_once off;

# Наш знак вместо файлов Plane: alias на каталог внутри контейнера npm.
location = /favicon.svg {
    alias /data/custom/plane/favicon.svg;
    types { }
    default_type image/svg+xml;
    add_header Cache-Control "public, max-age=3600";
}
location = /favicon-32.png {
    alias /data/custom/plane/favicon-32.png;
    add_header Cache-Control "public, max-age=3600";
}
location = /apple-touch-icon.png {
    alias /data/custom/plane/apple-touch-icon.png;
    add_header Cache-Control "public, max-age=3600";
}
`;


(async () => {
  const list = await call('GET', '/proxy-hosts');
  if (list.status !== 200) throw new Error(`GET /proxy-hosts -> ${list.status}`);
  const host = (Array.isArray(list.data) ? list.data : [])
    .find((h) => (h.domain_names || []).includes(DOMAIN));
  if (!host) throw new Error(`хост ${DOMAIN} в NPM не найден`);

  const body = {
    ...host,
    advanced_config: REVERT ? '' : ADVANCED,
    locations: REVERT ? [] : (Array.isArray(host.locations) ? host.locations : []),
  };
  // Поля только для чтения сервер отвергает не всегда, но лучше не отправлять.
  for (const key of ['id', 'created_on', 'modified_on', 'owner_user_id', 'certificate', 'access_list', 'owner', 'meta']) {
    if (key === 'meta') continue;
    delete body[key];
  }
  if (!body.meta) body.meta = {};

  const put = await call('PUT', `/proxy-hosts/${host.id}`, body);
  if (put.status >= 400) throw new Error(`PUT /proxy-hosts/${host.id} -> ${put.status} ${JSON.stringify(put.data).slice(0, 300)}`);

  const after = await call('GET', `/proxy-hosts/${host.id}`);
  const ok = after.status === 200
    && (REVERT
      ? !after.data.advanced_config
      : String(after.data.advanced_config).includes('sub_filter') && String(after.data.advanced_config).includes('favicon.svg'));
  console.log(`хост ${DOMAIN} (id ${host.id}): ${REVERT ? 'заводские подписи вернулись' : 'бренд Стратума на месте'}, проверка: ${ok ? 'ok' : 'НЕ СОВПАЛО'}`);
  if (!ok) process.exitCode = 1;
})().catch((error) => {
  console.error('npm-brand-plane:', error.message);
  process.exit(1);
});
