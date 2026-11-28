// Privacy choice end to end (TZ 1.2 tests T01-T07): builds with a test counter, serves dist/ with php -S (real consent endpoint),
// stubs mc.yandex.ru and records every request to it. Chromium + WebKit. Usage: node qa/privacy-flow.mjs
import { execSync, spawn } from "node:child_process";
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.HOME + "/Documents/Projects/Reductor/_archive/2026-11-03/v5-ab/node_modules/playwright");
const ROOT = path.join(import.meta.dirname, ".."), PORT = 4362, O = `http://localhost:${PORT}`, LOG = fs.mkdtempSync(path.join(os.tmpdir(), "rr-plog-"));
execSync("node build.mjs", { cwd: ROOT, env: { ...process.env, METRIKA_ID: "12345678" }, stdio: "ignore" });
const srv = spawn("php", ["-S", `127.0.0.1:${PORT}`, "-t", "dist"], { cwd: ROOT, env: { ...process.env, RR_PRIVACY_TEST_ORIGIN: O, RR_PRIVACY_LOG_DIR: LOG }, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const logLines = () => fs.readdirSync(LOG).flatMap((f) => fs.readFileSync(path.join(LOG, f), "utf8").trim().split("\n").filter(Boolean).map(JSON.parse));
let fails = 0; const check = (name, cond, extra = "") => { console.log(`${cond ? "ok  " : "FAIL"} ${name}${extra ? " " + extra : ""}`); if (!cond) fails++; };
const PAGE = `${O}/katalog/vse/`;

for (const [bn, bt] of [["chromium", chromium], ["webkit", webkit]]) {
  console.log(`--- ${bn}`);
  const br = await bt.launch();
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 } });
  const ym = []; // every request to Yandex Metrika
  await ctx.route(/mc\.yandex\./, (r) => { ym.push(r.request().url()); r.fulfill({ status: 200, contentType: "application/javascript", body: "" }); });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  const n0 = logLines().length;

  // T01 clean profile: banner, nothing sent to Metrika, no _ym cookies
  await p.goto(PAGE); await p.waitForTimeout(400);
  check("T01 banner shown on first visit", await p.isVisible("#cookie"));
  check("T01 no Metrika requests before choice", ym.length === 0, `(${ym.length})`);
  check("T01 no _ym cookies", !(await ctx.cookies()).some((c) => c.name.startsWith("_ym")));
  check("T01 buttons equal size", await p.evaluate(() => { const [a, b] = [...document.querySelectorAll("#cookie .cookie-btns .btn")].map((x) => x.getBoundingClientRect()); return Math.abs(a.width - b.width) < 2 && Math.abs(a.height - b.height) < 2; }));

  // T02 refuse: hidden, logged, no Metrika after reload, catalog still works
  await p.click("#cookie [data-consent=necessary]"); await p.waitForTimeout(400);
  check("T02 banner hidden after refusal", await p.isHidden("#cookie"));
  await p.reload(); await p.waitForTimeout(400);
  check("T02 no banner and no Metrika on revisit", (await p.isHidden("#cookie")) && ym.length === 0, `(ym ${ym.length})`);
  const L2 = logLines().slice(n0); check("T02 refusal logged", L2.some((l) => l.action === "necessary"));
  await p.locator("[data-add]").first().click(); await p.waitForTimeout(200);
  check("T02 request list works without analytics", (await p.evaluate(() => JSON.parse(localStorage.getItem("rr-cart") || localStorage.getItem(Object.keys(localStorage).find((k) => k !== "privacy_choice_v1")) || "[]").length)) > 0);

  // T03 allow via settings: logged with receipt, Metrika loads once with webvisor on and trackLinks off
  await p.click("[data-privacy-open]"); await p.waitForTimeout(150);
  check("T07 settings dialog opens", await p.evaluate(() => document.getElementById("privacy").open));
  check("T07 switch off by default", (await p.getAttribute("[data-privacy-switch]", "aria-checked")) === "false");
  await p.click("[data-privacy-switch]"); await p.click("[data-privacy-save]"); await p.waitForTimeout(800);
  const st = await p.evaluate(() => JSON.parse(localStorage.getItem("privacy_choice_v1")));
  check("T03 choice stored with receiptId", st && st.choice === "analytics" && /^[0-9a-f]{32}$/.test(st.receiptId || ""));
  check("T03 expiry about 12 months", st && Math.abs(Date.parse(st.expiresAt) - Date.parse(st.updatedAt) - 365 * 864e5) < 6e4);
  check("T03 analytics logged with same receipt", logLines().some((l) => l.action === "analytics" && l.receiptId === st.receiptId));
  check("T03 Metrika tag requested", ym.some((u) => /tag\.js/.test(u)));
  const init = await p.evaluate(() => (window.ym && window.ym.a || []).find((a) => a[1] === "init"));
  check("T03 init: webvisor on, trackLinks off", init && init[2].webvisor === true && init[2].trackLinks === false, JSON.stringify(init && init[2]));
  check("T03 request dialog hidden from Webvisor", await p.evaluate(() => document.getElementById("cart").classList.contains("ym-hide-content")));
  check("T03 search fields not recorded by Webvisor", await p.evaluate(() => [...document.querySelectorAll('input[type=search], textarea')].every((i) => i.classList.contains("ym-disable-keys"))));

  // T06 request text never goes to Metrika: goals only carry names
  await p.evaluate(() => { window.__mail = null; });
  const calls = await p.evaluate(() => JSON.stringify((window.ym && window.ym.a) || []));
  check("T06 no mailto/request text in Metrika calls", !/mailto|body=|СБ|subject/.test(calls));

  // T04 withdraw via settings: logged, _ym cookies removed, reload without Metrika
  await ctx.addCookies([{ name: "_ym_uid", value: "123", url: O }]);
  await p.click("[data-privacy-open]"); await p.click("[data-privacy-switch]");
  const before = ym.length;
  await Promise.all([p.waitForNavigation({ timeout: 8000 }).catch(() => {}), p.click("[data-privacy-save]")]); await p.waitForTimeout(600);
  check("T04 withdrawal logged", logLines().some((l) => l.action === "withdrawn"));
  check("T04 _ym cookies removed", !(await ctx.cookies()).some((c) => c.name.startsWith("_ym")));
  check("T04 no Metrika after withdrawal reload", ym.length === before, `(+${ym.length - before})`);
  check("T04 choice is necessary", (await p.evaluate(() => JSON.parse(localStorage.getItem("privacy_choice_v1")).choice)) === "necessary");

  // T05 endpoint failure: analytics stays off, nothing stored as analytics
  await p.evaluate(() => localStorage.removeItem("privacy_choice_v1")); await p.reload();
  await p.route(/privacy-choice\.php/, (r) => r.fulfill({ status: 500, body: "{}" }));
  const b5 = ym.length; await p.click("#cookie [data-consent=analytics]"); await p.waitForTimeout(600);
  check("T05 failed log: no Metrika, banner stays", ym.length === b5 && (await p.isVisible("#cookie")));
  check("T05 failed log: toast shown", /Не удалось сохранить/.test(await p.textContent("#toast")));
  await p.unroute(/privacy-choice\.php/);

  // T05 expired and old-version choices count as no choice
  for (const [k, v] of [["expired", { choice: "analytics", consentVersion: "2026-11-28", updatedAt: "2024-01-01T00:00:00Z", expiresAt: "2025-01-01T00:00:00Z", receiptId: "x" }], ["old version", { choice: "analytics", consentVersion: "2000-01-01", updatedAt: new Date().toISOString(), expiresAt: "2999-01-01T00:00:00Z", receiptId: "x" }]]) {
    await p.evaluate((v) => localStorage.setItem("privacy_choice_v1", JSON.stringify(v)), v); const b = ym.length; await p.reload(); await p.waitForTimeout(300);
    check(`T05 ${k} choice: banner again, no Metrika`, (await p.isVisible("#cookie")) && ym.length === b);
  }

  // T07 keyboard: Escape closes the dialog
  await p.click("[data-privacy-open]"); await p.keyboard.press("Escape"); await p.waitForTimeout(150);
  check("T07 Escape closes settings", !(await p.evaluate(() => document.getElementById("privacy").open)));
  // T07 widths: no horizontal scroll with the banner and with the dialog open
  for (const w of [320, 375, 768, 1024, 1440]) {
    await p.setViewportSize({ width: w, height: 800 }); await p.goto(`${O}/politika/`);
    const ov1 = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await p.click("[data-privacy-open] >> nth=0"); const ov2 = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(`T07 ${w}px no horizontal scroll`, ov1 <= 0 && ov2 <= 0, `(${ov1}, ${ov2})`); await p.keyboard.press("Escape");
  }
  check("no page errors", errs.length === 0, errs.join(" | "));
  await br.close();
}
srv.kill(); fs.rmSync(LOG, { recursive: true, force: true });
execSync("node build.mjs", { cwd: ROOT, stdio: "ignore" }); // restore the normal build
console.log(fails ? `${fails} FAILED` : "privacy flow ok"); process.exit(fails ? 1 : 0);
