// Static site generator, plain Node, no dependencies. content/*.json + public/ -> dist/ (ready to copy to any host).
// Env: SITE_URL (absolute address, for canonical and sitemap), BASE (path prefix, e.g. /repo-name for GitHub Pages),
//      INDEX=1 (allow search engines; without it every page is noindex and robots.txt disallows all).
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
const ROOT = import.meta.dirname, DIST = path.join(ROOT, "dist");
const SITE_URL = (process.env.SITE_URL || "http://localhost:4341").replace(/\/$/, ""), BASE = (process.env.BASE || "").replace(/\/$/, ""), INDEX = process.env.INDEX === "1";
const J = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
const dir = (p) => fs.readdirSync(path.join(ROOT, p)).filter((f) => f.endsWith(".json")).sort();
const S = J("content/settings.json"), C = S.company;
if (process.env.METRIKA_ID) C.metrika_id = +process.env.METRIKA_ID; // tests: build with a counter without touching settings.json
// Analytics consent text: one source for the /soglasie/ page and the hash sent to the consent log. Change CONSENT_VER when the text changes.
const CONSENT_VER = "2026-11-28";
const CONSENT_ITEMS = [
  ["Цель", "оценка посещаемости и улучшение сайта reduktor22.ru."],
  ["Данные", "технические идентификаторы браузера (cookie), IP-адрес, сведения об устройстве и браузере, о посещённых страницах, источниках переходов и действиях на страницах, включая запись сеансов (Вебвизор)."],
  ["Действия", "сбор, запись, систематизация, накопление, хранение, извлечение, использование, передача сервису Яндекс Метрика, блокирование, удаление, уничтожение. Обработка автоматизированная."],
  ["Кто обрабатывает по поручению оператора", "ООО «ЯНДЕКС», 119021, г. Москва, ул. Льва Толстого, д. 16, сервис Яндекс Метрика."],
  ["Срок", "до отзыва согласия, но не более 12 месяцев. Потом сайт спросит снова."],
  ["Как отозвать", "кнопка «Настройки cookie» внизу любой страницы или письмо на " + C.email + ". Отказ не ограничивает доступ к каталогу. После отзыва аналитика прекращается, собранные ранее данные обрабатываются или уничтожаются в соответствии с законом."],
];
const CONSENT_INTRO = "Нажимая кнопку «Разрешить аналитику» или сохраняя включённую аналитику в настройках cookie, я свободно, своей волей и в своём интересе даю " + C.operator + " (ИНН " + C.inn + ", ОГРН " + C.ogrn + ", адрес: " + C.address + ") согласие на обработку моих персональных данных на следующих условиях.";
const CONSENT_HASH = crypto.createHash("sha256").update([CONSENT_VER, CONSENT_INTRO, ...CONSENT_ITEMS.flat()].join("\n")).digest("hex");
const subj = (t) => (C.mail_tag ? `${C.mail_tag} ${t}` : t); // site tag in every mail subject: the owner sees the request came from the site
const models = dir("content/models").map((f) => J("content/models/" + f)).sort((a, b) => a.order - b.order);
const parts = dir("content/parts").map((f) => ({ ...J("content/parts/" + f), slug: f.replace(/\.json$/, "") }));
const nodes = dir("content/nodes").map((f) => J("content/nodes/" + f));
const FIGS = J("content/figures.json"), SCANS = J("content/scans.json"), DOCS = J("content/documents.json").groups;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const mBy = Object.fromEntries(models.map((m) => [m.slug, m]));
// a model with `catalog_of` shares another model's catalog (РРП-238 uses the РРП-300 catalog): no catalog pages of its own, its parts move to the target
for (const m of models) m.cname = m.name;
for (const m of models) if (m.catalog_of) mBy[m.catalog_of].cname = `${mBy[m.catalog_of].name} и ${m.name}`;
for (const p of parts) p.models = [...new Set(p.models.map((s) => mBy[s].catalog_of || s))];
const catOf = (m) => mBy[m.catalog_of] || m;
const withCat = models.filter((m) => !m.catalog_of && (m.status === "ready" || nodes.some((n) => n.model === m.slug)));
const kindOf = (m) => (m.kind.includes("муфта") ? cap(m.kind) : `${cap(m.kind)} реверс-редуктор`);
const norm = (s) => String(s).toLowerCase().replace(/[\s\-–.]/g, "").replace(/ё/g, "е");
const partBy = new Map(parts.map((p) => [norm(p.designation), p]));
const nodesOf = (slug) => nodes.filter((n) => n.model === slug).sort((a, b) => a.fig - b.fig);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const u = (p) => BASE + (p.startsWith("/") ? p : "/" + p);                    // site path -> href
const abs = (p) => SITE_URL + u(p);
const sku = (s) => `<span class="sku" translate="no">${String(s).split(" ").map((t) => `<span class="nw">${esc(t)}</span>`).join(" ")}</span>`;
const rel = (p) => String(p || "").replace(/^\/+/, "");                 // admin uploads are stored as /img/uploads/x.webp
const nf = new Intl.NumberFormat("ru-RU");
const plur = (n, a, b, c) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? b : c}`;
const price = (p) => (p.price_rub ? `${nf.format(p.price_rub)}&nbsp;₽` : `<span class="muted">по запросу</span>`);
const PRICE_NOTE = "Цены за единицу по прайсу 2025 г., уточняйте при заказе.";
const written = [];
fs.rmSync(DIST, { recursive: true, force: true }); // never ship stale files from earlier builds
function write(urlPath, html) { const f = path.join(DIST, urlPath.endsWith(".html") ? urlPath : path.join(urlPath, "index.html")); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, html); written.push(urlPath); }

// ---------- layout ----------
const NAV = [["produkciya", "/#produkciya", "Наша продукция"], ["katalog", "/katalog/", "Запасные части"], ["uslugi", "/#uslugi", "Услуги"], ["dokumenty", "/dokumenty/", "Техническая документация"], ["kontakty", "/kontakty/", "Контакты"]];
const strip = `<div class="strip"><div class="wrap strip-in"><span class="strip-l">${esc(C.operator)} · г. Барнаул · Судовое машиностроение</span><span class="strip-c">РКО № ${esc(S.cert.no)}<span class="strip-to"> · до ${esc(S.cert.to)}</span></span><span class="strip-r"><a href="tel:${esc(C.tel)}">${esc(C.phone)}</a>${C.phone2 ? `<a href="tel:${esc(C.tel2)}">${esc(C.phone2)}</a>` : ""}</span></div></div>`;
const header = (section) => `<header class="head"><div class="wrap head-in">
    <a class="brand" href="${u("/")}" aria-label="${esc(C.brand)}, на главную"><img class="brand-mark" src="${u("/img/emblem.svg")}" width="88" height="88" alt=""><span><span class="brand-name">${esc(C.brand)}</span><span class="brand-sub">Судовое оборудование · ${esc(C.operator)}</span></span></a>
    <nav class="nav" aria-label="Разделы">${NAV.map(([k, h, t]) => `<a href="${u(h)}"${section === k ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>
    <button type="button" class="btn-list" data-cart-open aria-label="Список запроса" hidden><svg class="bl-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg><span class="t">Список запроса</span> <span class="count" data-cart-count hidden>0</span></button>
    <details class="burger"><summary aria-label="Меню"><span></span></summary><nav aria-label="Разделы, мобильное меню">${NAV.map(([, h, t]) => `<a href="${u(h)}">${t}</a>`).join("")}<a href="tel:${esc(C.tel)}">${esc(C.phone)}</a>${C.phone2 ? `<a href="tel:${esc(C.tel2)}">${esc(C.phone2)}</a>` : ""}</nav></details>
  </div></header>`;
const footer = `<footer class="foot foot-r2" id="kontakty"><div class="wrap"><div class="foot-grid">
  <div class="foot-contact"><p class="foot-name">${esc(C.brand)}</p><p>Судовое оборудование · ${esc(C.operator)}</p><p class="foot-phone"><a href="tel:${esc(C.tel)}">${esc(C.phone)}</a></p>${C.phone2 ? `<p class="foot-phone"><a href="tel:${esc(C.tel2)}">${esc(C.phone2)}</a></p>` : ""}<p><a href="mailto:${esc(C.email)}">${esc(C.email)}</a></p><p>${esc(C.address)}</p><p><a href="${u("/kontakty/")}">Как нас найти</a></p><p><a href="${u("/politika/")}">Политика обработки персональных данных</a></p>${C.metrika_id ? `<p><button type="button" class="linkish" data-privacy-open>Настройки cookie</button></p>` : ""}</div>
  <nav aria-label="Разделы, подвал"><p class="foot-h">Разделы</p>${NAV.map(([, h, t]) => `<a href="${u(h)}">${t}</a>`).join("")}</nav>
  <nav aria-label="Запасные части, подвал"><p class="foot-h">Запасные части</p>${withCat.map((m) => `<a href="${u(`/katalog/${m.slug}/`)}">${esc(m.name)}</a>`).join("")}<a href="${u("/katalog/vse/")}">Все запчасти</a></nav>
  <div class="foot-req"><p class="foot-h">Реквизиты</p><dl class="req" id="req">${[["Организация", C.operator], ["ИНН / КПП", `${C.inn} / ${C.kpp}`], ["ОГРН", C.ogrn], ["Банк", C.bank], ["БИК", C.bik], ["Р/с", C.rs], ["К/с", C.ks]].map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl><button type="button" class="linkish" data-copy-req>Скопировать реквизиты</button></div>
</div></div></footer>
<dialog id="cart" class="ym-hide-content" aria-labelledby="cart-h" data-mail="${esc(C.email)}" data-mail-tag="${esc(C.mail_tag || "")}"><div class="cart-in"><header class="cart-head"><h2 id="cart-h">Заявка</h2><button type="button" class="cart-close" data-cart-close aria-label="Закрыть">×</button></header>
<p id="cart-empty" class="muted">Список пуст. Добавьте позиции кнопкой «В запрос» в каталоге или соберите конфигурацию в конструкторе.</p><ol id="cart-items" class="cart-items"></ol>
<div id="cart-send" class="cart-send" hidden><label for="cart-text" class="cart-lab">Текст заявки</label><textarea id="cart-text" class="cart-text ym-disable-keys" rows="9" readonly></textarea>
<p class="small">Если письмо не открылось, скопируйте текст и отправьте его на <b id="cart-addr">${esc(C.email)}</b> <button type="button" class="linkish" data-cart-copy-addr>скопировать адрес</button></p></div>
<div class="cart-actions"><button type="button" class="btn btn-white" data-cart-mail data-need-items>Оставить заявку</button><button type="button" class="btn btn-line" data-cart-copy data-need-items>Скопировать текст заявки</button><button type="button" class="linkish" data-cart-clear data-need-items>Очистить</button></div>
<p class="muted small">Сайт не собирает и не хранит ваши данные. «Оставить заявку» открывает черновик письма в вашей почтовой программе, вы отправляете его сами. Или позвоните: <a href="tel:${esc(C.tel)}">${esc(C.phone)}</a>. <a href="${u("/politika/")}">Политика обработки персональных данных</a>.</p></div></dialog><div id="toast" class="toast" role="status" aria-live="polite"></div>${C.metrika_id ? `
<div id="cookie" class="cookie" data-ym="${esc(C.metrika_id)}" data-ver="${CONSENT_VER}" data-hash="${CONSENT_HASH}" data-api="${u("/api/privacy-choice.php")}" role="region" aria-labelledby="cookie-h" hidden><p id="cookie-h" class="cookie-h">Настройки конфиденциальности</p><p>Мы используем локальное хранилище для работы каталога, а с вашего согласия Яндекс Метрику для анализа посещаемости. <a href="${u("/politika/")}">Политика обработки данных</a> · <a href="${u("/soglasie/")}">Согласие на аналитику</a></p><div class="cookie-btns"><button type="button" class="btn btn-line" data-consent="necessary">Только необходимые</button><button type="button" class="btn btn-line" data-consent="analytics">Разрешить аналитику</button></div></div>
<dialog id="privacy" class="privacy" aria-labelledby="privacy-h"><div class="privacy-in"><h2 id="privacy-h">Настройки cookie</h2>
<div class="privacy-row"><div><p class="privacy-t">Необходимые</p><p class="small">Список заявки и выбор настроек. Хранятся в вашем браузере.</p></div><p class="small muted">Всегда включены</p></div>
<div class="privacy-row"><div><p class="privacy-t" id="pa-l">Аналитические</p><p class="small" id="pa-d">Яндекс Метрика, необязательно</p></div><button type="button" class="switch" role="switch" aria-checked="false" aria-labelledby="pa-l" aria-describedby="pa-d" data-privacy-switch><span></span></button></div>
<p class="small"><a href="${u("/politika/")}">Политика</a> · <a href="${u("/soglasie/")}">Согласие</a></p>
<div class="privacy-btns"><button type="button" class="btn btn-white" data-privacy-save>Сохранить выбор</button><button type="button" class="btn btn-line" data-consent="necessary">Только необходимые</button><button type="button" class="linkish" data-privacy-close>Закрыть</button></div></div></dialog>` : ""}`;
const crumbs = (items) => `<nav class="crumbs" aria-label="Путь"><a href="${u("/")}">Главная</a>${items.map(([t, h]) => `<span aria-hidden="true">/</span>${h ? `<a href="${u(h)}">${esc(t)}</a>` : `<span aria-current="page">${esc(t)}</span>`}`).join("")}</nav>`;
const crumbLd = (items) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [["Главная", "/"], ...items].map(([t, h], i) => ({ "@type": "ListItem", position: i + 1, name: t, ...(h ? { item: abs(h) } : {}) })) });
function page({ url, title, description, section, body, ld = [], extraHead = "", cls = "", image = "/img/rrp300-drawing.webp" }) {
  const full = title.includes("Реверс-редуктор") ? title : `${title} · ${S.seo.site_name}`;
  const html = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(full)}</title><meta name="description" content="${esc(description)}">
<link rel="canonical" href="${abs(url)}">${INDEX ? "" : '\n<meta name="robots" content="noindex, nofollow">'}
<meta property="og:type" content="website"><meta property="og:locale" content="ru_RU"><meta property="og:site_name" content="${esc(S.seo.site_name)}"><meta property="og:title" content="${esc(full)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${abs(url)}"><meta property="og:image" content="${abs(image)}">
<meta name="color-scheme" content="light"><link rel="preload" href="${u("/fonts/golos-text-cyrillic-wght-normal.woff2")}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${u("/fonts.css")}"><link rel="stylesheet" href="${u("/site.css")}"><link rel="stylesheet" href="${u("/extra.css")}">
<link rel="icon" type="image/svg+xml" href="${u("/img/favicon.svg")}"><link rel="icon" type="image/png" sizes="32x32" href="${u("/img/favicon-32.png")}"><link rel="apple-touch-icon" href="${u("/img/apple-touch-icon.png")}">
${ld.map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join("\n")}${extraHead}
</head><body class="static ${cls}"><a class="skip" href="#main">К содержанию</a>${strip}${header(section)}
<main id="main">${body}</main>${footer}<script src="${u("/app.js")}" defer></script></body></html>`;
  write(url, html);
}
const head1 = (title, aside = "", sub = "", art = "") => `<header class="cat-head compact${art ? " " + art : ""}"><div><h1 tabindex="-1">${title}</h1>${sub ? `<p class="muted">${sub}</p>` : ""}</div>${aside}</header>`;
const buy = (des, name, where) => `<span class="buy"><label class="sr" for="q-${esc(des)}-${esc(where.length)}">Количество, ${esc(des)}</label><input id="q-${esc(des)}-${esc(where.length)}" type="number" min="1" value="1" inputmode="numeric" data-qty><button type="button" class="btn-add" data-add="${esc(des)}" data-name="${esc(name)}" data-where="${esc(where)}">В запрос</button></span>`;
const partLink = (des) => { const p = partBy.get(norm(des)); return p ? `<a href="${u(`/detal/${p.slug}/`)}">${sku(des)}</a>` : sku(des); };
const orgLd = { "@context": "https://schema.org", "@type": "Organization", name: C.operator, url: abs("/"), telephone: C.phone2 ? [C.phone, C.phone2] : C.phone, email: C.email, taxID: C.inn,
  address: { "@type": "PostalAddress", streetAddress: "ул. Зоотехническая, 24Ж, р.п. Южный", addressLocality: "Барнаул", addressRegion: "Алтайский край", postalCode: "656609", addressCountry: "RU" } };

// ---------- cards ----------
const modelCard = (m) => {
  const n = parts.filter((p) => p.models.includes(catOf(m).slug)).length;
  const small = rel(m.picture_small || m.picture);
  const pic = small ? `<a class="mcard-pic is-art${m.status === "new" ? " is-stamp" : ""}" href="${u(`/produkciya/${m.slug}/`)}" tabindex="-1" aria-hidden="true"><img src="${u("/" + small)}" width="640" height="480" alt="${esc(m.card_alt || m.picture_alt)}" loading="lazy">${m.status === "new" ? '<span class="stamp is-corner">NEW</span>' : ""}</a>`
    : m.status === "new" ? (S.new_style === "stamp" ? `<a class="mcard-pic is-soon is-stamp" href="${u(`/produkciya/${m.slug}/`)}" tabindex="-1" aria-hidden="true">${soonArt()}<span class="stamp">NEW</span></a>` : `<a class="mcard-pic is-newbig" href="${u(`/produkciya/${m.slug}/`)}" tabindex="-1" aria-hidden="true"><span>NEW</span></a>`)
    : `<a class="mcard-pic is-soon" href="${u(`/produkciya/${m.slug}/`)}" tabindex="-1" aria-hidden="true">${soonArt()}</a>`;
  if (m.status !== "ready") return `<article class="mcard${m.status === "new" ? " mcard-new" : ""}" id="model-${m.slug}">${pic}<div class="mcard-body"><p class="mcard-kind">${m.status === "new" ? "Новая разработка · в работе" : "Муфта сцепления"}</p>
    <h3 class="mcard-h"><a href="${u(`/produkciya/${m.slug}/`)}">${esc(m.name)}</a></h3><p class="mcard-app">${esc(m.applicability)}</p>
    <p class="mcard-btns">${withCat.includes(m) ? `<a class="btn btn-white btn-sm" href="${u(`/katalog/${m.slug}/`)}">Запчасти</a>` : `<a class="btn ${m.status === "new" ? "btn-line" : "btn-white"} btn-sm" href="${u(`/produkciya/${m.slug}/`)}">Подробнее</a>`}</p></div></article>`;
  return `<article class="mcard" id="model-${m.slug}">${pic}<div class="mcard-body"><p class="mcard-kind">${cap(m.kind)} реверс-редуктор</p>
    <h3 class="mcard-h"><a href="${u(`/produkciya/${m.slug}/`)}">${esc(m.name)}</a> ${sku(m.designation)}</h3><p class="mcard-app">${esc(m.applicability)}</p>
    <dl class="mcard-spec">${m.key.map((k) => `<div><dt>${esc(k.label)}</dt><dd>${esc(k.value)}</dd></div>`).join("")}<div><dt>Гарантия</dt><dd>${S.warranty.months} мес.</dd></div></dl>
    <p class="mcard-btns"><a class="btn btn-white btn-sm" href="${u(`/katalog/${catOf(m).slug}/`)}">Запчасти ${esc(m.name)}</a></p></div></article>`;
};
const soonArt = () => `<svg class="ph-art" viewBox="0 0 600 340" role="img" aria-label="Рисунок скоро будет"><rect class="sa-veil" x="146" y="128" width="308" height="104" rx="12"/><text class="sa-soon" x="300" y="174">РИСУНОК</text><text class="sa-soon sa-soon-2" x="300" y="218">СКОРО БУДЕТ</text></svg>`;
const cfgBlock = (m) => !S.configurator ? "" : `<div class="cfg" data-config data-model="${esc(m ? m.name : "")}"></div><script type="application/json" id="cfg-data">${JSON.stringify({ groups: S.configurator.groups, preset: (m || mBy["rrp-300"]).configurator?.preset || {}, serial: { designation: mBy["rrp-300"].designation, variants: mBy["rrp-300"].variants } }).replace(/</g, "\\u003c")}</script>`;

// ---------- home ----------
{
  const h = S.hero;
  const heroSlides = h.slides?.length ? h.slides : [{ picture: h.picture, picture_small: h.picture_small, alt: "Реверс-редукторная передача РРП-300" }];
  const body = `<section class="hero"><div class="hero-txt"><p class="eyebrow">${esc(h.eyebrow)}</p><h1>${esc(h.title)}</h1><p class="hero-lead">${h.lead_mark && h.lead.startsWith(h.lead_mark) ? `<strong class="hero-made">${esc(h.lead_mark)}</strong>${esc(h.lead.slice(h.lead_mark.length))}` : esc(h.lead)}</p>
    <p class="hero-btns"><a class="btn btn-white" href="${u("/katalog/")}">Найти запчасть <span aria-hidden="true">→</span></a><a class="btn btn-line" href="#produkciya">Посмотреть оборудование</a></p></div>
    <figure class="hero-pic is-art${heroSlides.length > 1 ? " is-fade" : ""}"${heroSlides.length > 1 ? ` data-fade="${Math.max(3, +h.slide_seconds || 6)}"` : ""}>${heroSlides.map((sl, i) => `<img class="${i ? "" : "on "}fit-${sl.fit === "cover" ? "cover" : "contain"}" src="${u("/" + rel(sl.picture_small || sl.picture))}" srcset="${u("/" + rel(sl.picture_small || sl.picture))} 640w, ${u("/" + rel(sl.picture))} ${sl.width || 1600}w" sizes="(min-width: 900px) 50vw, 100vw" width="${sl.width || 1600}" height="${sl.height || 1200}" alt="${esc(sl.alt)}" data-cap="${esc(sl.caption || h.picture_caption)}" data-note="${esc(sl.note || h.picture_note)}"${i ? ' decoding="async"' : ' fetchpriority="high"'}>`).join("")}<figcaption><b>${esc(heroSlides[0].caption || h.picture_caption)}</b><span>${esc(heroSlides[0].note || h.picture_note)}</span></figcaption></figure></section>
  ${S.new_product?.enabled ? `<section class="newband" aria-labelledby="new-h"><div class="wrap newband-in"><p class="newband-label" aria-hidden="true">${esc(S.new_product.label)}</p>
    <div class="newband-txt"><p class="newband-kicker">${esc(S.new_product.kicker)}</p><h2 id="new-h">${esc(S.new_product.title)}</h2><p>${esc(S.new_product.text)}</p><p><a class="btn btn-white" href="${esc(S.new_product.link)}">${esc(S.new_product.button)} <span aria-hidden="true">→</span></a></p></div></div></section>` : ""}
  <section class="sec sec-models" id="produkciya" aria-labelledby="models-h"><div class="wrap"><h2 id="models-h">Модельный ряд</h2><div class="models">${models.map(modelCard).join("")}</div></div></section>
  <section class="sec sec-cfg" id="konstruktor" aria-labelledby="cfg-h"><div class="wrap"><p class="eyebrow">Конструктор</p><h2 id="cfg-h">${esc(S.configurator.title)}</h2>
    <p class="cfg-lead">${esc(S.configurator.lead)}</p>${cfgBlock(null)}</div></section>
  <section class="sec sec-terms" id="garantiya" aria-labelledby="terms-h"><div class="wrap"><h2 id="terms-h" class="sr">Гарантия и закупки</h2><div class="terms">
    <div class="term"><p class="term-big">${S.warranty.months} месяцев</p><h3>${esc(S.warranty.title)}</h3><p>${esc(S.warranty.text)}</p></div>
    <div class="term"><p class="term-big">Тендеры</p><h3>${esc(S.tenders.title)}</h3><p>${esc(S.tenders.text)}</p><p><a class="btn btn-white btn-sm" href="#kontakty">Запросить предложение</a></p></div></div></div></section>
  <section class="sv8" id="uslugi" aria-labelledby="svc-h"><div class="wrap sv8-wrap"><div class="sv8-intro"><p class="eyebrow">Услуги</p><h2 id="svc-h">Ремонт, изготовление и&nbsp;техническое сопровождение</h2><p class="sv8-rule" aria-hidden="true"></p>
    <p class="sv8-lead">Работы выполняются по документации, согласованной с Российским Классификационным Обществом. Свидетельство о признании № ${esc(S.cert.no)}.</p><img class="sv8-bp" src="${u("/img/blueprint.webp")}" width="556" height="284" alt="" decoding="async"></div>
    <div class="sv8-list"><ul>${S.services.map((t, i) => `<li><div class="sv8-row"><span class="sv8-n">0${i + 1}</span><span class="sv8-t">${esc(t)}</span></div></li>`).join("")}</ul>
    <p class="sv8-ask">${esc(S.services_note || "")}</p><p class="sv8-btns"><a class="btn btn-white btn-sm" href="tel:${esc(C.tel)}">${esc(C.phone)}</a><a class="btn btn-line btn-sm" href="mailto:${esc(C.email)}?subject=${encodeURIComponent(subj("Услуги: ремонт и изготовление"))}">Написать письмо</a></p>
    <a class="sv8-docs" href="${u("/dokumenty/")}"><span class="sv8-dt">Техническая документация <svg viewBox="0 0 24 12" aria-hidden="true"><path d="M0 6h22M17 1l5 5-5 5"/></svg></span><span class="sv8-ds">Каталоги, руководства и чертежи</span></a></div></div></section>
  <section class="sec" id="svidetelstvo" aria-labelledby="cert-h"><div class="wrap"><div class="cert"><div class="cert-scan"><a href="${u("/" + S.cert.scan_large)}" target="_blank" rel="noopener"><img src="${u("/" + S.cert.scan)}" width="600" height="851" alt="Скан свидетельства о признании РКО № ${esc(S.cert.no)}" loading="lazy"></a></div>
    <div class="cert-body"><p class="cert-kicker">Российское Классификационное Общество</p><h2 id="cert-h">Свидетельство о признании № ${esc(S.cert.no)}</h2>
    <dl class="cert-kv"><div><dt>Признано за</dt><dd>${esc(C.operator)} (ИНН ${esc(C.inn)}), г. Барнаул</dd></div><div><dt>Действует до</dt><dd>${esc(S.cert.to)}</dd></div><div><dt>Выдано</dt><dd>${esc(S.cert.issuer)}</dd></div></dl>
    <p class="cert-h3">Виды работ, выполняемых в соответствии с Правилами РКО:</p><ul class="cert-list">${[].concat(S.cert.scope).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
    <a class="btn btn-pale" href="${u("/" + S.cert.pdf)}" target="_blank" rel="noopener">Открыть PDF свидетельства</a></div></div></div></section>`;
  page({ url: "/", title: "Реверс-редуктор · ООО «Дело» · судовые реверс-редукторы", description: S.seo.default_description, section: "", body, ld: [orgLd] });
}

// ---------- model pages ----------
const docsOf = (m) => { const ds = DOCS.flatMap((g) => g.items).filter((d) => d.slug && d.models.includes(m.slug)); return ds.length ? `<p class="mcard-docs">Документация: ${ds.map((d) => `<a href="${u(`/dokumenty/${d.slug}/`)}">${esc(d.title)}</a>`).join(", ")}</p>` : ""; };
for (const m of models) {
  const tabs = m.status === "ready" ? `<div class="stab-wrap"><table class="stab"><tbody>${m.specs.map((s) => `<tr><th scope="row">${esc(s.label)}</th><td>${esc(s.value)}</td></tr>`).join("")}<tr><th scope="row">Гарантия</th><td>${S.warranty.months} месяцев</td></tr></tbody></table></div>` : "";
  const vars = m.variants.length ? `<div class="tbl"><table class="vtab"><caption>Исполнения</caption><thead><tr><th scope="col">Исполнение</th><th scope="col">Вращение</th><th scope="col">л.с.</th><th scope="col">Вперёд</th><th scope="col">Назад</th><th scope="col">Муфта</th></tr></thead><tbody>${m.variants.map((v) => `<tr><td>${sku(m.designation + (v.code === "-" ? "" : v.code))}</td><td>${esc(v.rotation)}</td><td>${v.hp}</td><td>${esc(v.forward)}</td><td>${esc(v.reverse)}</td><td>${v.fingers}-пальцевая</td></tr>`).join("")}</tbody></table></div>` : "";
  const figs = (FIGS[m.slug] || []).map((f) => `<figure class="gfig"><div class="sheet">${f.image_large ? `<a href="${u("/" + f.image_large)}" target="_blank" rel="noopener">` : ""}<img src="${u("/" + f.image)}" width="${f.width}" height="${f.height}" alt="${esc(f.title)}" loading="lazy">${f.image_large ? "</a>" : ""}</div><figcaption><b>${esc(f.title)}</b>${f.pdf ? ` <a class="gdoc" href="${u("/" + f.pdf)}" target="_blank" rel="noopener">Открыть чертёж (PDF)</a>` : ""}${f.pdf_page ? ` <a class="gdoc" href="${u(m.slug === "rrp-3d6" ? "/assets/3d6-7d6-sudovye-dizeli-1972.pdf" : "/assets/d12-rukovodstvo-po-ekspluatacii.pdf")}${f.pdf_page}" target="_blank" rel="noopener">Чертёж в руководстве (PDF)</a>` : ""}
    ${f.legend.length ? `<details class="gleg"><summary>Позиции на чертеже (${f.legend.length})</summary><table class="spec legend plain"><thead><tr><th scope="col" class="c-pos">Поз.</th><th scope="col">Наименование</th></tr></thead><tbody>${f.legend.map((r) => `<tr><td class="c-pos nw">${esc(r.pos)}</td><td>${esc(r.name)}</td></tr>`).join("")}</tbody></table></details>` : ""}</figcaption></figure>`).join("");
  const pic = m.picture ? `<figure class="model-pic${m.status === "new" ? " is-stamp" : ""}"><img src="${u("/" + rel(m.picture))}" width="1600" height="1200" alt="${esc(m.picture_alt)}" fetchpriority="high">${m.status === "new" ? '<span class="stamp is-corner">NEW</span>' : ""}</figure>` : m.status === "new" ? (S.new_style === "stamp" ? `<figure class="model-pic is-soon is-stamp">${soonArt()}<span class="stamp">NEW</span></figure>` : `<figure class="model-pic is-newbig"><span>NEW</span></figure>`) : `<figure class="model-pic is-soon">${soonArt()}</figure>`;
  const n = parts.filter((p) => p.models.includes(catOf(m).slug)).length;
  const cta = m.status === "ready" || withCat.includes(m) ? `<a class="btn btn-white" href="${u(`/katalog/${catOf(m).slug}/`)}">Запчасти ${esc(m.name)}</a>` : "";
  const contact = `<a class="btn btn-line" href="mailto:${esc(C.email)}?subject=${encodeURIComponent(subj(m.name))}">Написать на ${esc(C.email)}</a> <a class="btn btn-line" href="tel:${esc(C.tel)}">${esc(C.phone)}</a>`;
  const body = `<div class="wrap model-page">${crumbs([["Продукция", "/#produkciya"], [m.name]])}${head1(`${esc(m.name)}`, "", m.designation ? `Обозначение по каталогу: ${sku(m.designation)}` : "")}
    <div class="model-grid">${pic}<div class="model-info"><p class="mcard-kind">${m.status === "ready" ? kindOf(m) : cap(m.kind)}</p><p>${esc(m.applicability)}</p>${tabs}<p class="mcard-btns">${cta} ${contact}</p>${docsOf(m)}</div></div>
    ${vars}${m.configurator?.enabled ? `<section class="sec-cfg-in" aria-labelledby="cfg-h"><h2 id="cfg-h">Конструктор ${esc(m.name)}</h2><p class="cfg-lead">${esc(S.configurator.lead)}</p>${cfgBlock(m)}</section>` : ""}${figs ? `<section aria-labelledby="fig-h"><h2 id="fig-h" class="sr">Чертежи</h2><div class="node-fig">${figs}</div></section>` : ""}</div>`;
  const ld = [crumbLd([["Продукция", "/#produkciya"], [m.name]]),
    ...(m.status === "ready" ? [{ "@context": "https://schema.org", "@type": "Product", name: `Реверс-редукторная передача ${m.name}`, sku: m.designation, description: m.seo.description, brand: { "@type": "Brand", name: C.operator }, manufacturer: { "@type": "Organization", name: C.operator }, ...(m.picture ? { image: abs("/" + rel(m.picture)) } : {}) }] : [])];
  page({ url: `/produkciya/${m.slug}/`, title: m.seo.title, description: m.seo.description, section: "produkciya", body, ld });
}

// ---------- catalog ----------
const partRow = (p, m) => `<tr data-des="${esc(p.designation)}"><td class="c-des"><a href="${u(`/detal/${p.slug}/`)}">${sku(p.designation)}</a></td><td class="c-name">${esc(p.name)}</td><td>${esc(p.type)}</td>${m ? "" : `<td class="c-ap">${p.models.map((s) => esc(mBy[s].cname)).join(", ")}</td>`}<td class="c-p">${price(p)}</td><td class="c-buy">${buy(p.designation, p.name, m ? m.cname : "каталог")}</td></tr>`;
const partsTable = (list, m) => `<div class="tools"><label class="tool-f"><span class="sr">Фильтр по перечню</span><input type="search" class="ym-disable-keys" placeholder="Обозначение или название" data-filter autocomplete="off"></label></div>
  <div class="tbl"><table class="spec"><thead><tr><th scope="col">Обозначение</th><th scope="col">Наименование</th><th scope="col">Группа</th>${m ? "" : '<th scope="col">Применяется</th>'}<th scope="col" class="c-p">Цена за ед.</th><th scope="col" class="c-buy">Количество</th></tr></thead><tbody>${list.map((p) => partRow(p, m)).join("")}</tbody></table><p class="none" hidden>Ничего не найдено. Проверьте обозначение или отправьте запрос по номеру.</p></div><p class="muted small">${PRICE_NOTE}</p>`;
page({ url: "/katalog/", title: "Запасные части для судовых реверс-редукторов: каталог", description: "Каталог запасных частей для реверс-редукторных передач РРП-300, РРП-238, РРП-3Д6, РРП-3Д12 с чертежами и перечнями деталей. ООО «Дело», Барнаул.", section: "katalog",
  body: `<div class="wrap cat">${crumbs([["Запасные части"]])}${head1("Запасные части", `<a class="all-link" href="${u("/katalog/vse/")}">Все запчасти одним списком</a>`, "", "art-gear")}<form class="cat-search" action="${u("/katalog/vse/")}" method="get" role="search"><label class="sr" for="cs">Номер детали или название</label><input id="cs" type="search" class="ym-disable-keys" name="q" placeholder="Номер детали или название, например 1225-15-1" autocomplete="off"><button class="btn btn-white" type="submit">Найти</button></form><div class="models-sm">${withCat.map((m) => {
    const n = parts.filter((p) => p.models.includes(m.slug)).length, nn = nodesOf(m.slug).length;
    return `<article class="mcard mcard-sm"><a class="mcard-pic${(m.picture_small || m.picture) ? " is-art" : " is-soon"}" href="${u(`/katalog/${m.slug}/`)}" tabindex="-1" aria-hidden="true">${(m.picture_small || m.picture) ? `<img src="${u("/" + rel(m.picture_small || m.picture))}" width="640" height="480" alt="" loading="lazy">` : soonArt()}</a><div class="mcard-body"><p class="mcard-kind">${kindOf(m)}</p><h2 class="mcard-h"><a href="${u(`/katalog/${m.slug}/`)}">${esc(m.cname)} ${sku(m.designation)}</a></h2><p class="mcard-app">${nn ? `${plur(nn, "узел", "узла", "узлов")} с чертежами, ` : ""}${plur(n, "позиция", "позиции", "позиций")}</p><p class="mcard-btns"><a class="btn btn-white btn-sm" href="${u(`/katalog/${m.slug}/`)}">Каталог запчастей</a></p></div></article>`;
  }).join("")}</div></div>`, ld: [crumbLd([["Запасные части"]])] });
page({ url: "/katalog/vse/", title: "Все запасные части: единый список", description: `Единый список ${parts.length} запасных частей для реверс-редукторов РРП-300, РРП-238, РРП-3Д6, РРП-3Д12: обозначение, наименование, применяемость.`, section: "katalog",
  body: `<div class="wrap cat">${crumbs([["Запасные части", "/katalog/"], ["Все запчасти"]])}${head1("Все запчасти")}${partsTable(parts, null)}</div>`, ld: [crumbLd([["Запасные части", "/katalog/"], ["Все запчасти"]])] });
for (const m of withCat) {
  const list = parts.filter((p) => p.models.includes(m.slug)), ns = nodesOf(m.slug);
  const tiles = ns.length ? `<section aria-labelledby="nodes-h"><h2 id="nodes-h">Чертежи узлов (${ns.length})</h2><div class="tiles">${ns.map((n) => `<a class="tile" href="${u(`/katalog/${m.slug}/ris-${n.fig}/`)}"><span class="tile-img">${n.thumb ? `<img src="${u("/" + n.thumb)}" width="420" height="${Math.round(420 * n.height / n.width)}" alt="" loading="lazy">` : ""}</span><span class="tile-t"><b>Рис. ${n.fig}</b> ${esc(n.title)}</span><span class="tile-n">${n.rows.length} поз.</span></a>`).join("")}</div></section>` : "";
  page({ url: `/katalog/${m.slug}/`, title: `Запасные части ${m.cname}: каталог с чертежами`, description: `Каталог запасных частей ${m.cname}${m.designation ? ` (${m.designation})` : ""}: ${ns.length ? plur(ns.length, "узел", "узла", "узлов") + " с чертежами, " : ""}${plur(list.length, "позиция", "позиции", "позиций")} с обозначениями и наименованиями. ООО «Дело», Барнаул.`, section: "katalog",
    body: `<div class="wrap cat">${crumbs([["Запасные части", "/katalog/"], [m.cname]])}${head1(`Запчасти ${esc(m.cname)}`, `<a class="all-link" href="${u(`/produkciya/${m.slug}/`)}">Характеристики ${esc(m.cname)}</a>`)}${tiles}<section aria-labelledby="all-h"><h2 id="all-h">Все детали ${esc(m.cname)}</h2>${partsTable(list, m)}</section></div>`, ld: [crumbLd([["Запасные части", "/katalog/"], [m.cname]])] });
  ns.forEach((n, i) => {
    const prev = ns[i - 1], next = ns[i + 1], vars = n.variants.length > 1;
    const rows = n.rows.map((r) => `<tr data-des="${esc(r.designation)}"><td class="c-pos nw">${r.pos_label || r.pos || `<span title="Без номера позиции на рисунке">б/н</span>`}</td><td class="c-des">${partLink(r.designation)}${r.note ? `<sup>${esc(r.note)}</sup>` : ""}</td><td class="c-name">${esc(r.name)}</td>${r.qty.map((q, vi) => `<td class="c-q" data-v="${vi}">${q ?? "—"}</td>`).join("")}<td class="c-buy">${buy(r.designation, r.name, `${m.cname}, рис. ${n.fig}${r.pos ? `, поз. ${r.pos_label || r.pos}` : ""}`)}</td></tr>`).join("");
    const foot = Object.entries(n.footnotes).map(([k, t]) => `<li><sup>${esc(k)}</sup> ${esc(t)}</li>`).join("");
    const pn = `<nav class="pn" aria-label="Соседние узлы">${prev ? `<a href="${u(`/katalog/${m.slug}/ris-${prev.fig}/`)}">← Рис. ${prev.fig}</a>` : ""}${next ? `<a href="${u(`/katalog/${m.slug}/ris-${next.fig}/`)}">Рис. ${next.fig} →</a>` : ""}</nav>`;
    page({ url: `/katalog/${m.slug}/ris-${n.fig}/`, title: `Рис. ${n.fig}. ${n.title}: ${m.cname}`, description: `${n.title}, рис. ${n.fig} каталога деталей ${m.cname}: ${plur(n.rows.length, "позиция", "позиции", "позиций")} с обозначениями и количеством по исполнениям.`, section: "katalog",
      body: `<div class="wrap cat">${crumbs([["Запасные части", "/katalog/"], [m.cname, `/katalog/${m.slug}/`], [`Рис. ${n.fig}`]])}${head1(`<span class="h-fig">Рис. ${n.fig}</span> ${esc(n.title)}`, pn)}
      <div class="node${n.image ? "" : " node-noimg"}">${!n.image ? "" : `<figure class="node-fig"><a class="sheet zoom" href="${u("/" + n.image_large)}" aria-expanded="false" title="Нажмите, чтобы увеличить или уменьшить"><img src="${u("/" + n.image)}" srcset="${u("/" + n.image)} 900w, ${u("/" + n.image_large)} 2000w" sizes="(min-width: 1000px) 34vw, 100vw" width="${n.width}" height="${n.height}" alt="Рис. ${n.fig}. ${esc(n.title)}"></a></figure>`}
      <section class="node-spec" aria-label="Перечень деталей"><div class="tools"><label class="tool-f"><span class="sr">Фильтр по перечню</span><input type="search" class="ym-disable-keys" placeholder="Фильтр по перечню" data-filter autocomplete="off"></label></div>
      ${vars ? `<div class="var-pick"><label for="vsel">Исполнение</label><select id="vsel" data-variant>${n.variants.map((c, i) => `<option value="${i}">${esc(c === "-" ? "основное" : c)}${m.slug === "rrp-300" && c !== "-" ? " (" + esc(m.designation + c) + ")" : ""}</option>`).join("")}</select><span class="muted small">Покажем количество в выбранном исполнении</span></div>` : ""}<div class="tbl"><table class="spec cmp"${vars ? " data-vtable" : ""}><thead><tr><th scope="col" class="c-pos">Поз.</th><th scope="col">Обозначение</th><th scope="col">Наименование</th>${n.variants.map((c, vi) => `<th scope="col" class="c-q" data-v="${vi}" title="${m.slug === "rrp-300" ? esc(m.designation + (c === "-" ? "" : c)) : esc(c)}">${esc(c === "-" ? "основное" : c)}</th>`).join("")}<th scope="col" class="c-buy">Количество</th></tr></thead><tbody>${rows}</tbody></table><p class="none" hidden>В этом узле такой позиции нет.</p></div>
      <ul class="foot-notes">${foot}<li>${vars ? "Количество в изделии по исполнениям; «—»: деталь не входит в исполнение. " : ""}Позиции без числа: деталь не входит.</li></ul></section></div></div>`, ld: [crumbLd([["Запасные части", "/katalog/"], [m.cname, `/katalog/${m.slug}/`], [`Рис. ${n.fig}`]])] });
  });
}

// ---------- part pages ----------
for (const p of parts) {
  const ms = p.models.map((s) => mBy[s]);
  const inNodes = ms.flatMap((m) => (p.figures[m.slug] || []).map((f) => ({ m, f })));
  const first = ms[0];
  const body = `<div class="wrap cat part-page">${crumbs([["Запасные части", "/katalog/"], [first.cname, `/katalog/${first.slug}/`], [p.designation]])}${head1(`${esc(p.name)} ${sku(p.designation)}`)}
    <div class="part-grid"><dl class="req part-kv"><div><dt>Обозначение</dt><dd>${sku(p.designation)}</dd></div><div><dt>Наименование</dt><dd>${esc(p.name)}</dd></div><div><dt>Группа</dt><dd>${esc(p.type)}</dd></div>
      <div><dt>Применяется</dt><dd>${ms.map((m) => `<a href="${u(`/katalog/${m.slug}/`)}">${esc(m.cname)}</a>`).join(", ")}${ms.length > 1 ? ' <span class="muted">(уточните при заказе)</span>' : ""}</dd></div>
      ${inNodes.length ? `<div><dt>На чертежах</dt><dd>${inNodes.map(({ m, f }) => `<a href="${u(`/katalog/${m.slug}/ris-${f}/`)}">${esc(m.cname)}, рис.&nbsp;${f}</a>`).join(", ")}</dd></div>` : ""}
      <div><dt>Цена за ед.</dt><dd>${price(p)}${p.price_rub ? ' <span class="muted">по прайсу 2025 г.</span>' : ""}</dd></div></dl>
      <div class="part-buy"><p class="muted">Добавьте позицию в список запроса и отправьте письмо, или позвоните: <a href="tel:${esc(C.tel)}">${esc(C.phone)}</a>.</p>${buy(p.designation, p.name, ms.map((m) => m.cname).join(", "))}</div></div></div>`;
  const ld = [crumbLd([["Запасные части", "/katalog/"], [first.cname, `/katalog/${first.slug}/`], [p.designation]]), { "@context": "https://schema.org", "@type": "Product", name: p.name, sku: p.designation, brand: { "@type": "Brand", name: C.operator }, description: `${p.name} ${p.designation}, запасная часть для ${ms.map((m) => m.cname).join(", ")}` }];
  page({ url: `/detal/${p.slug}/`, title: `${p.name} ${p.designation}: запчасть для ${ms.map((m) => m.cname).join(", ")}`, description: `${p.name} ${p.designation}, запасная часть для реверс-редукторной передачи ${ms.map((m) => m.cname).join(", ")}. Группа: ${p.type}. Подбор по заводскому каталогу, ООО «Дело», Барнаул.`, section: "katalog", body, ld });
}

// ---------- documents ----------
const hrefOf = (h) => (h.startsWith("/") ? u(h) : u("/" + h));
page({ url: "/dokumenty/", title: "Техническая документация: руководства и каталоги", description: "Руководства по эксплуатации и каталоги деталей судовых реверс-редукторов РРП-300, РРП-3Д6, РРП-3Д12 в PDF и сканах.", section: "dokumenty",
  body: `<div class="wrap cat">${crumbs([["Техническая документация"]])}${head1("Техническая документация", "", "Каталоги и руководства. Новые документы добавляются по мере подготовки.", "art-doc")}${DOCS.map((g) => `<section class="ar-group"><h2>${esc(g.group)}</h2><ul class="ar-list archive">${g.items.map((d) => `<li${d.soon ? ' class="ar-soon"' : ""}><svg class="ar-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2.5h8l4.5 4.5v14.5H6z M14 2.5V7h4.5"/></svg><span class="ar-t">${d.slug ? `<a href="${u(`/dokumenty/${d.slug}/`)}">${esc(d.title)}</a>` : esc(d.title)}</span><span class="ar-p">${esc(d.product)}</span><span class="ar-f">${d.soon ? '<span class="badge">В подготовке</span>' : esc(d.format)}</span><span class="ar-a">${d.links.map((l) => `<a class="btn btn-line btn-sm" href="${hrefOf(l.href)}"${/\.pdf/.test(l.href) ? ' target="_blank" rel="noopener"' : ""}>${esc(l.label)}</a>`).join("")}</span></li>`).join("")}</ul></section>`).join("")}</div>`, ld: [crumbLd([["Техническая документация"]])] });
page({ url: "/dokumenty/katalog-rrp-300/", title: "Каталог деталей РРП-300: сканы страниц", description: `Сканы ${SCANS.length} страниц каталога деталей реверс-редукторной передачи РРП-300.`, section: "dokumenty",
  body: `<div class="wrap cat">${crumbs([["Техническая документация", "/dokumenty/"], ["Каталог деталей РРП-300"]])}${head1("Каталог деталей РРП-300: сканы страниц", "", `${SCANS.length} страниц. Нажмите страницу, чтобы открыть её в полном размере.`)}<ul class="scans">${SCANS.map((s) => `<li><a href="${u("/" + s.full)}" target="_blank" rel="noopener"><img src="${u("/" + s.thumb)}" width="420" height="305" alt="Страница ${s.n}: ${esc(s.title)}" loading="lazy"><span>${s.n}. ${esc(s.title)}</span></a></li>`).join("")}</ul></div>`, ld: [] });

// ---------- contacts: how to find us (address + one own district map, no third-party code) ----------
{
  const K = S.contacts;
  const body = `<div class="wrap cat find-page">${crumbs([["Как нас найти"]])}${head1("Как нас найти", "", `${esc(C.operator)}, ${esc(C.address)}`)}
    <section class="find-top" aria-label="Адрес">
      <div class="find-card"><p class="find-k">Адрес</p><p class="find-addr">${esc(C.address)}</p>
        <dl class="find-kv"><div><dt>Телефон</dt><dd><a href="tel:${esc(C.tel)}">${esc(C.phone)}</a>${C.phone2 ? `<br><a href="tel:${esc(C.tel2)}">${esc(C.phone2)}</a>` : ""}</dd></div><div><dt>E-mail</dt><dd><a href="mailto:${esc(C.email)}">${esc(C.email)}</a></dd></div>${K.hours ? `<div><dt>Часы работы</dt><dd>${esc(K.hours)}</dd></div>` : ""}</dl>${K.directions ? `<p class="find-dir"><b>Как добраться.</b> ${esc(K.directions).replace(/\n/g, "<br>")}</p>` : ""}</div>
    </section>
    <figure class="find-fig"><img src="${u("/img/map-district.webp")}" width="1400" height="860" alt="Обзорная карта: ООО «Дело» в районе Южный, подсвечены Южный тракт и Змеиногорский тракт, на севере центр Барнаула"><figcaption>Карта: © участники <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap</a>.</figcaption></figure>
  </div>`;
  page({ url: "/kontakty/", title: "Как нас найти: контакты и схема проезда", description: `${C.operator}: адрес, телефон, e-mail и карта района Южный, Барнаул. ${C.address}.`, section: "kontakty", body,
    ld: [{ ...orgLd, geo: { "@type": "GeoCoordinates", latitude: K.lat, longitude: K.lon } }, crumbLd([["Как нас найти"]])] });
}

// ---------- personal data policy (152-FZ). No server forms: requests leave as the visitor's own e-mail; Metrika only after consent; the cookie choice is logged on the server ----------
{
  const P = (h, ps, id) => `<section${id ? ` id="${id}"` : ""}><h2>${h}</h2>${ps.map((x) => (/^<(ul|div)/.test(x) ? x : `<p>${x}</p>`)).join("")}</section>`;
  const li = (xs) => `<ul>${xs.map((x) => `<li>${x}</li>`).join("")}</ul>`;
  const mail = `<a href="mailto:${esc(C.email)}">${esc(C.email)}</a>`;
  const goal = (h, rows) => `<div class="pd-goal"><h3>${h}</h3><dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl></div>`;
  const settingsBtn = C.metrika_id ? `<button type="button" class="linkish" data-privacy-open>Настройки cookie</button>` : "«Настройки cookie»";
  const body = `<div class="wrap cat policy">${crumbs([["Политика обработки персональных данных"]])}${head1("Политика обработки персональных данных", "", "Редакция от 28.11.2026")}
  ${P("1. Кто обрабатывает данные", [`Оператор персональных данных: ${esc(C.operator)}, ИНН ${esc(C.inn)}, ОГРН ${esc(C.ogrn)}, адрес: ${esc(C.address)}. Телефон: <a href="tel:${esc(C.tel)}">${esc(C.phone)}</a>, e-mail: ${mail}.`, "Политика действует для сайта reduktor22.ru и составлена по Федеральному закону от 27.07.2006 № 152-ФЗ «О персональных данных»."])}
  ${P("2. Какие данные мы получаем", ["На сайте нет серверных форм для заявок. Письмо-заявка формируется в почтовой программе посетителя и отправляется им самостоятельно. Данные к нам попадают так:", li([
    "<b>Ваши обращения.</b> Если вы звоните или пишете нам, мы получаем то, что вы сообщили: имя, телефон, e-mail, название организации, должность, текст обращения.",
    "<b>Технические сведения.</b> Сервер хостинг-провайдера при запросах записывает в журнал IP-адрес, адрес страницы, время запроса и сведения о браузере.",
    "<b>Запись выбора по cookie.</b> Когда вы выбираете настройки cookie, сервер сайта сохраняет служебную запись: случайный номер записи, ваш выбор, версию текста согласия и время. Имя, телефон, e-mail, IP-адрес и содержимое заявки в эту запись не попадают.",
    "<b>Яндекс Метрика, только с вашего согласия.</b> Если вы разрешили аналитику, работает сервис Яндекс Метрика: cookie, IP-адрес, сведения о браузере и устройстве, просмотренные страницы и действия на них, включая запись сеансов (Вебвизор). Содержимое списка заявки скрыто от записи. Без разрешения Метрика не загружается.",
    "<b>Данные в вашем браузере.</b> Список заявки и копия вашего выбора по cookie хранятся в вашем браузере (localStorage). Список заявки нам не передаётся."])])}
  ${P("3. Цели, данные, основания и сроки", [`<div class="pd-goals">${[
    goal("Ответить на обращение, подготовить предложение, заключить и исполнить договор", [["Данные", "имя, телефон, e-mail, организация, должность, текст обращения"], ["Чьи", "клиенты и их представители, другие обратившиеся"], ["Основание", "подготовка и исполнение договора, если вы являетесь его стороной, выгодоприобретателем или поручителем (п. 5 ч. 1 ст. 6 152-ФЗ); обработка деловых контактов представителей организаций и ответ на обращения в рамках законных интересов оператора при соблюдении ваших прав (п. 7 ч. 1 ст. 6); исполнение обязанностей, установленных законом, в применимых случаях (п. 2 ч. 1 ст. 6)"], ["Срок", "обращения без договора: не дольше 3 лет после последнего обращения; договоры и первичные документы: в сроки, установленные законом"]]),
    goal("Работа и безопасность сайта", [["Данные", "IP-адрес, адрес страницы, время запроса, сведения о браузере"], ["Чьи", "посетители сайта"], ["Основание", "законный интерес оператора (п. 7 ч. 1 ст. 6 152-ФЗ)"], ["Срок", "журналы сервера хранятся у хостинг-провайдера по его правилам"]]),
    goal("Подтвердить, что согласие на аналитику получено или отозвано", [["Данные", "случайный номер записи, выбор, версия и контрольная сумма текста согласия, время"], ["Чьи", "посетители, сделавшие выбор по cookie"], ["Основание", "исполнение обязанности оператора доказать получение согласия (п. 2 ч. 1 ст. 6, ч. 3 ст. 9 152-ФЗ)"], ["Срок", "3 года после записи"]]),
    goal("Статистика посещаемости, чтобы делать сайт удобнее", [["Данные", "cookie, IP-адрес, сведения о браузере и устройстве, просмотренные страницы и действия на них, запись сеансов"], ["Чьи", "посетители, разрешившие аналитику"], ["Основание", `ваше <a href="${u("/soglasie/")}">согласие</a> (п. 1 ч. 1 ст. 6 152-ФЗ)`], ["Срок", "до отзыва согласия или окончания срока выбора (12 месяцев), если цель не достигнута ранее. Данные в Метрике хранятся и удаляются по правилам Яндекса"]])].join("")}</div>`,
    "Сайт не запрашивает специальные категории и биометрические персональные данные. Просим не направлять их в обращениях."])}
  ${P("4. Как обрабатываем", ["Обработка смешанная: с использованием компьютеров и без них. Действия с данными: сбор, запись, систематизация, хранение, уточнение, использование, передача по поручению (раздел 5), блокирование, удаление и уничтожение.", "При достижении цели или отзыве согласия, если нет иных законных оснований, мы прекращаем обработку и уничтожаем данные в сроки, предусмотренные статьёй 21 152-ФЗ (как правило, не более 30 дней). Уничтожение подтверждается в установленном порядке."])}
  ${P("5. Кому передаются данные", ["Мы не продаём и не публикуем персональные данные. Данные обрабатывают по нашему поручению или в рамках оказываемых нам услуг:", li(["ООО «ЯНДЕКС», сервис Яндекс Метрика: необязательная аналитика, только при вашем согласии, по нашему поручению в объёме условий сервиса;", "ООО «Хостланд»: размещение сайта и журнал выбора по cookie на серверах в России;", "почтовый сервис Mail.ru: переписка по адресу " + mail + "."]), "Данные также могут быть предоставлены уполномоченным государственным органам в случаях, установленных законом.", "При сборе персональных данных граждан РФ запись, систематизация, накопление, хранение, уточнение и извлечение выполняются с использованием баз данных на территории Российской Федерации (ч. 5 ст. 18 152-ФЗ). Трансграничная передача персональных данных не осуществляется."])}
  ${P("6. Как защищаем", ["Доступ к обращениям есть только у сотрудников, которые их обрабатывают. Сайт работает по защищённому протоколу HTTPS, доступ к почте и хостингу закрыт паролями, журнал выбора по cookie хранится вне публичной части сайта."])}
  ${P("7. Ваши права и как к нам обратиться", ["Вы можете узнать, обрабатываем ли мы ваши данные, какие, зачем и на каком основании, кому передаём и сколько храним; потребовать уточнить, заблокировать или уничтожить данные; отозвать согласие; обжаловать наши действия в Роскомнадзоре или в суде.", "Напишите на " + mail + " или по адресу " + esc(C.address) + ". Укажите, как с вами связаться и какие данные или обращение имеются в виду. Срок предоставления сведений: 10 рабочих дней; при наличии законных оснований он может быть продлён не более чем на 5 рабочих дней с мотивированным уведомлением. Иные требования исполняются в сроки, установленные законом. Проверка личности соразмерна виду запроса."])}
  ${P("8. Cookie и Яндекс Метрика", [`Сайт использует локальное хранилище браузера для списка заявки и сохранения настроек конфиденциальности. Без разрешения аналитики Яндекс Метрика не загружается. При разрешении она может использовать cookie и иные идентификаторы для статистики посещений. Текст согласия: <a href="${u("/soglasie/")}">согласие на обработку персональных данных для аналитики</a>.`, `Изменить выбор можно в любой момент: ${settingsBtn} в нижней части любой страницы. Выбор действует 12 месяцев, затем сайт спросит снова. Cookie можно удалить или ограничить в браузере; для отказа от сбора данных Метрикой на всех сайтах есть <a href="https://yandex.ru/support/metrica/ru/general/opt-out" rel="noopener">Блокировщик Яндекс Метрики</a>. Подробнее: <a href="https://yandex.ru/support/metrica/ru/general/cookie-usage" rel="noopener">cookie Яндекс Метрики</a> и <a href="https://yandex.ru/legal/confidential/ru/" rel="noopener">политика конфиденциальности Яндекса</a>.`])}
  ${P("9. Изменения политики", ["Действующая редакция всегда на этой странице. Дата редакции указана в начале документа."])}
  </div>`;
  page({ url: "/politika/", title: "Политика обработки персональных данных", description: `Как ${C.operator} обрабатывает персональные данные посетителей сайта reduktor22.ru: какие данные, зачем, кому передаются, ваши права.`, section: "", body, ld: [crumbLd([["Политика обработки персональных данных"]])] });
}

// ---------- consent for analytics: a separate document (152-FZ art. 9 p. 1 as amended by 156-FZ); text = CONSENT_* constants, hashed for the log ----------
{
  const body = `<div class="wrap cat policy">${crumbs([["Политика обработки персональных данных", "/politika/"], ["Согласие на аналитику"]])}${head1("Согласие на обработку персональных данных для аналитики", "", `Редакция от ${CONSENT_VER.split("-").reverse().join(".")}`)}
  <section><p>${esc(CONSENT_INTRO)}</p><dl class="pd-consent">${CONSENT_ITEMS.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
  ${C.metrika_id ? `<p><button type="button" class="btn btn-line" data-privacy-open>Настройки cookie</button></p>` : ""}
  <p class="small muted">Контрольная сумма текста (SHA-256): <span class="sku">${CONSENT_HASH.slice(0, 16)}</span>. Подробнее: <a href="${u("/politika/")}">политика обработки персональных данных</a>.</p></section></div>`;
  page({ url: "/soglasie/", title: "Согласие на обработку персональных данных для аналитики", description: "Текст согласия посетителя сайта reduktor22.ru на обработку данных сервисом Яндекс Метрика: цель, данные, срок, как отозвать.", section: "", body, ld: [crumbLd([["Политика обработки персональных данных", "/politika/"], ["Согласие на аналитику"]])] });
}

// ---------- one page per PDF document: search engines get an HTML page to show instead of the bare file ----------
const DOCPAGES = DOCS.flatMap((g) => g.items).filter((d) => d.slug);
const pageLink = (pdf, n) => `${u("/" + pdf)}#page=${n}`;
for (const d of DOCPAGES) {
  const url = `/dokumenty/${d.slug}/`, rel_ = d.models.map((s) => mBy[s]).filter(Boolean);
  const toc = d.toc ? `<section aria-labelledby="toc-h"><h2 id="toc-h">Содержание</h2><ul class="doc-toc">${d.toc.map(([t, n]) => n ? `<li><a href="${pageLink(d.pdf, n)}" target="_blank" rel="noopener">${esc(t)}</a><span class="nums">${n}</span></li>` : `<li class="doc-toc-part">${esc(t)}</li>`).join("")}</ul></section>` : "";
  const body = `<div class="wrap model-page">${crumbs([["Техническая документация", "/dokumenty/"], [d.title]])}${head1(esc(d.title), "", esc(d.format))}
    <div class="model-grid"><figure class="model-pic doc-cover"><a href="${u("/" + d.pdf)}" target="_blank" rel="noopener"><img src="${u("/" + d.cover + ".webp")}" width="600" height="${d.cover_h}" alt="Обложка: ${esc(d.title)}" fetchpriority="high"></a></figure>
    <div class="model-info">${d.summary.map((t) => `<p>${esc(t)}</p>`).join("")}
    <p class="mcard-btns"><a class="btn btn-white" href="${u("/" + d.pdf)}" target="_blank" rel="noopener">Открыть PDF</a>${d.section ? ` <a class="btn btn-line" href="${pageLink(d.pdf, d.section[1])}" target="_blank" rel="noopener">${esc(d.section[0])}, стр. ${d.section[1]}</a>` : ""}</p>
    <p>${rel_.map((m) => `<a href="${u(`/produkciya/${m.slug}/`)}">${esc(m.name)}: характеристики</a>`).concat([...new Set(rel_.map((m) => catOf(m)))].filter((m) => withCat.includes(m)).map((m) => `<a href="${u(`/katalog/${m.slug}/`)}">Запчасти ${esc(m.cname)}</a>`)).join(" · ")}</p></div></div>${toc}</div>`;
  const ld = [crumbLd([["Техническая документация", "/dokumenty/"], [d.title]]), { "@context": "https://schema.org", "@type": "DigitalDocument", name: d.title, url: abs(url), encodingFormat: "application/pdf", contentUrl: abs("/" + d.pdf), image: abs("/" + d.cover + ".jpg"), publisher: { "@type": "Organization", name: C.operator } }];
  page({ url, title: d.seo_title, description: d.summary.join(" ").slice(0, 250).replace(/\s+\S*$/, "") + "…", section: "dokumenty", body, ld, image: "/" + d.cover + ".jpg" });
}

// ---------- 404, sitemap, robots, static files ----------
fs.mkdirSync(DIST, { recursive: true });
page({ url: "/404.html", title: "Страница не найдена", description: "Страница не найдена.", section: "", body: `<div class="wrap cat"><h1>Страница не найдена</h1><p>Проверьте адрес или найдите деталь по номеру.</p><form class="cat-search" action="${u("/katalog/vse/")}" method="get" role="search"><label class="sr" for="cs">Номер детали или название</label><input id="cs" type="search" class="ym-disable-keys" name="q" placeholder="Номер детали или название" autocomplete="off"><button class="btn btn-white" type="submit">Найти</button></form><p>Или откройте <a href="${u("/katalog/")}">каталог запчастей</a>, <a href="${u("/#produkciya")}">нашу продукцию</a>. Телефон: <a href="tel:${esc(C.tel)}">${esc(C.phone)}</a>.</p></div>` });
fs.cpSync(path.join(ROOT, "public"), DIST, { recursive: true });
{ // Link: rel=canonical in the HTTP header of each PDF -> the HTML page that presents it (Yandex and Google support this for non-HTML files)
  const canon = new Map(DOCPAGES.map((d) => [d.pdf, `/dokumenty/${d.slug}/`]));
  for (const [slug, fs_] of Object.entries(FIGS)) for (const f of fs_) if (f.pdf && !canon.has(f.pdf)) canon.set(f.pdf, `/produkciya/${slug}/`);
  if (!canon.has(S.cert.pdf)) canon.set(S.cert.pdf, "/"); // the certificate is shown on the home page
  const pdfs = fs.readdirSync(path.join(DIST, "assets")).filter((f) => f.endsWith(".pdf"));
  for (const f of pdfs) if (!canon.has("assets/" + f)) throw new Error(`no canonical page for assets/${f}`);
  fs.writeFileSync(path.join(DIST, "assets", ".htaccess"), `<IfModule mod_headers.c>\n${pdfs.map((f) => `<Files "${f}">\nHeader set Link "<${abs(canon.get("assets/" + f))}>; rel=\\"canonical\\""\n</Files>`).join("\n")}\n</IfModule>\n`);
}
const urls = written.filter((p) => !p.endsWith(".html"));
fs.writeFileSync(path.join(DIST, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((p) => `<url><loc>${abs(p)}</loc></url>`).join("\n")}\n</urlset>\n`);
fs.writeFileSync(path.join(DIST, "robots.txt"), INDEX ? `User-agent: *\nAllow: /\nSitemap: ${abs("/sitemap.xml")}\n` : "User-agent: *\nDisallow: /\n");
console.log(`built ${written.length} pages into dist/ (BASE="${BASE}", INDEX=${INDEX ? 1 : 0})`);
