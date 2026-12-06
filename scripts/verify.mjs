/**
 * 三关全流程自动化回归（手机竖屏 + 真实 GPU）
 *
 * 用法：
 *   npm run build && npm run preview        # 另开一个终端
 *   node scripts/verify.mjs                 # 默认连 http://127.0.0.1:4173/
 *
 * 环境变量：
 *   WOK_URL            被测地址（默认 http://127.0.0.1:4173/）
 *   WOK_CHROME         Chrome 可执行文件路径（默认用 Playwright 自带 Chromium）
 *   PLAYWRIGHT_CORE    playwright-core 的 node_modules 路径（默认按常规依赖解析）
 *
 * ⚠️ 必须用真实 GPU：launch args 里的 `--use-angle=metal` 不能去掉。
 *    swiftshader 软件渲染只有约 6fps，会让游戏变成慢动作，所有计时类断言全部失真。
 *
 * 判定标准：三关跑完 + console error 数为 0（否则 exit 1）。
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadPlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_CORE,
    'playwright-core',
    'playwright',
    '/opt/homebrew/lib/node_modules/mcp-dingtalk-doc/node_modules/playwright-core',
  ].filter(Boolean);
  for (const c of candidates) {
    try {
      return require(c);
    } catch {
      // 试下一个
    }
  }
  throw new Error(
    '找不到 playwright-core：请先 `npm i -D playwright-core`，或设置 PLAYWRIGHT_CORE 环境变量'
  );
}

const { chromium } = loadPlaywright();

const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });

const URL = process.env.WOK_URL || 'http://127.0.0.1:4173/';

function findChrome() {
  if (process.env.WOK_CHROME) return process.env.WOK_CHROME;
  // 常见本机 Playwright Chromium 位置（找不到就交给 playwright 自己解析）
  const cache = path.join(process.env.HOME || '', 'Library/Caches/ms-playwright');
  if (fs.existsSync(cache)) {
    for (const dir of fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().reverse()) {
      const p = path.join(
        cache,
        dir,
        'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'
      );
      if (fs.existsSync(p)) return p;
    }
  }
  return undefined;
}

const EXEC = findChrome();

const errors = [];
const logs = [];

const browser = await chromium.launch({
  executablePath: EXEC,
  headless: true,
  args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'],
});

const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});

const page = await context.newPage();
page.on('console', (m) => {
  const t = m.type();
  if (t === 'error') errors.push(m.text());
  else logs.push(`[${t}] ${m.text()}`);
});
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => {
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log('shot', name);
};
const st = () => page.evaluate(() => window.__WOK_APP__.getState());
const hud = async () => (await st()).hud.subStatus;
const toast = () => page.evaluate(() => document.getElementById('toast')?.textContent || '');

await page.goto(URL, { waitUntil: 'load' });
await page.waitForFunction(() => !!window.__WOK_APP__);
await wait(600);

// ---------- Level 1 ----------
console.log('=== L1 fluid tongue ===');
await page.evaluate(() => window.__WOK_APP__.loadLevel(0));
await wait(900);
await page.evaluate(() => window.__WOK_APP__.setTilt(0.9, 0));
await wait(2000);
await shot('l1-1-fluid-tongue');
console.log('L1 hud:', await hud(), 'toast:', await toast());
await page.evaluate(() => window.__WOK_APP__.setTilt(0, 0));

console.log('=== L1 freeze + flip clear ===');
await page.evaluate(() => window.__WOK_APP__.setHeat(0.5));
await wait(500);
await shot('l1-2-frozen');
await page.evaluate(() => window.__WOK_APP__.toss(0.88, 0));
await wait(2200);
console.log('L1 after flip state:', (await st()).state, await hud());
await shot('l1-3-flipped-clear');

console.log('=== L1 early tear ===');
await page.evaluate(() => window.__WOK_APP__.loadLevel(0));
await wait(900);
await page.evaluate(() => window.__WOK_APP__.setHeat(0.2));
await wait(200);
await page.evaluate(() => window.__WOK_APP__.toss(0.88, 0));
await wait(900);
console.log('L1 tear state:', (await st()).state, 'toast:', await toast());
await shot('l1-4-early-tear');

// ---------- Level 2 ----------
console.log('=== L2 sticky ===');
await page.evaluate(() => window.__WOK_APP__.loadLevel(1));
await wait(1100);
await page.evaluate(() => window.__WOK_APP__.toss(0.88, 0));
await wait(700);
console.log('L2 sticky toast:', await toast(), '| hud:', await hud());
await shot('l2-1-sticky-torn');

console.log('=== L2 sear + toss to golden ===');
await page.evaluate(() => window.__WOK_APP__.setHeat(0.4));
await wait(400);
let l2 = null;
for (let i = 0; i < 30; i++) {
  // 等所有鱼块落稳再颠下一锅（真人节奏）
  for (let k = 0; k < 40; k++) {
    const s = await st();
    if (s.airborne === 0 || s.state !== 'playing') break;
    await wait(120);
  }
  l2 = await st();
  if (l2.state !== 'playing') break;
  await page.evaluate(() => window.__WOK_APP__.toss(0.8, 0));
  await wait(500);
  if (i === 3) await shot('l2-2-mid-toss');
  l2 = await st();
  console.log(
    `  L2 toss ${i + 1}: ${l2.hud.subStatus} airborne=${l2.airborne} drops=${l2.totalDrops} heat=${l2.heatRatio} state=${l2.state}`
  );
  if (l2.state !== 'playing') break;
  await wait(500);
}
console.log('L2 result:', l2.state, l2.hud.subStatus, 'score', l2.score, 'heat', l2.heatRatio);
await shot('l2-3-result');

console.log('=== L2 char fail ===');
await page.evaluate(() => window.__WOK_APP__.loadLevel(1));
await wait(1100);
await page.evaluate(() => window.__WOK_APP__.setHeat(0.95));
await wait(900);
const l2f = await st();
console.log('L2 char state:', l2f.state, l2f.hud.subStatus, 'toast:', await toast(), 'danger', l2f.dangerBgOpacity);
await shot('l2-4-char-fail');

// ---------- Level 6（黄金蛋炒饭，2026-12-06 起排在最后一关） ----------
console.log('=== L6 rice clumps ===');
await page.evaluate(() => window.__WOK_APP__.loadLevel(5));
await wait(1200);
console.log('L3 start hud:', await hud());
await shot('l3-1-clumps');

for (let i = 0; i < 3; i++) {
  await page.evaluate(() => window.__WOK_APP__.toss(0.75, 0));
  await wait(1400);
}
console.log('L3 after 3 tosses:', await hud());
await shot('l3-2-shattered');

// 真人节奏：每 ~4.5 秒颠一次（低于 5.6 秒焦糊线），等熟度涨到 98%
let l3 = null;
for (let i = 0; i < 24; i++) {
  await wait(4500);
  l3 = await st();
  console.log(`  L3 rest ${i + 1}: ${l3.hud.subStatus} drops=${l3.totalDrops} heat=${l3.heatRatio} state=${l3.state}`);
  if (l3.state !== 'playing') break;
  await page.evaluate(() => window.__WOK_APP__.toss(0.7, 0));
  await wait(1400);
  l3 = await st();
  if (l3.state !== 'playing') break;
}
console.log('L3 clear attempt:', l3.state, l3.hud.subStatus, 'score', l3.score, 'drops', l3.totalDrops);
await shot('l3-3-result');

console.log('=== L3 burn (stop tossing) ===');
await page.evaluate(() => window.__WOK_APP__.loadLevel(5));
await wait(1200);
let l3b = null;
for (let i = 0; i < 16; i++) {
  await wait(1000);
  l3b = await st();
  if (i === 6) await shot('l3-4-warning-smoke');
  if (l3b.state !== 'playing') break;
}
console.log('L3 burn result:', l3b.state, l3b.hud.subStatus, 'toast:', await toast(), 'danger', l3b.dangerBgOpacity);
await shot('l3-5-burn-fail');

// ---------- Level 3/4/5（块状食材：小黄鱼 / 蛋饼 / 豆腐；2026-12-06 起炒饭挪到第六关） ----------
// 策略：等到底面煎定型后轻颠（power 0.6 走 light 档），落稳后再等下一轮
const chunkPlans = [
  { idx: 2, name: 'croaker', rest: 3700 },
  { idx: 3, name: 'pancake', rest: 4200 },
  { idx: 4, name: 'tofu', rest: 3700 },
];
for (const plan of chunkPlans) {
  console.log(`=== L${plan.idx + 1} ${plan.name} ===`);
  await page.evaluate((i) => window.__WOK_APP__.loadLevel(i), plan.idx);
  await wait(1200);
  await shot(`l${plan.idx + 1}-1-start`);
  let s = null;
  for (let i = 0; i < 12; i++) {
    await wait(plan.rest);
    s = await st();
    if (s.state !== 'playing') break;
    await page.evaluate(() => window.__WOK_APP__.toss(0.6, 0));
    await wait(500);
    for (let k = 0; k < 30; k++) {
      s = await st();
      if (s.airborne === 0 || s.state !== 'playing') break;
      await wait(120);
    }
    console.log(`  ${plan.name} toss ${i + 1}: ${s.hud.subStatus} state=${s.state}`);
    if (s.state !== 'playing') break;
  }
  console.log(`${plan.name} result:`, s.state, s.hud.subStatus, 'toast:', await toast());
  await shot(`l${plan.idx + 1}-2-result`);
}

console.log('=== console errors:', errors.length);
errors.forEach((e) => console.log('ERR:', e));
fs.writeFileSync(`${OUT}/console.log`, logs.join('\n'));

await browser.close();
process.exit(errors.length > 0 ? 1 : 0);
