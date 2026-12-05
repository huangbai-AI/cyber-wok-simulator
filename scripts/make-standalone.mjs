/**
 * 生成离线单文件版：把 docs/ 里的 CSS / JS 内联进一个 HTML，`file://` 直接能跑。
 *
 * 用法：npm run build && node scripts/make-standalone.mjs
 * 产物：release/cyber-wok-standalone.html（release/ 已在 .gitignore）
 *
 * 注意：陀螺仪（DeviceOrientation / DeviceMotion）需要 HTTPS 或 localhost，
 * 离线单文件版只能拖拽 / 键盘（方向键或 WASD 倾斜、空格 / W / ↑ 颠锅），
 * 所以会在页面顶部插一条提示。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..', 'docs');
const outDir = path.resolve(__dirname, '..', 'release');
const out = path.join(outDir, 'cyber-wok-standalone.html');

let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const cssMatch = html.match(/<link[^>]*rel="stylesheet"[^>]*href="\.\/assets\/([^"]+\.css)"[^>]*>/);
const jsMatch = html.match(/<script[^>]*type="module"[^>]*src="\.\/assets\/([^"]+\.js)"[^>]*><\/script>/);
if (!cssMatch || !jsMatch) throw new Error('未找到构建产物引用，请先 npm run build');

const css = fs.readFileSync(path.join(root, 'assets', cssMatch[1]), 'utf8');
const js = fs.readFileSync(path.join(root, 'assets', jsMatch[1]), 'utf8');
if (js.includes('</script')) throw new Error('JS 内含 </script，需转义');

const notice = `
    <div style="position:fixed;left:0;right:0;top:0;z-index:99;padding:6px 10px;font:12px/1.4 -apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;color:#fff;background:rgba(60,60,60,.82);text-align:center">
      离线版：陀螺仪需要 HTTPS，这里只能拖拽或用键盘（方向键 / WASD 倾斜，空格颠锅）
    </div>`;

html = html.replace(cssMatch[0], () => `<style>\n${css}\n</style>`);
html = html.replace(jsMatch[0], () => `<script type="module">\n${js}\n</script>`);
html = html.replace('<body>', () => `<body>${notice}`);

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(out, html);
console.log('written', out, (fs.statSync(out).size / 1024).toFixed(0) + ' KB');
