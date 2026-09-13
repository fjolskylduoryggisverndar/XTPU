// fjolsky-referral -- blocking-resistant referral landing + installer downloads
// on throwaway numeric domains, one domain pool per brand.
//
// Why this exists: the app's referral page hands out
// https://<official site>/r/<CODE>. Spreading the brand hostname in mainland
// chat groups is exactly how a brand domain gets reported and blocked, so the
// app ALSO shows https://<pool domain>/<CODE> -- a cheap numeric domain that is
// expected to be burned and replaced. hydra publishes which pool domain the
// app shows (RuleConfig.referral_short_domains, first active entry); every
// domain in TABLE stays bound to this Worker so links that were already shared
// keep working until that domain is actually blocked.
//
// Routes. [2026-09-13 brand prefix] Every pool domain now serves every brand:
// a link names its brand with an 8-digit prefix (PREFIXES) that spells
// nothing a firewall could match, and hydra publishes the same pool to every
// room. A prefix-less link (apps before 1.8.13 / 3.4.13) still belongs to the
// hostname's legacy brand (TABLE).
//   /                              404 -- looks like an idle domain
//   /robots.txt                    disallow all
//   /<PREFIX>/<CODE>[/<platform>]  same as the routes below, for the brand
//                                  named by the prefix
//   /<CODE>                        mini landing page: the code with a copy
//                                  button, one download button per platform,
//                                  the official site's language menu;
//                                  language from ?lang= > `lang` cookie >
//                                  Accept-Language > en, all 28 site locales
//                                  [2026-09-13; was zh-tw / zh-sg / en only]
//   /<CODE>/android|windows|macos  the installer, streamed from the R2 bucket
//                                  (same layout fjolsky-downloads uses); 302
//                                  to the brand's dl.<domain> only if the
//                                  bucket has no manifest for that platform
//   /<CODE>/ios                    the landing page again (App Store only)
// <CODE> is the 6-char [0-9A-Z] affiliate code. It is NOT validated against
// hydra (there is no public lookup); an unknown code just yields a page whose
// code the newcomer will find rejected at registration.
//
// Every page view and download writes one row to the REFERRAL_CLICKS Analytics
// Engine dataset (brand, code, event, platform, country, host) -- the first
// rung of the "did my referral work" funnel. Nothing is written when the
// binding is absent (staging copies).
//
// Nothing on the page loads from, or links to, the official domain: no fonts,
// no images, no hrefs. The pool domain must keep working after the brand
// domain is blocked, and the page must not hand a censor the brand hostname.
// The logo is therefore a text wordmark.
//
// Same-origin staging: `?brand=<pool hostname>` overrides the hostname lookup
// so a copy deployed under another name can be exercised before the pool
// domains are bound. It only selects a TABLE entry, never a different bucket.

// [2026-09-13 brand prefix] All eleven brands. `app` is the R2 key prefix
// (= fjolsky-downloads TABLE[].app), `dl` the last-resort fallback, `macApp`
// the name the notarized .dmg installs (BuddhaJumpWall; "<Brand> for Mac"
// for the forks), `names` what the Chinese pages call the brand (the app's
// own zh names; BuddhaJump is 佛跳牆 per the owner). was: BuddhaJump only --
/* [2026-09-13] was:
const BRANDS = {
  buddhajump: {
    name: "BuddhaJump",
    app: "buddhajump",                 // R2 key prefix, = fjolsky-downloads TABLE[].app
    dl: "https://dl.buddhajump.xyz",   // last-resort fallback when R2 has no manifest
    macApp: "BuddhaJumpWall",          // the notarized .dmg installs this app name
    // [2026-09-13] Chinese readers know the brand as 佛跳牆 (owner). The macOS
    // bundle has no Chinese localization (Finder / System Settings show the
    // English name), so the macOS note keeps it in parentheses.
    names: { "zh-tw": "佛跳牆", "zh-hk": "佛跳牆", "zh-sg": "佛跳墙" },
    macApps: { "zh-tw": "佛跳牆（BuddhaJumpWall）", "zh-hk": "佛跳牆（BuddhaJumpWall）", "zh-sg": "佛跳墙（BuddhaJumpWall）" },
  },
};
*/
const BRANDS = {
  buddhajump: {
    name: "BuddhaJump",
    app: "buddhajump",
    dl: "https://dl.buddhajump.xyz",
    macApp: "BuddhaJumpWall",
    names: { "zh-tw": "佛跳牆", "zh-hk": "佛跳牆", "zh-sg": "佛跳墙" },
    macApps: { "zh-tw": "佛跳牆（BuddhaJumpWall）", "zh-hk": "佛跳牆（BuddhaJumpWall）", "zh-sg": "佛跳墙（BuddhaJumpWall）" },
  },
  kamevpn: { name: "KameVPN", app: "kamevpn", dl: "https://dl.kamevpn.xyz", macApp: "KameVPN for Mac",
    names: { "zh-tw": "龜龜加速", "zh-hk": "龜龜加速", "zh-sg": "龟龟加速" } },
  aiglefree: { name: "AigleFree", app: "aiglefree", dl: "https://dl.aiglefree.xyz", macApp: "AigleFree for Mac",
    names: { "zh-tw": "雄鷹加速", "zh-hk": "雄鷹加速", "zh-sg": "雄鹰加速" } },
  goddessvpn: { name: "GoddessVPN", app: "goddessvpn", dl: "https://dl.goddessv.xyz", macApp: "GoddessVPN for Mac",
    names: { "zh-tw": "女神加速", "zh-hk": "女神加速", "zh-sg": "女神加速" } },
  libertygate: { name: "LibertyGate", app: "libertygate", dl: "https://dl.libertygatevpn.xyz", macApp: "LibertyGate for Mac",
    names: { "zh-tw": "自由門加速", "zh-hk": "自由門加速", "zh-sg": "自由门加速" } },
  maschvpn: { name: "MaschVPN", app: "maschvpn", dl: "https://dl.maschvpn.xyz", macApp: "MaschVPN for Mac",
    names: { "zh-tw": "假面紳士加速", "zh-hk": "假面紳士加速", "zh-sg": "假面绅士加速" } },
  maskaura: { name: "MaskAura", app: "maskaura", dl: "https://dl.maskaura.xyz", macApp: "MaskAura for Mac",
    names: { "zh-tw": "假面女郎加速", "zh-hk": "假面女郎加速", "zh-sg": "假面女郎加速" } },
  ninjashield: { name: "NinjaShield", app: "ninjashield", dl: "https://dl.ninjashield.xyz", macApp: "NinjaShield for Mac",
    names: { "zh-tw": "忍者加速", "zh-hk": "忍者加速", "zh-sg": "忍者加速" } },
  openbridge: { name: "OpenBridge", app: "openbridge", dl: "https://dl.openbridgeapp.xyz", macApp: "OpenBridge for Mac",
    names: { "zh-tw": "開放橋加速", "zh-hk": "開放橋加速", "zh-sg": "开放桥加速" } },
  "00000vpn": { name: "00000VPN", app: "00000vpn", dl: "https://dl.00000vpn.com", macApp: "00000VPN for Mac" },
  "88888vpn": { name: "88888VPN", app: "88888vpn", dl: "https://dl.88888vpn.com", macApp: "88888VPN for Mac" },
};

// [2026-09-13 brand prefix] Owner's rule: the first four letters of the brand
// name, each as its 1-based alphabet position in two digits (a=01 ... z=26;
// the digits continue the base-36 alphabet, 0=27 ... 9=36, for the two
// numeric brands). Precomputed, never derived at request time; the same
// table is Constants.referralShortPrefix in every app. Eight digits can never
// collide with a six-character code, so the router tells them apart by shape.
const PREFIXES = {
  "02210404": "buddhajump",   // Budd
  "11011305": "kamevpn",      // Kame
  "01090712": "aiglefree",    // Aigl
  "07150404": "goddessvpn",   // Godd
  "12090205": "libertygate",  // Libe
  "13011903": "maschvpn",     // Masc
  "13011911": "maskaura",     // Mask
  "14091410": "ninjashield",  // Ninj
  "15160514": "openbridge",   // Open
  "27272727": "00000vpn",     // 0000
  "35353535": "88888vpn",     // 8888
};
const PREFIX_RE = /^[0-9]{8}$/;

// [2026-09-13] Brand and mac-app names in the page's language (fall back to
// the Latin names).
function brandName(brand, lang) {
  return (brand.names && brand.names[lang]) || brand.name;
}
function macAppName(brand, lang) {
  return (brand.macApps && brand.macApps[lang]) || brand.macApp;
}

// Pool hostname -> brand key. Rotation order and retirement dates live in hydra
// (RuleConfig.referral_short_domains); this table only says which brand a
// hostname belongs to. NEVER list an api.<digits>.xyz API-endpoint domain here.
// [2026-09-13 brand prefix] Since every pool domain serves every brand, this
// is now "is this a pool domain, and whose are its prefix-less legacy links".
const TABLE = {
  "109238784623.shop": "buddhajump",
  "238423904823.shop": "buddhajump",
  "542758625546.shop": "buddhajump",
  "109238784623.xyz": "buddhajump",
  "238423904823.xyz": "buddhajump",
  "542758625546.xyz": "buddhajump",
};

const PLATFORMS = ["android", "windows", "macos"];

// [copied from fjolsky-downloads] Content types for the R2 path.
const CONTENT_TYPE = {
  android: "application/vnd.android.package-archive",
  windows: "application/zip",
  macos: "application/x-apple-diskimage",
};

// The R2 manifest is tiny and changes only on release; cache it briefly at
// the edge so a burst of downloads is one R2 read, not thousands.
const MANIFEST_TTL = 60;

const CODE_RE = /^[0-9A-Za-z]{6}$/;

// Copy is the official site's own download-section wording (assets/locales),
// so the landing page never says anything the site does not. Taiwan copy
// deliberately never uses the word 「梯子」.
// [2026-09-13] The table below is GENERATED from the site's locale files by
// ../gen-referral-i18n.mjs (all 28 site locales, menu order, native names,
// RTL flags); edit the generator, not this block. It used to be a hand-written
// three-locale table:
/* [2026-09-13] was:
const I18N = {
  "zh-tw": {
    htmlLang: "zh-Hant",
    codeLabel: "你的推薦碼",
    copy: "複製推薦碼",
    copied: "已複製",
    howTo: "安裝並開啟 App 後，在註冊頁填入這個推薦碼。",
    title: "下載應用程式",
    description: "取得適用於您裝置的應用程式。請在下方選擇您的平台。",
    detected: "偵測到你正在使用 {platform}",
    downloadNow: "立即下載",
    directDescription: "不需要商店帳號：下載安裝檔後直接執行。不會自動更新，新版本請回到這裡下載。",
    comingSoon: "即將上架",
    macosNote: "首次使用：把 {macApp} 拖到「應用程式」並開啟 → 點「連線」→ 在「系統設定 → 一般 → 登入項目與延伸功能 → 網路延伸功能」允許「{macApp} Tunnel」系統延伸功能 → 允許加入 VPN 設定「{macApp}」。只需一次，之後一鍵連線。",
    platforms: { android: "Android", windows: "Windows", macos: "macOS", ios: "iOS" },
    files: { android: "APK 安裝檔", windows: "ZIP 免安裝", macos: "DMG 安裝檔", ios: "App Store" },
  },
  "zh-sg": {
    htmlLang: "zh-Hans",
    codeLabel: "你的推荐码",
    copy: "复制推荐码",
    copied: "已复制",
    howTo: "安装并打开 App 后，在注册页填入这个推荐码。",
    title: "下载应用",
    description: "获取适用于您设备的应用。请选择您的平台。",
    detected: "检测到你正在使用 {platform}",
    downloadNow: "立即下载",
    directDescription: "无需商店账号：下载安装包后直接运行。不会自动更新，新版本请回到这里下载。",
    comingSoon: "即将上架",
    macosNote: "首次使用：把 {macApp} 拖到“应用程序”并打开 → 点“连接” → 在“系统设置 → 通用 → 登录项与扩展 → 网络扩展”里允许“{macApp} Tunnel”系统扩展 → 允许添加 VPN 配置“{macApp}”。只需一次，以后一键连接。",
    platforms: { android: "Android", windows: "Windows", macos: "macOS", ios: "iOS" },
    files: { android: "APK 安装包", windows: "ZIP 免安装", macos: "DMG 安装包", ios: "App Store" },
  },
  en: {
    htmlLang: "en",
    codeLabel: "Your referral code",
    copy: "Copy code",
    copied: "Copied",
    howTo: "After installing and opening the app, enter this referral code on the sign-up page.",
    title: "Download App",
    description: "Get the app for your device. Choose your platform below.",
    detected: "You appear to be on {platform}",
    downloadNow: "Download Now",
    directDescription: "No store account needed: download the installer and run it. Updates are not automatic — come back here for new versions.",
    comingSoon: "Coming soon",
    macosNote: "First launch: drag {macApp} into Applications and open it → press Connect → allow the “{macApp} Tunnel” system extension in System Settings (General › Login Items & Extensions › Network Extensions) → allow the “{macApp}” VPN configuration. Done once; later connects are one click.",
    platforms: { android: "Android", windows: "Windows", macos: "macOS", ios: "iOS" },
    files: { android: "APK installer", windows: "ZIP, no installer", macos: "DMG installer", ios: "App Store" },
  },
};
*/
// BEGIN generated by gen-referral-i18n.mjs -- do not edit by hand, re-run the generator
// Source: ../../../apps/buddhajump/web/assets/locales (28 locales), 2026-09-13.
const LOCALES = ["en","fil","fr","de","id","it","jv","ms","pt","es","tr","vi","zh-sg","zh-tw","zh-hk","bn","my","km","hi","ja","ko","ru","ta","te","th","ar","fa","ur"];
const I18N = {
  "en": {
    "htmlLang": "en",
    "nativeName": "English",
    "rtl": false,
    "codeLabel": "Your referral code",
    "copy": "Copy",
    "copied": "Copied",
    "howTo": "After installing, enter this code on the sign-up page.",
    "title": "Download App",
    "description": "Get the app for your device. Choose your platform below.",
    "detected": "We detected you're using {platform}.",
    "downloadNow": "Download Now",
    "directDescription": "No store account needed: download the installer and run it. Updates are not automatic — come back here for new versions.",
    "comingSoon": "Coming soon",
    "macosNote": "First launch: drag {macApp} into Applications and open it → press Connect → allow the “{macApp} Tunnel” system extension in System Settings (General › Login Items & Extensions › Network Extensions) → allow the “{macApp}” VPN configuration. Done once; later connects are one click.",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "APK installer",
      "windows": "ZIP, no installer",
      "macos": "DMG installer",
      "ios": "App Store"
    }
  },
  "fil": {
    "htmlLang": "fil",
    "nativeName": "Filipino",
    "rtl": false,
    "codeLabel": "Ang iyong referral code",
    "copy": "Kopyahin",
    "copied": "Nakopya",
    "howTo": "Pagkatapos i-install, ilagay ang code na ito sa pahina ng pag-sign up.",
    "title": "I-download ang App",
    "description": "Kunin ang app para sa iyong device. Piliin ang iyong platform sa ibaba.",
    "detected": "Nakita namin na gumagamit ka ng {platform}.",
    "downloadNow": "I-download Ngayon",
    "directDescription": "Hindi kailangan ng store account: i-download ang installer at patakbuhin ito. Hindi awtomatiko ang mga update — bumalik dito para sa mga bagong bersyon.",
    "comingSoon": "Malapit na",
    "macosNote": "Unang beses: i-drag ang {macApp} sa folder na Applications at buksan → pindutin ang Connect → payagan ang system extension na “{macApp} Tunnel” sa System Settings (General › Login Items & Extensions › Network Extensions) → payagan ang VPN configuration na “{macApp}”. Isang beses lang; pagkatapos ay isang click na lang.",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "APK installer",
      "windows": "ZIP, walang installer",
      "macos": "DMG installer",
      "ios": "App Store"
    }
  },
  "fr": {
    "htmlLang": "fr",
    "nativeName": "Français",
    "rtl": false,
    "codeLabel": "Votre code de parrainage",
    "copy": "Copier",
    "copied": "Copié",
    "howTo": "Après l'installation, saisissez ce code sur la page d'inscription.",
    "title": "Télécharger l'application",
    "description": "Obtenez l'application pour votre appareil. Choisissez votre plateforme ci-dessous.",
    "detected": "Nous avons détecté que vous utilisez {platform}.",
    "downloadNow": "Télécharger maintenant",
    "directDescription": "Aucun compte de boutique nécessaire : téléchargez le programme d’installation et lancez-le. Les mises à jour ne sont pas automatiques — revenez ici pour les nouvelles versions.",
    "comingSoon": "Bientôt disponible",
    "macosNote": "Premier lancement : glissez {macApp} dans Applications et ouvrez-le → cliquez sur Connecter → autorisez l’extension système « {macApp} Tunnel » dans Réglages Système (Général › Éléments de connexion et extensions › Extensions réseau) → autorisez la configuration VPN « {macApp} ». Une seule fois ; ensuite un clic suffit.",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "Installateur APK",
      "windows": "ZIP, sans installateur",
      "macos": "Installateur DMG",
      "ios": "App Store"
    }
  },
  "de": {
    "htmlLang": "de",
    "nativeName": "Deutsch",
    "rtl": false,
    "codeLabel": "Ihr Empfehlungscode",
    "copy": "Kopieren",
    "copied": "Kopiert",
    "howTo": "Geben Sie diesen Code nach der Installation auf der Registrierungsseite ein.",
    "title": "App herunterladen",
    "description": "Holen Sie sich die App für Ihr Gerät. Wählen Sie unten Ihre Plattform.",
    "detected": "Wir haben erkannt, dass Sie {platform} verwenden.",
    "downloadNow": "Jetzt herunterladen",
    "directDescription": "Kein Store-Konto nötig: Laden Sie das Installationspaket herunter und führen Sie es aus. Updates erfolgen nicht automatisch – neue Versionen finden Sie wieder hier.",
    "comingSoon": "Demnächst verfügbar",
    "macosNote": "Beim ersten Start: {macApp} in „Programme“ ziehen und öffnen → „Verbinden“ drücken → in den Systemeinstellungen (Allgemein › Anmeldeobjekte & Erweiterungen › Netzwerkerweiterungen) „{macApp} Tunnel“ erlauben → die VPN-Konfiguration „{macApp}“ erlauben. Nur einmal nötig, danach genügt ein Klick.",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "APK-Installer",
      "windows": "ZIP, ohne Installer",
      "macos": "DMG-Installer",
      "ios": "App Store"
    }
  },
  "id": {
    "htmlLang": "id",
    "nativeName": "Bahasa Indonesia",
    "rtl": false,
    "codeLabel": "Kode referral Anda",
    "copy": "Salin",
    "copied": "Tersalin",
    "howTo": "Setelah memasang, masukkan kode ini di halaman pendaftaran.",
    "title": "Unduh Aplikasi",
    "description": "Dapatkan aplikasi untuk perangkat Anda. Pilih platform di bawah.",
    "detected": "Kami mendeteksi Anda menggunakan {platform}.",
    "downloadNow": "Unduh Sekarang",
    "directDescription": "Tidak perlu akun toko: unduh penginstal lalu jalankan. Pembaruan tidak otomatis — kembali ke sini untuk versi baru.",
    "comingSoon": "Segera hadir",
    "macosNote": "Pertama kali: seret {macApp} ke folder Applications lalu buka → tekan Connect → izinkan ekstensi sistem “{macApp} Tunnel” di System Settings (General › Login Items & Extensions › Network Extensions) → izinkan konfigurasi VPN “{macApp}”. Cukup sekali; selanjutnya satu klik.",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "Pemasang APK",
      "windows": "ZIP, tanpa pemasang",
      "macos": "Pemasang DMG",
      "ios": "App Store"
    }
  },
  "it": {
    "htmlLang": "it",
    "nativeName": "Italiano",
    "rtl": false,
    "codeLabel": "Il tuo codice referral",
    "copy": "Copia",
    "copied": "Copiato",
    "howTo": "Dopo l'installazione, inserisci questo codice nella pagina di registrazione.",
    "title": "Scarica l'app",
    "description": "Ottieni l'app per il tuo dispositivo. Scegli la tua piattaforma qui sotto.",
    "detected": "Abbiamo rilevato che stai usando {platform}.",
    "downloadNow": "Scarica ora",
    "directDescription": "Non serve un account dello store: scarica il programma di installazione e avvialo. Gli aggiornamenti non sono automatici: torna qui per le nuove versioni.",
    "comingSoon": "Prossimamente",
    "macosNote": "Primo avvio: trascina {macApp} in Applicazioni e aprilo → premi Connetti → consenti l’estensione di sistema «{macApp} Tunnel» in Impostazioni di Sistema (Generali › Elementi di login ed estensioni › Estensioni di rete) → consenti la configurazione VPN «{macApp}». Solo la prima volta; poi basta un clic.",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "Installer APK",
      "windows": "ZIP, senza installer",
      "macos": "Installer DMG",
      "ios": "App Store"
    }
  },
  "jv": {
    "htmlLang": "jv",
    "nativeName": "Basa Jawa",
    "rtl": false,
    "codeLabel": "Kode referral sampeyan",
    "copy": "Salin",
    "copied": "Wis disalin",
    "howTo": "Sawise diinstal, lebokake kode iki ing kaca ndhaftar.",
    "title": "Unduh Aplikasi",
    "description": "Entuk aplikasi kanggo piranti sampeyan. Pilih platform ing ngisor iki.",
    "detected": "Kita ndeteksi sampeyan nganggo {platform}.",
    "downloadNow": "Unduh Saiki",
    "directDescription": "Ora perlu akun toko: undhuh installer banjur jalanake. Update ora otomatis — bali mrene kanggo versi anyar.",
    "comingSoon": "Enggal teka",
    "macosNote": "Kaping pisanan: seret {macApp} menyang folder Applications banjur bukak → pencet Connect → idinake ekstensi sistem “{macApp} Tunnel” ing System Settings (General › Login Items & Extensions › Network Extensions) → idinake konfigurasi VPN “{macApp}”. Mung sepisan; sabanjure cukup sak klik.",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "Installer APK",
      "windows": "ZIP, tanpa installer",
      "macos": "Installer DMG",
      "ios": "App Store"
    }
  },
  "ms": {
    "htmlLang": "ms",
    "nativeName": "Bahasa Melayu",
    "rtl": false,
    "codeLabel": "Kod rujukan anda",
    "copy": "Salin",
    "copied": "Disalin",
    "howTo": "Selepas memasang, masukkan kod ini di halaman pendaftaran.",
    "title": "Muat Turun Aplikasi",
    "description": "Dapatkan aplikasi untuk peranti anda. Pilih platform di bawah.",
    "detected": "Kami mengesan anda menggunakan {platform}.",
    "downloadNow": "Muat Turun Sekarang",
    "directDescription": "Tidak perlu akaun gedung: muat turun pemasang dan jalankannya. Kemas kini tidak automatik — kembali ke sini untuk versi baharu.",
    "comingSoon": "Akan datang",
    "macosNote": "Kali pertama: seret {macApp} ke folder Applications dan buka → tekan Connect → benarkan sambungan sistem “{macApp} Tunnel” dalam System Settings (General › Login Items & Extensions › Network Extensions) → benarkan konfigurasi VPN “{macApp}”. Sekali sahaja; selepas itu satu klik.",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "Pemasang APK",
      "windows": "ZIP, tanpa pemasang",
      "macos": "Pemasang DMG",
      "ios": "App Store"
    }
  },
  "pt": {
    "htmlLang": "pt",
    "nativeName": "Português",
    "rtl": false,
    "codeLabel": "O seu código de indicação",
    "copy": "Copiar",
    "copied": "Copiado",
    "howTo": "Depois de instalar, insira este código na página de cadastro.",
    "title": "Transferir aplicação",
    "description": "Obtenha a aplicação para o seu dispositivo. Escolha a sua plataforma abaixo.",
    "detected": "Detetámos que está a usar {platform}.",
    "downloadNow": "Transferir agora",
    "directDescription": "Não precisa de conta na loja: transfira o instalador e execute-o. As atualizações não são automáticas — volte aqui para obter novas versões.",
    "comingSoon": "Brevemente",
    "macosNote": "Primeira execução: arraste o {macApp} para Aplicações e abra-o → carregue em Ligar → autorize a extensão de sistema «{macApp} Tunnel» nas Definições do Sistema (Geral › Itens de início de sessão e extensões › Extensões de rede) → autorize a configuração VPN «{macApp}». Só uma vez; depois basta um clique.",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "Instalador APK",
      "windows": "ZIP, sem instalador",
      "macos": "Instalador DMG",
      "ios": "App Store"
    }
  },
  "es": {
    "htmlLang": "es",
    "nativeName": "Español",
    "rtl": false,
    "codeLabel": "Tu código de referido",
    "copy": "Copiar",
    "copied": "Copiado",
    "howTo": "Después de instalar, introduce este código en la página de registro.",
    "title": "Descargar aplicación",
    "description": "Obtén la aplicación para tu dispositivo. Elige tu plataforma a continuación.",
    "detected": "Detectamos que estás usando {platform}.",
    "downloadNow": "Descargar ahora",
    "directDescription": "No necesitas cuenta de tienda: descarga el instalador y ejecútalo. No se actualiza automáticamente; vuelve aquí para obtener versiones nuevas.",
    "comingSoon": "Próximamente",
    "macosNote": "Primer inicio: arrastra {macApp} a Aplicaciones y ábrelo → pulsa Conectar → permite la extensión del sistema «{macApp} Tunnel» en Ajustes del Sistema (General › Ítems de inicio y extensiones › Extensiones de red) → permite la configuración VPN «{macApp}». Solo una vez; después basta un clic.",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "Instalador APK",
      "windows": "ZIP, sin instalador",
      "macos": "Instalador DMG",
      "ios": "App Store"
    }
  },
  "tr": {
    "htmlLang": "tr",
    "nativeName": "Türkçe",
    "rtl": false,
    "codeLabel": "Tavsiye kodunuz",
    "copy": "Kopyala",
    "copied": "Kopyalandı",
    "howTo": "Kurulumdan sonra bu kodu kayıt sayfasına girin.",
    "title": "Uygulamayı İndir",
    "description": "Cihazınız için uygulamayı edinin. Aşağıdan platformunuzu seçin.",
    "detected": "{platform} kullandığınızı tespit ettik.",
    "downloadNow": "Şimdi İndir",
    "directDescription": "Mağaza hesabı gerekmez: yükleyiciyi indirip çalıştırın. Güncellemeler otomatik değildir; yeni sürümler için buraya dönün.",
    "comingSoon": "Çok yakında",
    "macosNote": "İlk açılışta: {macApp}’u Uygulamalar klasörüne sürükleyip açın → Bağlan’a basın → Sistem Ayarları’nda (Genel › Giriş Öğeleri ve Uzantılar › Ağ Uzantıları) “{macApp} Tunnel” sistem uzantısına izin verin → “{macApp}” VPN yapılandırmasına izin verin. Yalnızca bir kez; sonrasında tek tıkla bağlanır.",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "APK yükleyici",
      "windows": "ZIP, kurulum gerekmez",
      "macos": "DMG yükleyici",
      "ios": "App Store"
    }
  },
  "vi": {
    "htmlLang": "vi",
    "nativeName": "Tiếng Việt",
    "rtl": false,
    "codeLabel": "Mã giới thiệu của bạn",
    "copy": "Sao chép",
    "copied": "Đã sao chép",
    "howTo": "Sau khi cài đặt, hãy nhập mã này ở trang đăng ký.",
    "title": "Tải ứng dụng",
    "description": "Tải ứng dụng cho thiết bị của bạn. Chọn nền tảng bên dưới.",
    "detected": "Chúng tôi phát hiện bạn đang sử dụng {platform}.",
    "downloadNow": "Tải ngay",
    "directDescription": "Không cần tài khoản cửa hàng: tải bộ cài về và chạy. Không tự động cập nhật — hãy quay lại đây để lấy phiên bản mới.",
    "comingSoon": "Sắp ra mắt",
    "macosNote": "Lần đầu: kéo {macApp} vào thư mục Applications rồi mở → bấm Kết nối → cho phép tiện ích hệ thống “{macApp} Tunnel” trong Cài đặt Hệ thống (Cài đặt chung › Mục đăng nhập & Tiện ích › Tiện ích mạng) → cho phép cấu hình VPN “{macApp}”. Chỉ một lần; sau đó chỉ cần một cú nhấp.",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "Bộ cài APK",
      "windows": "ZIP, không cần cài đặt",
      "macos": "Bộ cài DMG",
      "ios": "App Store"
    }
  },
  "zh-sg": {
    "htmlLang": "zh-Hans-SG",
    "nativeName": "简体中文（新加坡）",
    "rtl": false,
    "codeLabel": "你的推荐码",
    "copy": "复制",
    "copied": "已复制",
    "howTo": "安装后，请在注册页面输入此推荐码。",
    "title": "下载应用",
    "description": "获取适用于您设备的应用。请选择您的平台。",
    "detected": "检测到您正在使用 {platform}。",
    "downloadNow": "立即下载",
    "directDescription": "无需商店账号：下载安装包后直接运行。不会自动更新，新版本请回到这里下载。",
    "comingSoon": "即将上架",
    "macosNote": "首次使用：把 {macApp} 拖到“应用程序”并打开 → 点“连接” → 在“系统设置 → 通用 → 登录项与扩展 → 网络扩展”里允许“{macApp} Tunnel”系统扩展 → 允许添加 VPN 配置“{macApp}”。只需一次，以后一键连接。",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "APK 安装包",
      "windows": "ZIP 免安装",
      "macos": "DMG 安装包",
      "ios": "App Store"
    }
  },
  "zh-tw": {
    "htmlLang": "zh-Hant-TW",
    "nativeName": "繁體中文",
    "rtl": false,
    "codeLabel": "你的推薦碼",
    "copy": "複製",
    "copied": "已複製",
    "howTo": "安裝後，請在註冊頁面輸入此推薦碼。",
    "title": "下載應用程式",
    "description": "取得適用於您裝置的應用程式。請在下方選擇您的平台。",
    "detected": "我們偵測到您正在使用 {platform}。",
    "downloadNow": "立即下載",
    "directDescription": "不需要商店帳號：下載安裝檔後直接執行。不會自動更新，新版本請回到這裡下載。",
    "comingSoon": "即將上架",
    "macosNote": "首次使用：把 {macApp} 拖到「應用程式」並開啟 → 點「連線」→ 在「系統設定 → 一般 → 登入項目與延伸功能 → 網路延伸功能」允許「{macApp} Tunnel」系統延伸功能 → 允許加入 VPN 設定「{macApp}」。只需一次，之後一鍵連線。",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "APK 安裝檔",
      "windows": "ZIP 免安裝",
      "macos": "DMG 安裝檔",
      "ios": "App Store"
    }
  },
  "zh-hk": {
    "htmlLang": "zh-Hant-HK",
    "nativeName": "粵語",
    "rtl": false,
    "codeLabel": "你嘅推薦碼",
    "copy": "複製",
    "copied": "已複製",
    "howTo": "裝好之後，喺註冊頁面輸入呢個推薦碼。",
    "title": "下載應用程式",
    "description": "攞適合你裝置嘅應用程式。喺下面揀你嘅平台。",
    "detected": "我哋偵測到你用緊 {platform}。",
    "downloadNow": "即刻下載",
    "directDescription": "唔使商店帳號：下載安裝檔之後直接執行。唔會自動更新，有新版本請返嚟呢度下載。",
    "comingSoon": "即將上架",
    "macosNote": "第一次用：將 {macApp} 拖去「應用程式」再開啟 → 撳「連接」→ 喺「系統設定 → 一般 → 登入項目與擴展 → 網絡擴展」允許「{macApp} Tunnel」系統擴展 → 允許加入 VPN 設定「{macApp}」。做一次就得，之後一撳即連。",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "APK 安裝檔",
      "windows": "ZIP 免安裝",
      "macos": "DMG 安裝檔",
      "ios": "App Store"
    }
  },
  "bn": {
    "htmlLang": "bn",
    "nativeName": "বাংলা",
    "rtl": false,
    "codeLabel": "আপনার রেফারেল কোড",
    "copy": "কপি করুন",
    "copied": "কপি হয়েছে",
    "howTo": "ইনস্টল করার পর সাইন-আপ পেজে এই কোডটি লিখুন।",
    "title": "অ্যাপ ডাউনলোড করুন",
    "description": "আপনার ডিভাইসের জন্য অ্যাপ পান। নীচে আপনার প্ল্যাটফর্ম বেছে নিন।",
    "detected": "আমরা দেখেছি আপনি {platform} ব্যবহার করছেন।",
    "downloadNow": "এখনই ডাউনলোড করুন",
    "directDescription": "স্টোর অ্যাকাউন্ট লাগবে না: ইনস্টলার ডাউনলোড করে চালান। আপডেট স্বয়ংক্রিয় নয় — নতুন সংস্করণের জন্য এখানে ফিরে আসুন।",
    "comingSoon": "শীঘ্রই আসছে",
    "macosNote": "প্রথমবার: {macApp}-কে Applications ফোল্ডারে টেনে এনে খুলুন → Connect চাপুন → System Settings (General › Login Items & Extensions › Network Extensions)-এ “{macApp} Tunnel” সিস্টেম এক্সটেনশন অনুমোদন করুন → VPN কনফিগারেশন “{macApp}” যোগ করার অনুমতি দিন। একবারই; পরে এক ক্লিকে সংযোগ।",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "APK ইনস্টলার",
      "windows": "ZIP, ইনস্টলার ছাড়া",
      "macos": "DMG ইনস্টলার",
      "ios": "App Store"
    }
  },
  "my": {
    "htmlLang": "my",
    "nativeName": "မြန်မာဘာသာ",
    "rtl": false,
    "codeLabel": "သင့် ရည်ညွှန်းကုဒ်",
    "copy": "ကူးယူရန်",
    "copied": "ကူးယူပြီး",
    "howTo": "ထည့်သွင်းပြီးနောက် အကောင့်ဖွင့်စာမျက်နှာတွင် ဤကုဒ်ကို ထည့်ပါ။",
    "title": "အက်ပ် ဒေါင်းလုဒ်",
    "description": "သင့်ကိရိယာအတွက် အက်ပ်ကို ရယူပါ။ အောက်ပါ ပလက်ဖောင်းကို ရွေးချယ်ပါ။",
    "detected": "သင် {platform} အသုံးပြုနေကြောင်း ကျွန်ုပ်တို့ တွေ့ရှိပါသည်။",
    "downloadNow": "ယခု ဒေါင်းလုဒ်လုပ်ပါ",
    "directDescription": "စတိုးအကောင့် မလိုအပ်ပါ — installer ကို ဒေါင်းလုဒ်လုပ်ပြီး ဖွင့်ပါ။ အပ်ဒိတ်များ အလိုအလျောက် မဟုတ်ပါ — ဗားရှင်းအသစ်အတွက် ဤနေရာသို့ ပြန်လာပါ။",
    "comingSoon": "မကြာမီ ရောက်ရှိမည်",
    "macosNote": "ပထမဆုံးအကြိမ် — {macApp} ကို Applications ဖိုင်တွဲထဲ ဆွဲထည့်ပြီး ဖွင့်ပါ → Connect ကို နှိပ်ပါ → System Settings (General › Login Items & Extensions › Network Extensions) တွင် “{macApp} Tunnel” စနစ်တိုးချဲ့မှုကို ခွင့်ပြုပါ → VPN ဖွဲ့စည်းမှု “{macApp}” ထည့်ရန် ခွင့်ပြုပါ။ တစ်ကြိမ်သာ လိုအပ်ပြီး နောက်ပိုင်း တစ်ချက်နှိပ်ရုံဖြင့် ချိတ်ဆက်နိုင်သည်။",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "APK ထည့်သွင်းဖိုင်",
      "windows": "ZIP၊ ထည့်သွင်းစရာမလို",
      "macos": "DMG ထည့်သွင်းဖိုင်",
      "ios": "App Store"
    }
  },
  "km": {
    "htmlLang": "km",
    "nativeName": "ភាសាខ្មែរ",
    "rtl": false,
    "codeLabel": "កូដណែនាំរបស់អ្នក",
    "copy": "ចម្លង",
    "copied": "បានចម្លង",
    "howTo": "បន្ទាប់ពីដំឡើងរួច សូមបញ្ចូលកូដនេះនៅទំព័រចុះឈ្មោះ។",
    "title": "ទាញយកកម្មវិធី",
    "description": "ទាញយកកម្មវិធីសម្រាប់ឧបករណ៍របស់អ្នក។ ជ្រើសរើសវេទិកាខាងក្រោម។",
    "detected": "យើងរកឃើញថាអ្នកកំពុងប្រើ {platform}។",
    "downloadNow": "ទាញយកឥឡូវ",
    "directDescription": "មិនត្រូវការគណនីហាងទេ៖ ទាញយកកម្មវិធីដំឡើង រួចដំណើរការវា។ មិនអាប់ដេតដោយស្វ័យប្រវត្តិទេ — សូមត្រឡប់មកទីនេះវិញសម្រាប់កំណែថ្មី។",
    "comingSoon": "ឆាប់ៗនេះ",
    "macosNote": "លើកដំបូង៖ អូស {macApp} ទៅថត Applications រួចបើក → ចុច Connect → អនុញ្ញាតផ្នែកបន្ថែមប្រព័ន្ធ “{macApp} Tunnel” នៅក្នុង System Settings (General › Login Items & Extensions › Network Extensions) → អនុញ្ញាតការកំណត់ VPN “{macApp}”។ ធ្វើតែម្ដង បន្ទាប់មកចុចម្ដងក៏ភ្ជាប់បាន។",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "កម្មវិធីដំឡើង APK",
      "windows": "ZIP មិនចាំបាច់ដំឡើង",
      "macos": "កម្មវិធីដំឡើង DMG",
      "ios": "App Store"
    }
  },
  "hi": {
    "htmlLang": "hi",
    "nativeName": "हिन्दी",
    "rtl": false,
    "codeLabel": "आपका रेफ़रल कोड",
    "copy": "कॉपी करें",
    "copied": "कॉपी हो गया",
    "howTo": "इंस्टॉल करने के बाद साइन-अप पेज पर यह कोड दर्ज करें।",
    "title": "ऐप डाउनलोड करें",
    "description": "अपने डिवाइस के लिए ऐप प्राप्त करें। नीचे अपना प्लेटफॉर्म चुनें।",
    "detected": "हमने पाया कि आप {platform} का उपयोग कर रहे हैं।",
    "downloadNow": "अभी डाउनलोड करें",
    "directDescription": "स्टोर खाते की ज़रूरत नहीं: इंस्टॉलर डाउनलोड करके चलाएँ। अपडेट अपने आप नहीं होते — नए संस्करण के लिए यहाँ वापस आएँ।",
    "comingSoon": "जल्द आ रहा है",
    "macosNote": "पहली बार: {macApp} को Applications फ़ोल्डर में खींचकर खोलें → Connect दबाएँ → System Settings (General › Login Items & Extensions › Network Extensions) में “{macApp} Tunnel” सिस्टम एक्सटेंशन को अनुमति दें → VPN कॉन्फ़िगरेशन “{macApp}” जोड़ने की अनुमति दें। सिर्फ़ एक बार; उसके बाद एक क्लिक में कनेक्ट।",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "APK इंस्टॉलर",
      "windows": "ZIP, बिना इंस्टॉलर",
      "macos": "DMG इंस्टॉलर",
      "ios": "App Store"
    }
  },
  "ja": {
    "htmlLang": "ja",
    "nativeName": "日本語",
    "rtl": false,
    "codeLabel": "あなたの紹介コード",
    "copy": "コピー",
    "copied": "コピーしました",
    "howTo": "インストール後、登録ページでこのコードを入力してください。",
    "title": "アプリをダウンロード",
    "description": "お使いのデバイス用のアプリを入手しましょう。プラットフォームを選択してください。",
    "detected": "お使いのデバイスは {platform} です。",
    "downloadNow": "今すぐダウンロード",
    "directDescription": "ストアのアカウントは不要です。インストーラーをダウンロードして実行してください。自動更新はされないため、新しいバージョンはこのページから入手してください。",
    "comingSoon": "近日公開",
    "macosNote": "初回のみ：{macApp} を「アプリケーション」にドラッグして開く → 「接続」を押す → 「システム設定 › 一般 › ログイン項目と機能拡張 › ネットワーク機能拡張」で「{macApp} Tunnel」を許可 → VPN 構成「{macApp}」の追加を許可。以降はワンクリックで接続できます。",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "APK インストーラー",
      "windows": "ZIP（インストール不要）",
      "macos": "DMG インストーラー",
      "ios": "App Store"
    }
  },
  "ko": {
    "htmlLang": "ko",
    "nativeName": "한국어",
    "rtl": false,
    "codeLabel": "내 추천 코드",
    "copy": "복사",
    "copied": "복사됨",
    "howTo": "설치 후 가입 페이지에서 이 코드를 입력하세요.",
    "title": "앱 다운로드",
    "description": "기기에 맞는 앱을 받으세요. 아래에서 플랫폼을 선택하세요.",
    "detected": "{platform}을(를) 사용 중이시군요.",
    "downloadNow": "지금 다운로드",
    "directDescription": "스토어 계정이 필요 없습니다. 설치 파일을 내려받아 실행하세요. 자동 업데이트가 되지 않으므로 새 버전은 이 페이지에서 받아 주세요.",
    "comingSoon": "출시 예정",
    "macosNote": "처음 한 번만: {macApp}을 응용 프로그램 폴더로 옮겨 실행 → 연결 누르기 → 시스템 설정 › 일반 › 로그인 항목 및 확장 프로그램 › 네트워크 확장 프로그램에서 “{macApp} Tunnel” 허용 → VPN 구성 “{macApp}” 추가 허용. 이후에는 한 번의 클릭으로 연결됩니다.",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "APK 설치 파일",
      "windows": "ZIP, 설치 불필요",
      "macos": "DMG 설치 파일",
      "ios": "App Store"
    }
  },
  "ru": {
    "htmlLang": "ru",
    "nativeName": "Русский",
    "rtl": false,
    "codeLabel": "Ваш реферальный код",
    "copy": "Копировать",
    "copied": "Скопировано",
    "howTo": "После установки введите этот код на странице регистрации.",
    "title": "Скачать приложение",
    "description": "Получите приложение для своего устройства. Выберите платформу ниже.",
    "detected": "Мы определили, что вы используете {platform}.",
    "downloadNow": "Скачать",
    "directDescription": "Аккаунт магазина не нужен: скачайте установщик и запустите его. Обновления не автоматические — за новыми версиями возвращайтесь сюда.",
    "comingSoon": "Скоро",
    "macosNote": "При первом запуске: перетащите {macApp} в «Программы» и откройте → нажмите «Подключить» → разрешите системное расширение «{macApp} Tunnel» в Системных настройках (Основные › Объекты входа и расширения › Сетевые расширения) → разрешите конфигурацию VPN «{macApp}». Один раз; дальше — одним кликом.",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "Установщик APK",
      "windows": "ZIP, без установки",
      "macos": "Установщик DMG",
      "ios": "App Store"
    }
  },
  "ta": {
    "htmlLang": "ta",
    "nativeName": "தமிழ்",
    "rtl": false,
    "codeLabel": "உங்கள் பரிந்துரைக் குறியீடு",
    "copy": "நகலெடு",
    "copied": "நகலெடுக்கப்பட்டது",
    "howTo": "நிறுவிய பிறகு, பதிவுப் பக்கத்தில் இந்தக் குறியீட்டை உள்ளிடவும்.",
    "title": "செயலியைப் பதிவிறக்கம் செய்யுங்கள்",
    "description": "உங்கள் சாதனத்திற்கான செயலியைப் பெறுங்கள். கீழே உங்கள் பிளாட்ஃபார்மைத் தேர்வு செய்யுங்கள்.",
    "detected": "நீங்கள் {platform} பயன்படுத்துவதைக் கண்டறிந்தோம்.",
    "downloadNow": "இப்போது பதிவிறக்கம் செய்யுங்கள்",
    "directDescription": "ஸ்டோர் கணக்கு தேவையில்லை: நிறுவியைப் பதிவிறக்கி இயக்குங்கள். புதுப்பிப்புகள் தானாக நடக்காது — புதிய பதிப்புகளுக்கு இங்கே திரும்பி வாருங்கள்.",
    "comingSoon": "விரைவில்",
    "macosNote": "முதல் முறை: {macApp}-ஐ Applications கோப்புறைக்கு இழுத்துத் திறக்கவும் → Connect அழுத்தவும் → System Settings (General › Login Items & Extensions › Network Extensions)-இல் “{macApp} Tunnel” சிஸ்டம் நீட்டிப்பை அனுமதிக்கவும் → VPN உள்ளமைவு “{macApp}” சேர்க்க அனுமதிக்கவும். ஒரே ஒரு முறை; பின்னர் ஒரு கிளிக்கில் இணைப்பு.",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "APK நிறுவி",
      "windows": "ZIP, நிறுவல் தேவையில்லை",
      "macos": "DMG நிறுவி",
      "ios": "App Store"
    }
  },
  "te": {
    "htmlLang": "te",
    "nativeName": "తెలుగు",
    "rtl": false,
    "codeLabel": "మీ రిఫరల్ కోడ్",
    "copy": "కాపీ చేయి",
    "copied": "కాపీ చేయబడింది",
    "howTo": "ఇన్‌స్టాల్ చేసిన తర్వాత, సైన్-అప్ పేజీలో ఈ కోడ్‌ను నమోదు చేయండి.",
    "title": "యాప్ డౌన్‌లోడ్ చేయండి",
    "description": "మీ పరికరం కోసం యాప్ పొందండి. కింద మీ ప్లాట్‌ఫార్మ్‌ను ఎంచుకోండి.",
    "detected": "మీరు {platform} ఉపయోగిస్తున్నట్లు గుర్తించాము.",
    "downloadNow": "ఇప్పుడు డౌన్‌లోడ్ చేయండి",
    "directDescription": "స్టోర్ ఖాతా అవసరం లేదు: ఇన్‌స్టాలర్‌ను డౌన్‌లోడ్ చేసి రన్ చేయండి. అప్‌డేట్‌లు ఆటోమేటిక్ కావు — కొత్త వెర్షన్ల కోసం ఇక్కడికే తిరిగి రండి.",
    "comingSoon": "త్వరలో",
    "macosNote": "మొదటిసారి: {macApp}‌ను Applications ఫోల్డర్‌లోకి లాగి తెరవండి → Connect నొక్కండి → System Settings (General › Login Items & Extensions › Network Extensions)‌లో “{macApp} Tunnel” సిస్టమ్ ఎక్స్‌టెన్షన్‌ను అనుమతించండి → VPN కాన్ఫిగరేషన్ “{macApp}” జోడించడానికి అనుమతించండి. ఒక్కసారే; ఆ తర్వాత ఒక క్లిక్‌తో కనెక్ట్.",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "APK ఇన్‌స్టాలర్",
      "windows": "ZIP, ఇన్‌స్టాల్ అవసరం లేదు",
      "macos": "DMG ఇన్‌స్టాలర్",
      "ios": "App Store"
    }
  },
  "th": {
    "htmlLang": "th",
    "nativeName": "ไทย",
    "rtl": false,
    "codeLabel": "รหัสแนะนำของคุณ",
    "copy": "คัดลอก",
    "copied": "คัดลอกแล้ว",
    "howTo": "หลังติดตั้งแล้ว ให้กรอกรหัสนี้ในหน้าสมัครสมาชิก",
    "title": "ดาวน์โหลดแอป",
    "description": "ดาวน์โหลดแอปสำหรับอุปกรณ์ของคุณ เลือกแพลตฟอร์มด้านล่าง",
    "detected": "เราตรวจพบว่าคุณกำลังใช้ {platform}",
    "downloadNow": "ดาวน์โหลดเลย",
    "directDescription": "ไม่ต้องมีบัญชีสโตร์: ดาวน์โหลดตัวติดตั้งแล้วเปิดใช้งาน ไม่มีการอัปเดตอัตโนมัติ — กลับมาที่นี่เพื่อรับเวอร์ชันใหม่",
    "comingSoon": "เร็ว ๆ นี้",
    "macosNote": "ครั้งแรก: ลาก {macApp} ไปยังโฟลเดอร์ Applications แล้วเปิด → กด Connect → อนุญาตส่วนขยายระบบ “{macApp} Tunnel” ในการตั้งค่าระบบ (ทั่วไป › รายการเข้าสู่ระบบและส่วนขยาย › ส่วนขยายเครือข่าย) → อนุญาตการกำหนดค่า VPN “{macApp}” ทำครั้งเดียว หลังจากนั้นเชื่อมต่อได้ในคลิกเดียว",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "ตัวติดตั้ง APK",
      "windows": "ZIP ไม่ต้องติดตั้ง",
      "macos": "ตัวติดตั้ง DMG",
      "ios": "App Store"
    }
  },
  "ar": {
    "htmlLang": "ar",
    "nativeName": "العربية",
    "rtl": true,
    "codeLabel": "رمز الإحالة الخاص بك",
    "copy": "نسخ",
    "copied": "تم النسخ",
    "howTo": "بعد التثبيت، أدخل هذا الرمز في صفحة التسجيل.",
    "title": "تحميل التطبيق",
    "description": "احصل على التطبيق لجهازك. اختر منصتك أدناه.",
    "detected": "اكتشفنا أنك تستخدم {platform}.",
    "downloadNow": "تحميل الآن",
    "directDescription": "لا حاجة إلى حساب في المتجر: حمّل ملف التثبيت وشغّله. التحديثات ليست تلقائية، فعُد إلى هنا للحصول على الإصدارات الجديدة.",
    "comingSoon": "قريباً",
    "macosNote": "عند التشغيل الأول: اسحب {macApp} إلى مجلد التطبيقات وافتحه → اضغط «اتصال» → اسمح بامتداد النظام «{macApp} Tunnel» من إعدادات النظام (عام › عناصر تسجيل الدخول والامتدادات › امتدادات الشبكة) → اسمح بإضافة إعداد VPN «{macApp}». مرة واحدة فقط، وبعدها الاتصال بنقرة واحدة.",
    "platforms": {
      "android": "أندرويد",
      "windows": "ويندوز",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "مثبّت APK",
      "windows": "ZIP بدون تثبيت",
      "macos": "مثبّت DMG",
      "ios": "App Store"
    }
  },
  "fa": {
    "htmlLang": "fa",
    "nativeName": "فارسی",
    "rtl": true,
    "codeLabel": "کد معرفی شما",
    "copy": "کپی",
    "copied": "کپی شد",
    "howTo": "پس از نصب، این کد را در صفحه ثبت‌نام وارد کنید.",
    "title": "دانلود برنامه",
    "description": "برنامه را برای دستگاه خود دریافت کنید. پلتفرم خود را در زیر انتخاب کنید.",
    "detected": "تشخیص دادیم که از {platform} استفاده می‌کنید.",
    "downloadNow": "دانلود",
    "directDescription": "به حساب فروشگاه نیاز نیست: فایل نصب را دانلود و اجرا کنید. به‌روزرسانی خودکار نیست؛ برای نسخه‌های جدید به همین‌جا برگردید.",
    "comingSoon": "به‌زودی",
    "macosNote": "اجرای اول: {macApp} را به پوشهٔ Applications بکشید و باز کنید → «اتصال» را بزنید → در تنظیمات سیستم (عمومی › موارد ورود و افزونه‌ها › افزونه‌های شبکه) به افزونهٔ سیستمی «{macApp} Tunnel» اجازه دهید → افزودن پیکربندی VPN «{macApp}» را تأیید کنید. فقط یک بار؛ بعد از آن با یک کلیک وصل می‌شود.",
    "platforms": {
      "android": "اندروید",
      "windows": "ویندوز",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "نصب‌کننده APK",
      "windows": "ZIP بدون نصب",
      "macos": "نصب‌کننده DMG",
      "ios": "App Store"
    }
  },
  "ur": {
    "htmlLang": "ur",
    "nativeName": "اردو",
    "rtl": true,
    "codeLabel": "آپ کا ریفرل کوڈ",
    "copy": "کاپی کریں",
    "copied": "کاپی ہو گیا",
    "howTo": "انسٹال کرنے کے بعد سائن اپ صفحے پر یہ کوڈ درج کریں۔",
    "title": "ایپ ڈاؤن لوڈ کریں",
    "description": "اپنے آلے کے لیے ایپ حاصل کریں۔ نیچے اپنا پلیٹ فارم منتخب کریں۔",
    "detected": "ہم نے دیکھا آپ {platform} استعمال کر رہے ہیں۔",
    "downloadNow": "ابھی ڈاؤن لوڈ کریں",
    "directDescription": "اسٹور اکاؤنٹ کی ضرورت نہیں: انسٹالر ڈاؤن لوڈ کر کے چلائیں۔ اپ ڈیٹس خودکار نہیں ہیں — نئے ورژن کے لیے یہاں واپس آئیں۔",
    "comingSoon": "جلد آ رہا ہے",
    "macosNote": "پہلی بار: {macApp} کو Applications فولڈر میں گھسیٹ کر کھولیں → «Connect» دبائیں → System Settings (General › Login Items & Extensions › Network Extensions) میں «{macApp} Tunnel» سسٹم ایکسٹینشن کی اجازت دیں → VPN کنفیگریشن «{macApp}» شامل کرنے کی اجازت دیں۔ صرف ایک بار؛ اس کے بعد ایک کلک میں کنکشن۔",
    "platforms": {
      "android": "Android",
      "windows": "Windows",
      "macos": "macOS",
      "ios": "iOS"
    },
    "files": {
      "android": "APK انسٹالر",
      "windows": "ZIP، بغیر انسٹالر",
      "macos": "DMG انسٹالر",
      "ios": "App Store"
    }
  }
};
// END generated by gen-referral-i18n.mjs

// [2026-09-13] was:
// function pickLang(url, request) {
//   const q = (url.searchParams.get("lang") || "").toLowerCase();
//   if (I18N[q]) return q;
//   const header = (request.headers.get("accept-language") || "").toLowerCase();
//   for (const part of header.split(",")) {
//     const tag = part.split(";")[0].trim();
//     if (!tag) continue;
//     if (tag.startsWith("zh")) return /hant|tw|hk|mo/.test(tag) ? "zh-tw" : "zh-sg";
//     if (tag.startsWith("en")) return "en";
//   }
//   return "en";
// }

// [2026-09-13] The visitor's pick from the language menu is remembered here.
const LANG_COOKIE = "lang";
const LANG_ALIASES = { tl: "fil" }; // Tagalog tag -> the site's Filipino locale

// A lower-cased BCP-47 tag -> locale key, the way the official site's
// I18n.detectLocale resolves navigator.languages: exact key, then the Chinese
// script/region rule (Hong Kong > Traditional > Simplified), then the bare
// language (pt-BR -> pt). null when nothing fits.
function matchLocale(tag) {
  if (!tag) return null;
  if (I18N[tag]) return tag;
  if (LANG_ALIASES[tag]) return LANG_ALIASES[tag];
  if (tag.startsWith("zh")) return /hk/.test(tag) ? "zh-hk" : /hant|tw|mo/.test(tag) ? "zh-tw" : "zh-sg";
  const base = tag.split("-")[0];
  if (I18N[base]) return base;
  if (LANG_ALIASES[base]) return LANG_ALIASES[base];
  for (const key of LOCALES) if (key.split("-")[0] === base) return key;
  return null;
}

function cookieValue(request, name) {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return rest.join("=");
  }
  return "";
}

// ?lang= (the language menu) > the lang cookie (a previous pick) >
// Accept-Language (the system language) > English. `chosen` is true when
// ?lang= decided, so the response persists that pick in the cookie.
function pickLang(url, request) {
  const q = matchLocale((url.searchParams.get("lang") || "").toLowerCase());
  if (q) return { lang: q, chosen: true };
  const c = matchLocale(cookieValue(request, LANG_COOKIE).toLowerCase());
  if (c) return { lang: c, chosen: false };
  const header = (request.headers.get("accept-language") || "").toLowerCase();
  for (const part of header.split(",")) {
    const found = matchLocale(part.split(";")[0].trim());
    if (found) return { lang: found, chosen: false };
  }
  return { lang: "en", chosen: false };
}

function detectPlatform(request) {
  const ua = request.headers.get("user-agent") || "";
  if (/iphone|ipad|ipod/i.test(ua)) return "ios";
  if (/android/i.test(ua)) return "android";
  if (/windows/i.test(ua)) return "windows";
  if (/macintosh|mac os x/i.test(ua)) return "macos";
  return null;
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function fill(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : `{${k}}`));
}

// One data point per page view / download. Analytics Engine has no schema:
// the blob order below IS the schema, keep it stable (see app-referral.md).
function track(env, request, fields) {
  try {
    if (!env || !env.REFERRAL_CLICKS) return;
    env.REFERRAL_CLICKS.writeDataPoint({
      indexes: [fields.code],
      blobs: [
        fields.brand,
        fields.code,
        fields.event,                       // "view" | "download"
        fields.platform || "",
        (request.cf && request.cf.country) || "",
        fields.host,
        fields.lang || "",
      ],
      doubles: [1],
    });
  } catch (_) {
    // analytics must never break a download
  }
}

// [copied from fjolsky-downloads] Read <app>/latest/<platform>.json from R2.
// Returns null when the bucket is not bound, the manifest is absent, or it
// does not parse -- every one of those means "fall back", never an error.
async function r2Manifest(env, brand, platform, request, ctx) {
  if (!env || !env.DOWNLOADS) return null;
  const cacheKey = new Request(new URL(`/__r2manifest/${brand.app}/${platform}`, request.url).toString());
  const cache = caches.default;
  const hit = await cache.match(cacheKey);
  if (hit) {
    try { return await hit.json(); } catch (_) { /* fall through to R2 */ }
  }
  let manifest = null;
  try {
    const obj = await env.DOWNLOADS.get(`${brand.app}/latest/${platform}.json`);
    if (obj) {
      const m = await obj.json();
      if (m && typeof m.tag === "string" && typeof m.key === "string") manifest = m;
    }
  } catch (_) {
    // R2 hiccup -- degrade to the dl.<brand> redirect
  }
  if (manifest) {
    ctx.waitUntil(cache.put(cacheKey, new Response(JSON.stringify(manifest), {
      headers: { "cache-control": `max-age=${MANIFEST_TTL}`, "content-type": "application/json" },
    })));
  }
  return manifest;
}

// [copied from fjolsky-downloads] Stream an object out of R2 with the headers
// a browser needs for a large download: real Content-Length, ETag, byte-range
// support (resumable downloads matter on a lossy link), and a filename.
async function r2Serve(env, manifest, platform, request) {
  const filename = manifest.key.split("/").pop();
  const common = {
    "content-type": manifest.content_type || CONTENT_TYPE[platform] || "application/octet-stream",
    "content-disposition": `attachment; filename="${filename}"`,
    "accept-ranges": "bytes",
    "cache-control": "public, max-age=3600",
    "x-fjolsky-source": "r2",
    "x-fjolsky-tag": manifest.tag,
  };
  if (request.method === "HEAD") {
    const head = await env.DOWNLOADS.head(manifest.key);
    if (!head) return null;
    const h = new Headers(common);
    head.writeHttpMetadata(h);
    h.set("content-length", String(head.size));
    h.set("etag", head.httpEtag);
    return new Response(null, { status: 200, headers: h });
  }
  const obj = await env.DOWNLOADS.get(manifest.key, { range: request.headers, onlyIf: request.headers });
  if (!obj) return null;
  const h = new Headers(common);
  obj.writeHttpMetadata(h);
  h.set("etag", obj.httpEtag);
  if (!("body" in obj) || obj.body === undefined) {
    return new Response(null, { status: 304, headers: h });
  }
  if (obj.range) {
    const { offset, length } = obj.range;
    const end = offset + length - 1;
    h.set("content-range", `bytes ${offset}-${end}/${obj.size}`);
    h.set("content-length", String(length));
    return new Response(obj.body, { status: 206, headers: h });
  }
  h.set("content-length", String(obj.size));
  return new Response(obj.body, { status: 200, headers: h });
}

// Palette = the official site's shared.css tokens (dark theme), inlined.
const CSS = `
:root{--bg:#05050a;--card:rgba(15,15,25,.8);--border:rgba(99,102,241,.2);--primary:#4f46e5;--primary-light:#a5b4fc;--accent:#22d3ee;--warm:#f472b6;--text:#e8eaf0;--muted:#9aa0b4}
*{box-sizing:border-box}html{color-scheme:dark}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,"PingFang TC","PingFang SC","Microsoft JhengHei","Microsoft YaHei",sans-serif}
main{max-width:34rem;margin:0 auto;padding:2.5rem 1.25rem 4rem}
.brand{font-weight:800;font-size:1.5rem;letter-spacing:.02em;background:linear-gradient(90deg,var(--primary-light),var(--accent));-webkit-background-clip:text;background-clip:text;color:transparent}
.card{background:var(--card);border:1px solid var(--border);border-radius:16px;padding:1.5rem;margin-top:1.25rem}
.label{color:var(--muted);font-size:.85rem;text-transform:uppercase;letter-spacing:.08em}
.code{font:700 2.4rem/1.2 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.18em;color:var(--warm);margin:.35rem 0 .75rem;user-select:all;-webkit-user-select:all}
button,.btn{display:inline-block;width:100%;text-align:center;border:0;border-radius:12px;padding:.85rem 1rem;font:600 1rem system-ui,sans-serif;color:#fff;background:var(--primary);text-decoration:none;cursor:pointer}
button:hover,.btn:hover{filter:brightness(1.1)}
.btn.secondary{background:transparent;border:1px solid var(--border);color:var(--text)}
.btn.disabled{opacity:.45;pointer-events:none}
.hint{color:var(--muted);font-size:.95rem;margin:.75rem 0 0}
h1{font-size:1.35rem;margin:0 0 .25rem}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:.75rem;margin-top:1rem}
.grid .btn{padding:.9rem .75rem}.grid small{display:block;font-weight:400;color:var(--primary-light);font-size:.8rem}
.detected{margin-top:1rem;padding:1rem;border-radius:12px;background:rgba(79,70,229,.15);border:1px solid var(--border)}
.detected p{margin:0 0 .6rem;color:var(--primary-light);font-size:.95rem}
.note{color:var(--muted);font-size:.85rem;line-height:1.55;margin-top:1rem}
@media (max-width:380px){.grid{grid-template-columns:1fr}.code{font-size:2rem}}
/* [2026-09-13] language menu = the official site's .lang-switcher (shared.css), as a <details> so it opens without JS */
.top{display:flex;align-items:center;justify-content:space-between;gap:1rem}
.lang-switcher{position:relative;display:inline-block}
.lang-switcher-toggle{display:flex;align-items:center;gap:6px;padding:8px 14px;background:rgba(255,255,255,.04);border:1px solid var(--border);border-radius:10px;color:var(--text);font:600 .82rem system-ui,sans-serif;cursor:pointer;list-style:none;user-select:none;-webkit-user-select:none}
.lang-switcher-toggle::-webkit-details-marker{display:none}
.lang-switcher-toggle:hover{border-color:var(--primary)}
.lang-switcher-toggle svg{flex-shrink:0;transition:transform .2s}
.lang-switcher[open] .lang-switcher-toggle svg:last-child{transform:rotate(180deg)}
.lang-dropdown{position:absolute;top:100%;inset-inline-end:0;margin-top:8px;background:#0f0f19;border:1px solid var(--border);border-radius:14px;padding:8px;width:340px;max-width:92vw;max-height:min(58vh,400px);overflow-y:auto;display:grid;grid-template-columns:repeat(2,1fr);gap:2px 6px;z-index:200;box-shadow:0 16px 48px rgba(0,0,0,.3)}
.lang-option{display:block;padding:10px 14px;color:var(--muted);font-size:.85rem;text-align:start;border-radius:10px;text-decoration:none}
.lang-option:hover{background:rgba(99,102,241,.12);color:var(--text)}
.lang-option.active{background:rgba(99,102,241,.1);color:var(--primary-light)}
`;

// [2026-09-13] The official site's language menu (index.html .lang-switcher):
// globe, current language, chevron; every option is a plain link to
// ?lang=<key> so it works without JS, and the Worker then remembers the pick.
const GLOBE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>';
const CHEVRON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>';

function langMenu(lang, base) {
  const options = LOCALES.map((k) =>
    `<a class="lang-option${k === lang ? " active" : ""}" href="${base}?lang=${k}" hreflang="${I18N[k].htmlLang}" lang="${I18N[k].htmlLang}">${esc(I18N[k].nativeName)}</a>`
  ).join("");
  return `<details class="lang-switcher"><summary class="lang-switcher-toggle" aria-label="Select language">${GLOBE}` +
    `<span class="lang-switcher-current">${esc(I18N[lang].nativeName)}</span>${CHEVRON}</summary>` +
    `<div class="lang-dropdown">${options}</div></details>`;
}

function landingPage(brand, code, lang, detected, base) {
  const t = I18N[lang];
  // [2026-09-13] was: const vars = { macApp: brand.macApp };
  const vars = { macApp: macAppName(brand, lang) };
  const name = brandName(brand, lang);
  const buttons = PLATFORMS.map((p) =>
    `<a class="btn secondary" href="${base}/${p}" data-platform="${p}">${esc(t.platforms[p])}<small>${esc(t.files[p])}</small></a>`
  ).join("") +
    `<span class="btn secondary disabled" aria-disabled="true">${esc(t.platforms.ios)}<small>${esc(t.files.ios)} · ${esc(t.comingSoon)}</small></span>`;
  const detectedBlock = detected && detected !== "ios"
    ? `<div class="detected"><p>${esc(fill(t.detected, { platform: t.platforms[detected] }))}</p>` +
      `<a class="btn" href="${base}/${detected}" data-platform="${detected}">${esc(t.downloadNow)} · ${esc(t.platforms[detected])}</a></div>`
    : detected === "ios"
      ? `<div class="detected"><p>${esc(fill(t.detected, { platform: t.platforms.ios }))} · ${esc(t.comingSoon)}</p></div>`
      : "";
  // [2026-09-13] was: return `<!doctype html><html lang="${t.htmlLang}"><head><meta charset="utf-8">` +
  return `<!doctype html><html lang="${t.htmlLang}"${t.rtl ? ' dir="rtl"' : ""}><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">` +
    // [2026-09-13] was: `<title>${esc(brand.name)} · ${esc(code)}</title>...`
    `<title>${esc(name)} · ${esc(code)}</title><style>${CSS}</style></head><body><main>` +
    // [2026-09-13] was: `<div class="brand">${esc(brand.name)}</div>` +
    `<div class="top"><div class="brand">${esc(name)}</div>${langMenu(lang, base)}</div>` +
    `<section class="card"><div class="label">${esc(t.codeLabel)}</div><div class="code" id="code">${esc(code)}</div>` +
    `<button type="button" id="copy" data-copied="${esc(t.copied)}">${esc(t.copy)}</button>` +
    `<p class="hint">${esc(t.howTo)}</p></section>` +
    `<section class="card"><h1>${esc(t.title)}</h1><p class="hint" style="margin:0">${esc(t.description)}</p>` +
    detectedBlock +
    `<div class="grid">${buttons}</div>` +
    `<p class="note">${esc(t.directDescription)}</p>` +
    `<p class="note">${esc(fill(t.macosNote, vars))}</p></section>` +
    `</main><script>(function(){` +
    // [2026-09-13] the language menu closes on an outside click or Escape (opening is native <details>)
    `var d=document.querySelector("details.lang-switcher");if(d){document.addEventListener("click",function(e){if(!d.contains(e.target))d.removeAttribute("open")});document.addEventListener("keydown",function(e){if(e.key==="Escape")d.removeAttribute("open")})}` +
    `var b=document.getElementById("copy"),c=document.getElementById("code");if(!b)return;` +
    `b.addEventListener("click",function(){var code=c.textContent.trim(),done=function(){var l=b.textContent;b.textContent=b.getAttribute("data-copied");setTimeout(function(){b.textContent=l},1500)};` +
    `if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(code).then(done,function(){fallback()})}else{fallback()}` +
    `function fallback(){var r=document.createRange();r.selectNodeContents(c);var s=window.getSelection();s.removeAllRanges();s.addRange(r);try{document.execCommand("copy");done()}catch(e){}}});})();</script></body></html>`;
}

function html(status, body, extra) {
  return new Response(body, {
    status,
    headers: Object.assign({ "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" }, extra || {}),
  });
}

function text(status, body) {
  return new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const host = (url.searchParams.get("brand") || url.hostname).toLowerCase();
    // [2026-09-13 brand prefix] was:
    //   const brandKey = TABLE[host];
    //   const brand = brandKey && BRANDS[brandKey];
    const legacyKey = TABLE[host];
    const segments = url.pathname.split("/").filter(Boolean);

    if (!legacyKey) return text(404, "Not found");
    if (request.method !== "GET" && request.method !== "HEAD") return text(405, "Method not allowed");

    if (segments.length === 0) return text(404, "Not found");
    if (segments.length === 1 && segments[0].toLowerCase() === "robots.txt") {
      return text(200, "User-agent: *\nDisallow: /\n");
    }

    // [2026-09-13 brand prefix] /<8 digits>/<CODE>[/<platform>] names its brand;
    // /<CODE>[/<platform>] is the hostname's legacy brand. was: const rawCode = segments[0];
    let brandKey = legacyKey;
    let prefix = "";
    if (PREFIX_RE.test(segments[0])) {
      brandKey = PREFIXES[segments[0]];
      if (!brandKey) return text(404, "Not found");
      prefix = segments[0];
      segments.shift();
    }
    const brand = BRANDS[brandKey];
    const rawCode = segments[0] || "";
    if (!CODE_RE.test(rawCode) || segments.length > 2) return text(404, "Not found");
    const code = rawCode.toUpperCase();
    const platform = (segments[1] || "").toLowerCase();
    // [2026-09-13] was: const lang = pickLang(url, request);
    const picked = pickLang(url, request);
    const lang = picked.lang;
    // [2026-09-13 brand prefix] was: const base = `/${code}`;
    const base = prefix ? `/${prefix}/${code}` : `/${code}`;

    if (segments.length === 1 || platform === "ios") {
      const detected = detectPlatform(request);
      track(env, request, { brand: brandKey, code, event: "view", platform: platform || detected || "", host, lang });
      const body = landingPage(brand, code, lang, detected, base);
      // [2026-09-13] was: return request.method === "HEAD" ? html(200, null) : html(200, body, { "content-language": I18N[lang].htmlLang });
      const extra = { "content-language": I18N[lang].htmlLang, vary: "accept-language, cookie" };
      if (picked.chosen) extra["set-cookie"] = `${LANG_COOKIE}=${lang}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
      return request.method === "HEAD" ? html(200, null, extra) : html(200, body, extra);
    }

    if (!PLATFORMS.includes(platform)) return text(404, "Not found");

    track(env, request, { brand: brandKey, code, event: "download", platform, host, lang });
    const manifest = await r2Manifest(env, brand, platform, request, ctx);
    if (manifest) {
      const served = await r2Serve(env, manifest, platform, request);
      if (served) return served;
    }
    // Last resort: the brand's own dl.<domain> (official hostname, blockable).
    // Only reached when the bucket has no manifest / lost the object.
    return Response.redirect(`${brand.dl}/${platform}`, 302);
  },
};
