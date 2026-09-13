# fjolsky-referral — blocking-resistant referral links

**What it is.** A Worker on a pool of throwaway numeric domains, one pool per brand.
`https://<pool domain>/<CODE>` shows a mini landing page (the referral code with a copy
button, one download button per platform) and `https://<pool domain>/<CODE>/<platform>`
streams the installer from the same R2 bucket `fjolsky-downloads` uses. The BuddhaJump app
shows this link under its official-site referral link; the pool domain is what members paste
into chat groups, so a censorship block lands on a disposable name, not on the brand domain.

Source: `workers/app-referral.js`. Deploy: `create-cloudflare-app-referral.sh`
(`CF_TOKEN` from Keychain `fjosky.cloudflare.fjolsky`). Account `72b71eab…`, the same one
that holds the R2 bucket and `fjolsky-downloads`.

## Routes

| Path | Answer |
|---|---|
| `/` | 404 (an idle-looking domain) |
| `/robots.txt` | disallow all |
| `/<PREFIX>/<CODE>` `/<PREFIX>/<CODE>/<platform>` | **[2026-09-13]** the same as the rows below, for the brand named by the 8-digit prefix (see *Brand prefix*) |
| `/<CODE>` | landing page in the visitor's language (see *Languages*), with the official site's language menu; a prefix-less link belongs to the hostname's legacy brand (`TABLE`, BuddhaJump) |
| `/<CODE>/android` `/windows` `/macos` | installer from R2 (`<app>/latest/<platform>.json` manifest); 302 to `dl.<brand>` only when R2 has no manifest |
| `/<CODE>/ios` | landing page (App Store only, "coming soon") |

`<CODE>` = the 6-char affiliate code. Not validated against hydra (no public lookup).
`?brand=<pool hostname>` overrides the hostname lookup for staging copies.

The page loads nothing from and links nowhere on the official domain. Keep it that way.

## Brand prefix — one pool for every brand

**[2026-09-13]** Referral codes are only unique *within* a room (hydra's `affiliates_code_key`
index is per tenant schema), so a bare code cannot say which brand it belongs to. The app
therefore writes `https://<pool>/<PREFIX>/<CODE>` (`Constants.referralShortPrefix`, from
1.8.13 / 3.4.13), and every pool domain serves every brand. The prefix must not spell a brand
name (firewalls match strings), so — owner's rule — it is the first four letters of the brand
name, each as its 1-based alphabet position in two digits (a=01 … z=26; the digits continue
the base-36 alphabet, 0=27 … 9=36, for the two numeric brands). Precomputed in `PREFIXES` in
the Worker and in each app; never derived at run time:

| Brand | letters | prefix |
|---|---|---|
| BuddhaJump | Budd | `02210404` |
| KameVPN | Kame | `11011305` |
| AigleFree | Aigl | `01090712` |
| GoddessVPN | Godd | `07150404` |
| LibertyGate | Libe | `12090205` |
| MaschVPN | Masc | `13011903` |
| MaskAura | Mask | `13011911` |
| NinjaShield | Ninj | `14091410` |
| OpenBridge | Open | `15160514` |
| 00000VPN | 0000 | `27272727` |
| 88888VPN | 8888 | `35353535` |

Eight digits can never look like a six-character code, so the router tells the two link shapes
apart by shape alone. A prefix-less link (an app older than 1.8.13 / 3.4.13) still resolves to
the hostname's legacy brand in `TABLE` — BuddhaJump for all six domains — which is why the
forks' rooms only get a pool in hydra once their prefix-aware builds are out. `BRANDS` holds
every brand's R2 key, `dl.` fallback, macOS app name and Chinese names; a new brand needs a
row there, a row in `PREFIXES`, the constant in its app, and its pool in hydra.

## Languages

**[2026-09-13]** The landing page speaks all 28 languages of the official site and carries the
same language menu (globe button, native names, two-column dropdown; a `<details>` element,
so it opens without JavaScript). Language is chosen in this order:

1. `?lang=<key>` — what the menu links to (`en`, `fil`, `fr`, `de`, `id`, `it`, `jv`, `ms`,
   `pt`, `es`, `tr`, `vi`, `zh-sg`, `zh-tw`, `zh-hk`, `bn`, `my`, `km`, `hi`, `ja`, `ko`,
   `ru`, `ta`, `te`, `th`, `ar`, `fa`, `ur`); the answer sets a `lang` cookie (1 year,
   `SameSite=Lax; Secure`) so the pick sticks on the next visit;
2. the `lang` cookie;
3. `Accept-Language` (the system language), resolved the way the site's `I18n.detectLocale`
   resolves `navigator.languages`: exact key, then Chinese by script/region (`*hk*` → `zh-hk`,
   `hant|tw|mo` → `zh-tw`, other `zh` → `zh-sg`), then the bare language (`pt-BR` → `pt`,
   `tl` → `fil`); the first tag that matches wins;
4. English.

The Chinese pages (`zh-tw`, `zh-hk`, `zh-sg`) call the brand 佛跳牆 / 佛跳墙 (wordmark and
`<title>`; `BRANDS[].names`). The macOS first-launch note writes 佛跳牆（BuddhaJumpWall）because
the macOS bundle is not localized — Finder and System Settings show the English name
(`BRANDS[].macApps`). `ar`, `fa`, `ur` render with `dir="rtl"`. `Content-Language` carries the BCP-47 tag and the
response says `Vary: accept-language, cookie` (it is `no-store` anyway). `blob7 lang` in the
dataset is this resolved key.

**The strings are generated, not hand-written.** `gen-referral-i18n.mjs` reads the official
site's locale files (`apps/buddhajump/web/assets/locales/*.js`, keys under `download.*`:
`title`, `description`, `downloadNow`, `directDescription`, `comingSoon`, `macosNote`,
`popupSubtitle` → "detected", `referralHint` → "how to", `referralCopy`/`referralCopied`,
`android.name`/`windows.name`) and rewrites the block between the `BEGIN/END generated`
markers in `workers/app-referral.js`. Only the two strings the site has no equivalent for
("Your referral code" and the installer file labels) are hand-written in the generator's
`EXTRA` table, plus the menu order and native names. After the site's download copy changes:

```sh
node gen-referral-i18n.mjs          # regenerate the table (fails loudly on a missing key)
node check-referral-i18n.mjs        # ~390 offline checks: selection order, cookie, every locale renders, RTL, menu
CF_TOKEN=… bash create-cloudflare-app-referral.sh
```

## Which domain the app shows

hydra `RuleConfig.referral_short_domains` (v1.8.25), per room, in rotation order:

```json
"referral_short_domains": [
  {"domain": "109238784623.shop", "retire_at": "2027-09-07"},
  {"domain": "238423904823.shop", "retire_at": "2027-09-07"},
  {"domain": "542758625546.shop", "retire_at": "2027-09-07"},
  {"domain": "238423904823.xyz"},
  {"domain": "542758625546.xyz"},
  {"domain": "109238784623.xyz"}
]
```

`GET /v1/public/rule` returns only the entries still active on the server's UTC date and the
app shows the **first** one. `retire_at` is inclusive and exists because the `.shop` names are
not renewed (AUD 47/yr): purchase date + 360 days, five days before registration lapses.
Write the list with `POST /v1/manage/rule` — read the room's whole config back first, change
this field only, post the whole thing back (the row is an all-or-nothing replace).

## Rotation runbook

1. Decide a domain is blocked: mainland-side probe fails, or its clicks in the dataset drop to
   zero while the app is still showing it.
2. Remove (or move down) that entry in hydra's list. No app release. Leave it bound on the
   Worker — links already shared keep working for anyone who can still reach it.
3. Keep **two never-published spares** in the list at all times. Buy a replacement the same
   day: fresh random digits (never the same digits as an existing entry, never a date-like
   name — the `api.<date>.xyz` API-endpoint pool uses those), add the zone to this account,
   change NS, wait for `active`, add it to `TABLE` in the Worker and to `POOL_DOMAINS`,
   redeploy, then append it to hydra's list.
4. **Never** put an `api.<digits>.xyz` API-endpoint domain in this pool.

## Click / download counts

Dataset `fjolsky_referral_clicks` (Workers Analytics Engine, free tier). Blob order is the
schema — do not reorder:

```
blob1 brand   blob2 code   blob3 event ("view" | "download")   blob4 platform
blob5 country (request.cf.country)   blob6 host   blob7 lang    double1 = 1   index1 = code
```

Query with the SQL API (token needs Account Analytics: Read):

```sh
curl -s "https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/analytics_engine/sql" \
  -H "Authorization: Bearer ${CF_TOKEN}" \
  --data "SELECT blob2 AS code, blob3 AS event, blob4 AS platform, SUM(_sample_interval) AS n
          FROM fjolsky_referral_clicks WHERE timestamp > NOW() - INTERVAL '7' DAY
          GROUP BY code, event, platform ORDER BY n DESC LIMIT 50"
```

This is the first rung of the referral funnel (click → download). Install → guest account →
bound referral code is the client/hydra attribution work, not this Worker.

**[2026-09-12] The official sites feed the same dataset.** `https://<site>/r/<CODE>` is now
redirected by each site's `_redirects` to `/?ref=<CODE>#download`; the homepage shows the code
with a copy button and appends `?ref=<CODE>` to its `dl.<brand>` download links, and the
`fjolsky-downloads` Worker (workers/app-downloads.js) writes a `download` row for every plain
GET that carries a valid code (HEAD and Range requests are not counted). Same blob order;
`blob6 host` is `dl.<brand>` for that channel versus a pool domain for the short links, and
`blob7 lang` there is the raw `Accept-Language` primary tag rather than the landing-page
language. There is no `view` row for the official site (it is a static Pages site).
