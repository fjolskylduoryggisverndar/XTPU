#!/usr/bin/env node
// Offline checks for the referral landing page's languages and language menu.
// Runs the Worker module in Node with no bindings (so downloads fall back to
// the dl.<brand> redirect and nothing is written to Analytics Engine).
// Run after gen-referral-i18n.mjs and before create-cloudflare-app-referral.sh:
//
//   node check-referral-i18n.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// The Worker is an ES module in a .js file (Cloudflare's convention); Node
// treats a bare .js as CommonJS, so load it through a temporary .mjs copy.
const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "workers/app-referral.js");
const TMP = path.join(os.tmpdir(), `app-referral-${process.pid}.mjs`);
fs.copyFileSync(SRC, TMP);
const worker = (await import(pathToFileURL(TMP).href)).default;
fs.unlinkSync(TMP);

const HOST = "https://109238784623.shop";
const CODE = "TIU7BF";
const ctx = { waitUntil() {} };
const RTL = new Set(["ar", "fa", "ur"]);

async function get(pathname, headers = {}, method = "GET") {
  const res = await worker.fetch(new Request(HOST + pathname, { method, headers }), {}, ctx);
  return { res, body: await res.text() };
}

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };

// 1. language selection: Accept-Language, cookie, ?lang=, precedence, fallbacks
const cases = [
  ["ja header", { "accept-language": "ja,en;q=0.8" }, "ja", ""],
  ["ru-RU header", { "accept-language": "ru-RU,ru;q=0.9,en;q=0.8" }, "ru", ""],
  ["pt-BR -> pt", { "accept-language": "pt-BR" }, "pt", ""],
  ["zh-CN -> zh-sg", { "accept-language": "zh-CN,zh;q=0.9" }, "zh-Hans-SG", ""],
  ["zh-TW -> zh-tw", { "accept-language": "zh-TW" }, "zh-Hant-TW", ""],
  ["zh-HK -> zh-hk", { "accept-language": "zh-HK" }, "zh-Hant-HK", ""],
  ["zh-Hant-HK -> zh-hk", { "accept-language": "zh-hant-hk" }, "zh-Hant-HK", ""],
  ["zh-Hant -> zh-tw", { "accept-language": "zh-Hant" }, "zh-Hant-TW", ""],
  ["tl-PH -> fil", { "accept-language": "tl-PH,en" }, "fil", ""],
  ["unknown -> en", { "accept-language": "xx-YY" }, "en", ""],
  ["no header -> en", {}, "en", ""],
  ["second choice wins when first unknown", { "accept-language": "xx, ko;q=0.5" }, "ko", ""],
  ["cookie beats header", { cookie: "a=1; lang=ko", "accept-language": "ja" }, "ko", ""],
  ["?lang beats cookie", { cookie: "lang=ko", "accept-language": "ja" }, "th", "?lang=th"],
  ["?lang alias zh-CN", {}, "zh-Hans-SG", "?lang=zh-CN"],
  ["?lang upper case", {}, "de", "?lang=DE"],
  ["bad ?lang falls through", { "accept-language": "de" }, "de", "?lang=zz"],
  ["bad cookie falls through", { cookie: "lang=zz", "accept-language": "vi" }, "vi", ""],
];
for (const [name, headers, htmlLang, query] of cases) {
  const { res, body } = await get(`/${CODE}${query}`, headers);
  ok(res.status === 200, `${name}: status ${res.status}`);
  ok(body.includes(`<html lang="${htmlLang}"`), `${name}: expected <html lang="${htmlLang}">`);
  ok(res.headers.get("content-language") === htmlLang, `${name}: content-language`);
  const cookie = res.headers.get("set-cookie") || "";
  if (query && !name.startsWith("bad")) {
    ok(/^lang=[a-z-]+; Path=\/; Max-Age=31536000; SameSite=Lax; Secure$/.test(cookie), `${name}: set-cookie ${cookie}`);
  } else {
    ok(cookie === "", `${name}: unexpected set-cookie ${cookie}`);
  }
}

// 2. every locale renders completely and carries the full menu
const en = (await get(`/${CODE}`)).body;
const locales = [...en.matchAll(/href="\/TIU7BF\?lang=([a-z-]+)"/g)].map((m) => m[1]);
ok(locales.length === 28, `menu lists ${locales.length} locales, expected 28`);
ok(new Set(locales).size === 28, "menu locales are unique");
for (const lang of locales) {
  const { res, body } = await get(`/${CODE}?lang=${lang}`, { "user-agent": "Mozilla/5.0 (Linux; Android 14) Chrome/120" });
  const name = `locale ${lang}`;
  ok(res.status === 200, `${name}: status`);
  ok(!/\{\{|\{platform\}|\{macApp\}/.test(body), `${name}: unfilled placeholder`);
  ok(!/<br>|<small>Learn/.test(body.replace(/<small>/g, "")), `${name}: site markup leaked`);
  ok(body.includes(`>${CODE}<`), `${name}: code missing`);
  ok((body.match(/class="lang-option active"/g) || []).length === 1, `${name}: exactly one active option`);
  ok(body.includes(`class="lang-option active" href="/${CODE}?lang=${lang}"`), `${name}: active option is itself`);
  ok((body.match(/class="lang-option/g) || []).length === 28, `${name}: menu has 28 options`);
  ok(body.includes(' dir="rtl"') === RTL.has(lang), `${name}: dir=rtl ${RTL.has(lang) ? "missing" : "unexpected"}`);
  ok(body.includes('class="detected"') && body.includes(`href="/${CODE}/android"`), `${name}: detected block`);
  ok(body.includes('id="copy"') && body.includes("data-copied="), `${name}: copy button`);
  ok(body.includes("BuddhaJumpWall"), `${name}: mac app name templated in`);
}
ok(en.includes("Your referral code") && en.includes("Download App"), "en wording");
const ja = (await get(`/${CODE}`, { "accept-language": "ja" })).body;
ok(ja.includes("あなたの紹介コード") && ja.includes("アプリをダウンロード") && ja.includes('class="lang-switcher-current">日本語<'), "ja wording + current label");
const tw = (await get(`/${CODE}`, { "accept-language": "zh-TW" })).body;
ok(tw.includes("你的推薦碼") && !tw.includes("梯子"), "zh-tw wording, no 梯子");
// [2026-09-13] Chinese pages call the brand 佛跳牆; the macOS note keeps the English bundle name in parentheses
ok(tw.includes('<div class="brand">佛跳牆</div>') && tw.includes("<title>佛跳牆 · TIU7BF</title>") && tw.includes("佛跳牆（BuddhaJumpWall）"), "zh-tw brand name 佛跳牆");
const sg = (await get(`/${CODE}?lang=zh-sg`)).body;
ok(sg.includes('<div class="brand">佛跳墙</div>') && sg.includes("佛跳墙（BuddhaJumpWall）"), "zh-sg brand name 佛跳墙");
const hk = (await get(`/${CODE}?lang=zh-hk`)).body;
ok(hk.includes('<div class="brand">佛跳牆</div>'), "zh-hk brand name 佛跳牆");
ok(en.includes('<div class="brand">BuddhaJump</div>') && en.includes("<title>BuddhaJump · TIU7BF</title>") && !en.includes("佛跳"), "en keeps the Latin brand name");

// 3. other routes unchanged
const ios = await get(`/${CODE}/ios`, { "accept-language": "ko" });
ok(ios.res.status === 200 && ios.body.includes('<html lang="ko"') && ios.body.includes(`href="/${CODE}?lang=ko"`), "ios path renders the landing page with the menu");
const head = await get(`/${CODE}?lang=fr`, {}, "HEAD");
ok(head.res.status === 200 && head.body === "" && (head.res.headers.get("set-cookie") || "").startsWith("lang=fr;"), "HEAD: no body, cookie still set");
const dl = await worker.fetch(new Request(`${HOST}/${CODE}/android`, { headers: { "accept-language": "ja" } }), {}, ctx);
ok(dl.status === 302 && dl.headers.get("location") === "https://dl.buddhajump.xyz/android", "download without bindings falls back to dl.<brand>");
const root = await worker.fetch(new Request(`${HOST}/`), {}, ctx);
ok(root.status === 404, "root still 404");

// 4. [2026-09-13] brand prefix: /<8 digits>/<CODE> names the brand; a bare code is the legacy BuddhaJump link
const PREFIXED = {
  "02210404": ["BuddhaJump", "https://dl.buddhajump.xyz"], "11011305": ["KameVPN", "https://dl.kamevpn.xyz"],
  "01090712": ["AigleFree", "https://dl.aiglefree.xyz"], "07150404": ["GoddessVPN", "https://dl.goddessv.xyz"],
  "12090205": ["LibertyGate", "https://dl.libertygatevpn.xyz"], "13011903": ["MaschVPN", "https://dl.maschvpn.xyz"],
  "13011911": ["MaskAura", "https://dl.maskaura.xyz"], "14091410": ["NinjaShield", "https://dl.ninjashield.xyz"],
  "15160514": ["OpenBridge", "https://dl.openbridgeapp.xyz"], "27272727": ["00000VPN", "https://dl.00000vpn.com"],
  "35353535": ["88888VPN", "https://dl.88888vpn.com"],
};
ok(Object.keys(PREFIXED).length === 11, "11 prefixes");
for (const [prefix, [name, dlHost]] of Object.entries(PREFIXED)) {
  const { res, body } = await get(`/${prefix}/${CODE}`, { "accept-language": "ja", "user-agent": "Windows NT 10.0" });
  ok(res.status === 200, `${name}: prefixed landing 200`);
  ok(body.includes(`<div class="brand">${name}</div>`) && body.includes(`<title>${name} · ${CODE}</title>`), `${name}: brand name on the page`);
  ok(body.includes(`href="/${prefix}/${CODE}/windows"`) && body.includes(`href="/${prefix}/${CODE}?lang=ja"`), `${name}: links keep the prefix`);
  ok(!body.includes(`href="/${CODE}/`), `${name}: no prefix-less link leaks`);
  const dl = await worker.fetch(new Request(`${HOST}/${prefix}/${CODE}/android`), {}, ctx);
  ok(dl.status === 302 && dl.headers.get("location") === `${dlHost}/android`, `${name}: download falls back to its own dl host (${dl.headers.get("location")})`);
  const iosPage = await get(`/${prefix}/${CODE}/ios`);
  ok(iosPage.res.status === 200 && iosPage.body.includes(`<div class="brand">${name}</div>`), `${name}: /ios path`);
}
const kameZh = (await get(`/11011305/${CODE}?lang=zh-tw`)).body;
ok(kameZh.includes('<div class="brand">龜龜加速</div>') && kameZh.includes("KameVPN for Mac"), "kamevpn zh-tw name + mac app name");
const legacy = (await get(`/${CODE}`)).body;
ok(legacy.includes('<div class="brand">BuddhaJump</div>') && legacy.includes(`href="/${CODE}/android"`), "legacy bare code is still BuddhaJump");
for (const bad of ["/99999999/" + CODE, "/0221040/" + CODE, "/02210404", "/02210404/" + CODE + "/linux", "/02210404/" + CODE + "/android/x"]) {
  const r = await worker.fetch(new Request(HOST + bad), {}, ctx);
  ok(r.status === 404, `${bad} -> 404 (got ${r.status})`);
}

console.log(`all ${checks} checks passed`);
