# 《赛博颠勺》项目交接文档（Handoff）

> 本文档面向后续接手开发的 AI 助手或开发者，完整记录当前项目状态、代码结构、已解决的真机坑位、多食材递进设计以及下一阶段升级计划。

---

## 1. 产品方向与核心判断（已与作者对齐）

- **最终确认方向**：**不同关煎不同食材**（而不是全做煎蛋），但**保留并深化“真实生熟变化 + 粘锅到脱锅手感 + 早翻/晚翻惩罚”**，让每一关既有新的视觉惊喜，又有截然不同的操作难点与物理手感。
- **核心设计原则**：
  1. **视觉风格（已定稿）**：清爽 3D 玩具风、90° 正俯视铁锅、黄铜铆钉套箍、浅枫木长手柄与拇指凹窝、薄荷绿底色、极简白色立体数字；快糊时**整屏连同手机上下栏一起变成脉冲鲜红**。
  2. **核心手感**：零延迟、所见即所得——倾斜滑菜、抬腕颠锅、自动水平校准、不穿锅壁、掉落扣分。
  3. **多端交付**：
     - **在线网页版**（HTTPS，供手机浏览器直接玩和拍视频）
     - **小红书小工具版**（离线 ZIP，接入小红书官方陀螺仪、官方振动与屏幕常亮）

---

## 2. 现有代码库、线上网址与小红书资产总览

| 项目 | 本地目录 | 线上/平台状态 | 说明 |
| --- | --- | --- | --- |
| **主项目：多食材三关网页版（已升级）** | [cyber-wok-simulator](file:///Users/a1/.gemini/antigravity/scratch/cyber-wok-simulator) | https://huangbai-ai.github.io/cyber-wok-simulator/ （仓库 `huangbai-AI/cyber-wok-simulator`，`main:/docs`） | **当前主推方向**：荷包蛋（流液定型）→ 香煎鱼块（粘皮定型）→ 黄金蛋炒饭（打散出锅气） |
| 支线保留：纯煎蛋 1/2/3 颗网页版 | [egg-master](file:///Users/a1/.gemini/antigravity/scratch/egg-master) | https://huangbai-ai.github.io/egg-master/ （仓库 `huangbai-AI/egg-master`，`main:/docs`） | 保留做对照参考，含 1/2/3 颗错峰煎蛋机制 |
| 小红书小工具版（1.0.0 审核中） | [egg-master-xhs](file:///Users/a1/.gemini/antigravity/scratch/egg-master-xhs) | 小红书正式环境 `appId: 6b12fb4553ca3e00150c7d13`，版本 `1.0.0`（审核中） | 已接入小红书官方陀螺仪/振动/屏幕常亮，记录见 [publish-record.json](file:///Users/a1/.gemini/antigravity/scratch/egg-master-xhs/publish-record.json) |

### 主项目文件结构（`cyber-wok-simulator`）
- `index.html`：极简 HUD（立体数字、3 关圆点、状态+得分+一键「校准」、底部浮动提示、红屏警报层）
- `src/style.css`：样式与红屏脉冲动画，背景边缘色与状态栏主题色无缝对齐
- `src/wokBuilder.js`：90° 正俯视 3D 铁锅碗体、黄铜套箍、木柄与凹窝（导出 `PAN_CENTER_Y`、`PAN_INNER_R`、`PAN_OUTER_R`、`getPanFloorZ`）
- `src/textures.js`：程序化铸铁纹理、枫木纹、鱼皮/鱼肉/金黄煎面纹理
- `src/eggEntity.js`：自定义着色器 3D 荷包蛋（粘稠生液下坡流淌摊长 `uFlowAcc`、湿亮液态涟漪、由外向内泛白起泡凝固、金黄脆边、焦黑、早翻扯碎破洞 + 爆黄流淌）
- `src/levels.js`：三关玩法与物理引擎（`LevelManager`）
- `src/sensors.js`：自动水平校准 + 4° 防抖死区 + 零延迟抬腕识别 + 拖拽/键盘兜底
- `src/audio.js`：零外部素材合成音效（下锅滋啦、脱锅轻响、早翻扯碎、颠锅破风、落锅、扣分、糊锅报警）与震动
- `src/main.js`：轻量化渲染循环、手机状态栏/地址栏颜色实时联动、自动化测试钩子 `window.__WOK_APP__`
- `vite.config.js`：`base: './'`，构建输出到 `docs/` 直接发布到 GitHub Pages

---

## 3. 当前已实现的三关递进玩法与差异化难度

1. **第一关 · 荷包蛋（流液定型 · 入门关）**
   - **真实流动与凝固**：刚打入热锅时蛋清半透明水润发亮、粘锅不动；此时倾斜手机，蛋液会顺着下坡方向**真实流淌摊长**、蛋黄果冻般微移，随后从外圈和锅底斑块率先泛白起小泡，将流淌出的形状永久“冻住”。
   - **脱锅试滑**：熟度达 `0.45` 时“叮”地脱锅，倾斜手机荷包蛋突然顺滑滑行，边缘起金黄脆边。
   - **惩罚**：翻早（`< 0.43`）直接扯碎破洞+爆黄失败；翻晚（`>= 0.72` 整屏变红报警，`>= 1.0` 焦黑糊锅）；掉出扣 `30` 分。
2. **第二关 · 香煎鱼块（粘皮定型 + 多块齐翻 · 进阶关）**
   - **粘皮阶段**：12 块鱼段刚下锅鱼皮微粘，前约 2.8 秒强行颠锅只能小幅抖动并提示“鱼皮还粘锅，先煎两秒定型再翻”。
   - **定型齐翻**：煎定型后鱼块脱锅可滑、可连颠翻出金黄煎面；需把至少 `9` 块煎至金黄面朝上（每多翻金黄一块 `+15` 分，通关 `+60`），每掉出一块扣 `20` 分，掉超 2 块失败。
3. **第三关 · 黄金蛋炒饭（松散爆炒 + 锅气变色 + 快节奏防糊 · 终极关）**
   - **从聚团白饭到粒粒金黄**：105 颗米粒/蛋花/葱花开局略微聚团且偏蒸米饭淡白色；每次有效颠锅都会逐步打散、飞得更蓬松，并把米粒色泽逐渐染成油亮金黄的“锅气”蛋炒饭（每次 `+10` 分，连颠 15 下通关 `+60`）。
   - **快节奏高压**：糊锅倒计时缩短至 `5.6` 秒，停手几秒立刻全屏变红报警；甩太歪洒出每粒扣 `5` 分。

---

## 4. 下一阶段深度升级计划（供后续 AI 迭代）

### 阶段 A：让“液体流动与烹饪质感”再上一个台阶（最高优先级）
1. **荷包蛋真流体融合升级**
   - 当前是用高精度 3D 软盘网格 + 顶点下坡流淌累积 + 片元泛白凝固实现（手机满帧稳定）。
   - 后续可升级为**轻量 2D/3D 融球（Metaball）或点质弹簧轮廓**：允许蛋清在极度倾斜时分出更自由的液舌，甚至支持**两颗生蛋靠太近时蛋白边缘融合粘连成“连体双黄蛋”**，再在受热时一并凝固！
2. **热油滋啦与烟雾粒子系统**
   - 入锅瞬间加极轻量的油星飞溅粒子；
   - 进入红屏糊锅区（`heatRatio > 0.72`）从锅底升起半透明灰白焦烟粒子，视觉紧迫感翻倍。
3. **鱼块单块独立熟度与破皮风险**
   - 目前鱼块共用整锅定型计时；可升级为**每块鱼段独立记录底面熟度**（没贴锅底或已翻面的不继续焦糊），翻早的个别鱼块留下“粘掉一块鱼皮”的真实破皮纹理。
4. **蛋炒饭真结团与打散物理**
   - 开局生成 3～4 坨粘在一起的米饭团，前 3 次颠锅靠落地撞击把饭团真正“震散”成满锅颗粒，配合米粒色泽变金黄和锅气白雾，爽感极强。

### 阶段 B：新食材关卡与通关成就系统
- 可在 3 关基础上扩展第 4、5 关：
  - **厚切牛排**：单面高温煎出焦褐美拉德纹路，需双面各煎到五分熟/七分熟（有明确火候区间，太生不行、太老变柴）。
  - **冰花煎饺 / 滋啦培根**：培根受热会真实弯曲收缩、冒油花，难翻易飞。
- 增加**主厨段位与战绩海报**：按火候精准度、零掉菜、总分评出称号（如“米其林颠勺王 / 金边溏心大师 / 黑暗料理界新星”），在小红书版可直接调用 `postNote` / `saveImageToPhotosAlbum` 一键晒战绩。

### 阶段 C：小红书小工具版同步升级（`1.0.1`）
- 等多食材网页版手感定稿后，按 `minitool-zip-builder` 规范把新三关同步移植到 [egg-master-xhs](file:///Users/a1/.gemini/antigravity/scratch/egg-master-xhs)：
  - 复用已建好的 `src/xhsBridge.js`（官方陀螺仪 `startGyroscope`、官方振动 `vibrateShort/Long`、屏幕常亮 `setKeepScreenOn`）；
  - 保持经典 IIFE 离线脚本（禁止 `type="module"`）、ES2017/Chrome 61 兼容、零禁用 Web API、通过 `audit_artifact.py` 0 错误 0 警告；
  - 用 `redapp` 上传新包，先生成手机预览二维码请作者扫码确认，再按现有 `appId: 6b12fb4553ca3e00150c7d13` 送审 `1.0.1`（若需把小红书名称从《煎蛋大师》改为《赛博颠勺》，按 `redapp edit` 规则同时传齐 `appName`、`slogan`、`iconFileId` 三项）。

---

## 5. 必须严守的真机防坑清单（绝对不要回退！）

1. **苹果手机体感权限**：必须同时并行在 `click` / `touchend` 内同步调用 `DeviceMotionEvent.requestPermission()` 与 `DeviceOrientationEvent.requestPermission()`（禁止先后 `await` 串行，也禁止只在 `pointerdown` 里调用导致静默失败）。
2. **自动水平校准**：禁止写死“前倾 30° 为水平”！必须首帧自动把用户当前握姿（含完全平放 0°）设为零点，加 `4°` 防抖死区 + 顶部「校准」按钮 + 启动 `280ms` 防误触保护。
3. **防穿锅壁与防误倒出**：食材外径约束用 `PAN_INNER_R - item.radius * 0.96`，且 `foodRoot.rotation` 同步 `wokGroup.rotation`；纯倾斜只有持续大幅度倾倒超过 `0.35s` 才允许爬出锅沿。
4. **红屏状态栏统一**：红屏透明度变化时必须同步更新 `<meta name="theme-color">` 以及 `document.documentElement` / `document.body` 的 `backgroundColor`，并让背景渐变边缘色与状态栏色一致，避免 iOS Safari 上下残留绿条。
5. **小红书容器红线**：
   - 网页原生 `DeviceMotionEvent` / `DeviceOrientationEvent` / `navigator.vibrate` / `fetch` / `type="module"` 在小红书小工具内均被禁止；
   - 必须改用小红书在线文档开放的 `window.xhs.miniTool` 官方接口（陀螺仪返回的是 `rad/s` 角速度、最快 60ms 一帧，需做角速度抢先触发颠锅 + 带防漂移积分的倾斜滑菜）；
   - 送审前必须先跑官方 `audit_artifact.py`、生成真机预览二维码并获得用户明确“预览通过，可以送审”后再 `submit --confirm`。

---

## 6. 快速上手与验证命令

```bash
# 1. 本地开发与构建（主项目）
cd /Users/a1/.gemini/antigravity/scratch/cyber-wok-simulator
npm install
npm run dev       # 本地调试
npm run build     # 构建到 docs/

# 2. 自动化测试钩子（在浏览器控制台或 Playwright 中可用）
# window.__WOK_APP__.loadLevel(0 | 1 | 2)
# window.__WOK_APP__.setTilt(tx, ty)
# window.__WOK_APP__.setHeat(0..1)
# window.__WOK_APP__.toss(power, dirX)
# window.__WOK_APP__.calibrate()
# window.__WOK_APP__.getState()

# 3. 发布到 GitHub Pages（推送 main 分支约 30 秒生效）
git add index.html src/ docs/ HANDOFF.md
git commit -m "feat: ..."
git push origin main
```

**已安装的小红书开发/发布技能位置**（后续 AI 可直接读取）：
- [minitool-zip-builder/SKILL.md](file:///Users/a1/.gemini/config/skills/minitool-zip-builder/SKILL.md)
- [redapp-cli/SKILL.md](file:///Users/a1/.gemini/config/skills/redapp-cli/SKILL.md)
