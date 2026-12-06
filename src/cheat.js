/**
 * 测试用作弊：左右滑直接切关（2026-12-06 应作者要求加的测试机制）
 *
 * 正式发布时怎么去掉：
 *   1. 删除本文件；
 *   2. 删除 main.js 里 `import { installCheatSwipe } from './cheat.js'` 与对应的 installCheatSwipe({...}) 调用；
 *   3. 删除 index.html 里 `<span id="cheat-badge">` 与 style.css 的 `.cheat-badge`（可选）。
 * 或者只把下面的 CHEAT_SWIPE 改成 false（保留代码但不启用）。
 *
 * 触发方式（都不占用锅柄区，所以不影响拖拽倾斜与上滑颠勺）：
 * - 触屏 / 鼠标：在「锅柄交互区」之外（屏幕上半部分）横向快滑 —— 左滑下一关、右滑上一关；
 * - 键盘：Shift + → 下一关、Shift + ← 上一关。
 */
export const CHEAT_SWIPE = true;

const SWIPE_MIN_PX = 56;
const SWIPE_MAX_MS = 2000; // 低端机帧率低，滑动可能持续 1 秒以上；上限只用来排除「慢慢拖」
const SWIPE_RATIO = 1.6;

export function installCheatSwipe({ getLevelCount, getLevelIndex, onSwitch }) {
  if (!CHEAT_SWIPE) return () => {};

  let active = null;

  const inHandleZone = (target) =>
    !!(target && target.closest && target.closest('.handle-zone'));

  const onDown = (e) => {
    // 第二根手指不打断当前手势；主指针按下则一律重新开始（防止上一手势的 pointerup 丢失后卡死）
    if (active && !e.isPrimary) return;
    active = null;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (inHandleZone(e.target)) return;
    // 圆点、校准按钮、通关卡片都有各自的点击逻辑，不抢
    if (e.target && e.target.closest && e.target.closest('button, .level-dots, .victory-card')) return;
    active = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), fired: false };
  };

  const onMove = (e) => {
    if (!active || e.pointerId !== active.id || active.fired) return;
    const dx = e.clientX - active.x;
    const dy = e.clientY - active.y;
    if (Math.abs(dx) < SWIPE_MIN_PX) return;
    if (Math.abs(dx) < Math.abs(dy) * SWIPE_RATIO) return;
    active.fired = true;
    if (performance.now() - active.t > SWIPE_MAX_MS) return;
    const count = getLevelCount();
    const cur = getLevelIndex();
    // 左滑（内容往左走）= 下一关；右滑 = 上一关
    const next = dx < 0 ? (cur + 1) % count : (cur - 1 + count) % count;
    onSwitch(next, dx < 0 ? 1 : -1);
  };

  const onUp = (e) => {
    if (active && e.pointerId === active.id) active = null;
  };

  const onKey = (e) => {
    if (!e.shiftKey || e.repeat) return;
    const count = getLevelCount();
    const cur = getLevelIndex();
    if (e.code === 'ArrowRight') {
      e.preventDefault();
      onSwitch((cur + 1) % count, 1);
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      onSwitch((cur - 1 + count) % count, -1);
    }
  };

  window.addEventListener('pointerdown', onDown, { passive: true });
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp, { passive: true });
  window.addEventListener('pointercancel', onUp, { passive: true });
  window.addEventListener('keydown', onKey);

  return () => {
    window.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    window.removeEventListener('keydown', onKey);
  };
}
