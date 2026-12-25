#!/usr/bin/env node
// parse-google-mhtml.mjs — разбирает MHTML (Saved by Blink) от Google-поиска:
// вытаскивает HTML-части, декодирует quoted-printable/base64, сохраняет текст и ссылки.
// Запуск: node parse-google-mhtml.mjs <файл> [outPrefix]
import fs from "node:fs";

const src = process.argv[2];
const outPrefix = process.argv[3] || "data/google-search";
const raw = fs.readFileSync(src, "latin1");
const bm = raw.match(/boundary="?([^"\r\n;]+)"?/i);
if (!bm) { console.error("boundary not found"); process.exit(1); }
const boundary = bm[1];
const parts = raw.split("--" + boundary).slice(1);
console.log("parts:", parts.length, "boundary:", boundary.slice(0, 40));

function decodeQP(s) {
  const bytes = [];
  const src2 = s.replace(/=\r?\n/g, "");
  for (let i = 0; i < src2.length; i++) {
    const ch = src2[i];
    if (ch === "=" && i + 2 < src2.length) {
      const hex = src2.slice(i + 1, i + 3);
      if (/^[0-9A-Fa-f]{2}$/.test(hex)) { bytes.push(parseInt(hex, 16)); i += 2; continue; }
    }
    bytes.push(src2.charCodeAt(i) & 0xff);
  }
  return Buffer.from(bytes).toString("utf8");
}
function decodeB64(s) { return Buffer.from(s.replace(/\s+/g, ""), "base64").toString("utf8"); }
function decodeEnt(s) {
  return s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;?/g, " ")
    .replace(/&laquo;/g, "«").replace(/&raquo;/g, "»").replace(/&mdash;/g, "—").replace(/&ndash;/g, "–")
    .replace(/&hellip;/g, "…");
}

let htmlParts = [];
for (const part of parts) {
  const sep = part.search(/\r?\n\r?\n/);
  if (sep < 0) continue;
  const headers = part.slice(0, sep), body = part.slice(sep).replace(/^\r?\n\r?\n/, "");
  if (!/Content-Type:\s*text\/html/i.test(headers)) continue;
  const enc = (headers.match(/Content-Transfer-Encoding:\s*([^\r\n]+)/i) || [])[1] || "";
  let html;
  if (/quoted-printable/i.test(enc)) html = decodeQP(body);
  else if (/base64/i.test(enc)) html = decodeB64(body);
  else html = body;
  // убрать хвостовой boundary-мусор
  html = html.replace(/--[\w-]+\s*$/s, "");
  htmlParts.push(html);
}
console.log("html parts:", htmlParts.length);
const html = htmlParts.sort((a, b) => b.length - a.length)[0] || "";
fs.writeFileSync(outPrefix + "-main.html", html);

// ссылки
const links = [];
for (const h of htmlParts) {
  const re = /<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(h))) {
    let href = decodeEnt(m[1]);
    const text = decodeEnt(m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
    if (href.startsWith("/url?q=")) {
      try { href = decodeURIComponent(href.slice(7).split("&")[0]); } catch { /* */ }
    } else if (href.startsWith("/url?esrc=")) {
      try { const q = new URLSearchParams(href.slice(1)).get("q"); if (q) href = q; } catch { /* */ }
    }
    if (!/^https?:/i.test(href)) continue;
    if (/google\.com\/search|google\.com\/url|googleusercontent|gstatic\.com|schema\.org|google\.com\/setprefs|google\.com\/preferences|support\.google|accounts\.google|policies\.google|myaccount\.google/i.test(href)) continue;
    links.push({ href, text: text.slice(0, 200) });
  }
}
// дедуп по href (оставляем самый длинный текст)
const byHref = new Map();
for (const l of links) {
  const prev = byHref.get(l.href);
  if (!prev || l.text.length > prev.text.length) byHref.set(l.href, l);
}
const uniq = [...byHref.values()].sort((a, b) => a.href.localeCompare(b.href));
fs.writeFileSync(outPrefix + "-links.json", JSON.stringify(uniq, null, 2));
console.log("unique links:", uniq.length);

// текст: скрипты/стили/теги убрать
function toText(h) {
  return decodeEnt(h
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " "))
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}
const text = toText(html);
fs.writeFileSync(outPrefix + ".txt", text);
console.log("text chars:", text.length, "saved:", outPrefix + ".txt / -links.json / -main.html");
