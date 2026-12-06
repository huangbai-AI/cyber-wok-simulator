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
- `src/textures.js`：程序化铸铁纹理、枫木纹、鱼皮/鱼肉/金黄煎面纹理、破皮贴图 `createFishTornSkinTexture`
- `src/eggFluid.js`：荷包蛋 CPU 融球场（1 核心 + 6 环绕 + 8 液舌球）+ 52 角度径向步进求轮廓 + 锅壁硬夹取 + `settle()` 冻形
- `src/eggEntity.js`：自定义着色器 3D 荷包蛋（轮廓由 `uniform float uRadius[52]` 动态驱动、液舌越长越薄越透、湿亮液态涟漪、由外向内泛白起泡凝固、金黄脆边、焦黑、早翻扯碎破洞 + 爆黄流淌；导出 `fluid` / `stepFluid()` / `settleFluid()`）
- `src/particles.js`：`PanParticles` 锅内粒子（油星 additive 池 64 + 焦烟普通混合池 28，动态四边形批次，零外部贴图）
- `src/levels.js`：三关玩法与物理引擎（`LevelManager`）
- `src/sensors.js`：自动水平校准 + 4° 防抖死区 + 零延迟抬腕识别 + 拖拽/键盘兜底
- `src/audio.js`：零外部素材合成音效（下锅滋啦、脱锅轻响、早翻扯碎、颠锅破风、落锅、扣分、糊锅报警）与震动
- `src/main.js`：轻量化渲染循环、手机状态栏/地址栏颜色实时联动、自动化测试钩子 `window.__WOK_APP__`
- `vite.config.js`：`base: './'`，构建输出到 `docs/` 直接发布到 GitHub Pages

---

## 3. 当前已实现的三关递进玩法与差异化难度

1. **第一关 · 荷包蛋（流液定型 · 入门关）**
   - **真实流动与凝固**：刚打入热锅时蛋清半透明水润发亮、粘锅不动；此时倾斜手机，蛋液会顺着下坡方向**真实流淌摊长**（`eggFluid.js` 融球场求解轮廓，蛋液不会爬上锅壁）、蛋黄果冻般微移，随后从外圈和锅底斑块率先泛白起小泡，熟度到 `0.45` 时 `settleFluid()` 把流淌出的形状永久“冻住”。
   - **脱锅试滑**：熟度达 `0.45` 时“叮”地脱锅，倾斜手机荷包蛋突然顺滑滑行，边缘起金黄脆边。
   - **惩罚**：翻早（`< 0.43`）直接扯碎破洞+爆黄失败；翻晚（`>= 0.72` 整屏变红报警 + 冒焦烟，`>= 1.0` 焦黑糊锅）；掉出扣 `30` 分。
2. **第二关 · 香煎鱼块（粘皮定型 + 按块火候 · 进阶关）**
   - **粘皮阶段**：12 块鱼段刚下锅鱼皮微粘，底面熟度 `sear < FISH_UNSTICK_COOK(0.34)` 时强行颠锅只会小幅抖动、提示“鱼皮还粘锅，先煎两秒定型再翻”，并在该块上留下**破皮面片**。
   - **按块独立火候**：每块鱼独立记录 `sear` / `char` / `detached`；已翻面（金黄面朝上）的块不再升温变黑。`sear >= 0.72` 开始发焦，`char >= 0.6` 记为一块“煎糊”，**煎糊达 `3` 块即失败**。
   - **通关**：至少 `9` 块金黄面朝上（每多翻金黄一块 `+15` 分，通关 `+60`），每掉出一块扣 `20` 分，掉超 2 块失败。
3. **第三关 · 黄金蛋炒饭（饭团震散 + 熟度通关 · 终极关）**
   - **真饭团**：开局 105 颗米粒/蛋花/葱花分成 4 坨粘在一起的饭团（`clump.bond`），前几次颠锅靠落地撞击 `bond -= impact / 16` 真正震散成满锅颗粒。
   - **按熟度通关**：每粒 `done` **贴锅时才涨**（`riceCookSeconds = 12`），颜色由生白渐变金黄；**熟度 ≥ 98% 出锅 `+60`**，熟度每涨 10% `+10` 分（不再数颠勺次数）。熟度与焦糊率都只按“还在锅里”的米粒计算。
   - **快节奏高压**：每粒记录连续贴锅时长 `restTime`，超过 `burnSeconds = 5.6` 秒开始焦糊；**焦糊率 > 25% 即失败**，洒出超过 18% 失败，甩太歪洒出每粒扣 `5` 分。停手约 2.7 秒开始泛红、3.1 秒报警冒烟、5.6 秒开始变黑、约 7.4 秒全锅同时判焦糊并失败（详见第 4 节 P0-1）。注意：**本关没有时限**，每次颠锅只有约 1.1~1.3 秒空中时间不涨熟度，所以”颠太勤”目前只是更慢、不会失败，真正要防的是停手太久和重颠洒出。

**顶部大数字火候配色**：第二/三关的大数字颜色随 `heatRatio` 由绿（130°）→ 黄 → 红（0°）实时变化；第一关保持白色立体数字不变。

### 新增三关（2026-12-05 第三轮新增、第四轮重排，块状食材共用一套机制、靠 `CHUNK_LEVELS` 差异化）

关卡顺序（**2026-12-06 第九轮**）：0 荷包蛋 / 1 香煎鱼块 / **2 香煎小黄鱼 / 3 葱香蛋饼 / 4 干煎豆腐 / 5 香菇煎苦瓜**（第六轮把炒饭挪到最后，第九轮按作者要求**先把炒饭下线**，换成新关卡「香菇煎苦瓜」；炒饭代码 `_spawnRiceLevel` / `_updateClumps` / `RICE_*` 全部保留在仓库里，只是不在 `LEVEL_META` 里）。

> ⚠️ **玩法分发一律按 `LEVEL_META[i].kind`（`egg` / `fish` / `croaker` / `pancake` / `tofu` / `rice`），不要再用 `levelIndex` 硬编码**——`CHUNK_LEVELS` 的键也已从关卡序号改成 kind。`src/main.js` 的红屏/冒烟/数字配色阈值同样按 `levels.kind === 'egg'` 分叉。

4. **第三关 · 香煎小黄鱼（长身易甩飞）**：**21 条**整鱼，**7 列 × 3 行平行紧排成一片**（第九轮按参考图重做摆盘，全部同向；`CHUNK_LAYOUTS.croaker()` dx 0.315 / dy 0.84），≥ 17 条金黄才通关；掉 3 条失败、煎糊 5 条失败；没翻过来的鱼会一直煎到焦（`charStart = 0.85`，约 8.5 秒）。
5. **第五关 · 葱香蛋饼（窄窗口 + 翻早破饼）**：**6 张**蛋饼围一圈，6 张全部翻好才通关；粘得久（`unstickCook = 0.5`，约 3.8 秒）而发焦早（约 6.2 秒）；**没定型就颠会破**，破 3 张失败。
6. **第五关 · 干煎豆腐（两面金黄 + 轻颠）**：**25 块**豆腐排成 **5×5 紧密方阵**（第九轮按参考图重做，块块相挨），必须**两面都煎到 `goldenAt = 0.45`** 才算做好，需 ≥ 20 块；**豆腐易碎**——颠锅力度 `> 1.15` 直接碎一块，碎 4 块失败；掉 3 块失败、煎糊 4 块失败；粘锅阈值更高（`unstickCook = 0.4`）。
7. **第六关 · 香菇煎苦瓜（第九轮新增）**：**12 块**——外圈 8 个（香菇/苦瓜交替）+ 内圈 4 个苦瓜，其中**前 4 个必须是香菇**（`CHUNK_BUILDERS.veggie` 按 `seed < 4` 选模型）。香菇 = 十字花刀菌盖 + 菌褶 + 菌柄；苦瓜 = 11 道棱的波纹环 + 中间酿蛋。`burnSeconds 8.6` / `maxDrops 2` / `unstickCook 0.4` / `bondAt 0.5` / `goldenClear 10` / `perGolden 20` / `clearBonus 100`。

这四关的物理、翻面吸附、焦烟位置、HUD 都复用第二关那套（`_updateChunkSear` / `_isChunkGolden` / `CHUNK_LAYOUTS` / `CHUNK_BUILDERS`），改参数只需要动 `src/levels.js` 里的 `CHUNK_LEVELS` 表。

#### 锅巴机制（2026-12-05 第四轮新增，块状关卡通用）

- **怎么成**：相邻两块都贴锅、朝向相同、**当前朝下那面**熟度 ≥ `bondAt`（鱼块 0.56 / 小黄鱼 0.62 / 蛋饼 0.55 / 豆腐 0.52）、各自 `restTime ≥ 0.5`、间距 ≤ 半径和 + 0.24 → `_bondPair` 并入同一个 `crust` 组（`_updateCrustBonds` 每帧扫描）。HUD 追加 `· 锅巴 N`，首次成片弹 toast。
- **成片之后**：整片共用一次翻面判定（同 vz、同自旋，成功率 `bondFlipOk` 0.95~0.96；已翻好的片只有 6% 概率翻回去），并**跳过单块的粘锅 / 撕皮 / 豆腐碎 / 蛋饼破**逻辑 → 粘成锅巴后重颠不再碎、更好翻；整片翻过去后**片里每块都算做好**（`_isChunkGolden` 认 `item.crust.flippedUp`）。5% 概率整片没翻过去时会提示「锅巴太沉，没翻过来——再颠一次！」。
- **代价**：片里只要有一块焦，整片都计入焦糊（`charredGroups`）；继续煎下去会整片糊。
- **外观（2026-12-06 第六轮加强）**：
  - 每块食材底下挂一片不规则脆边圆片（`_makeCrustDisc` + `_crustShape`，**已带 UV**，贴 `createCrustLaceTexture()` 生成的蕾丝纹理：灰度亮度 + 透明气孔，颜色仍由材质 `color` 决定所以焦化变色逻辑不变）；
  - **锅巴随熟度渐进生成**：朝下那面熟度到 `bondAt - CRUST_GROW_LEAD(0.14)` 就先长出一小圈脆边（42% 大小），煎到 `bondAt` 时长满；
  - **粘连桥**：`_bondPair` 会在两块之间拉出一片哑铃形脆边（`_makeCrustBridge` + `_bridgeShape`），`_updateCrustMeshes` 每帧按两块的位置/朝向更新它，任一块翻面或腾空就隐藏 → 粘连一眼看得出来；
  - 翻面后锅巴底与桥都隐藏（否则会盖住食材本身）。
- **窗口**：小黄鱼 约 6.2s 成片 / 9.4s 计入焦糊；蛋饼 约 4.2s / 6.8s；豆腐 约 4.2s / 6.8s；鱼块 约 4.7s / 7.5s。**等锅巴再轻颠是最稳的打法**，但要盯住红屏。

#### 第六轮改动（2026-12-06，作者口述需求）

1. **关卡重排**：炒饭挪到最后一关；分发全面 kind 化（见上）。
2. **测试作弊：左右滑切关**（`src/cheat.js`，**正式发布时删掉这个文件 + `main.js` 里的 `installCheatSwipe` 调用 + `index.html` 的 `#cheat-badge`**）：
   - 触屏/鼠标：在锅柄交互区之外（屏幕上半部分）横向快滑 → 左滑下一关、右滑上一关；键盘 `Shift + →/←`。
   - 判定：横向位移 ≥ 56px、横向 ≥ 纵向 1.6 倍、时长 ≤ 2s；锅柄区内的横拖**不会**切关（那是倾斜）。
   - `CHEAT_SWIPE` 常量改成 `false` 即可停用；`getState().debug` 里没有作弊相关字段，删干净不影响测试钩子。
3. **重量感**：`GRAVITY -17.6 → -55`，起跳 vz `× 1.75`、水平分量 `× 1.45`，落地油星/弹跳/蛋黄磕破/饭团震散阈值同步 `× 1.75`（`IMPACT_*`、`CLUMP_SHATTER_DIVISOR`）。滞空从 1.1~1.3s 缩到 0.45~0.75s，食材不再像气球。
4. **蛋液自发外流**（`src/eggFluid.js`）：蛋清下锅后不靠倾斜也会自己摊开，按粘性重力流两段式建模（快摊 `1-e^(-t/0.32)` 占 68% + 蠕变 `t^(1/8)` 占 32%，参考 Huppert 1982 / arXiv:2508.01053）：
   - **驱动量是「球群平均离质心距离」而不是轮廓平均半径**——后者在球散开、轮廓断裂时会突然变小，会把蛋清拽回去塌成一团（踩过的坑）。
   - 面积力增益 9.0、向心力 0.55/0.3 且**两者同乘 `spreadGain`**，凝固过程中平衡点不变、不会回缩。
   - 球半径随摊开进度同步变大（`SPREAD_R_GROW = 0.3`，体积守恒 → 越摊越薄，厚度由着色器按轮廓半径变薄）。
   - 实测：平均半径 0.95 → 1.34（+42%），最远液舌 1.02 → 1.54，约 1.2s 完成快摊、之后缓慢蠕变到凝固。
   - 着色器侧：下锅「啪」地溅开从 1.35s 的整体缩放改成 0.09s 的一次性溅开（之后交给流体）；生蛋液更乳浊（alpha 0.74→0.46）、加了整片水光；外缘加了一圈略厚的鼓边。
5. **食材质感**：`createFoodBumpTexture()`（多尺度起伏 + 细颗粒 + 气孔）通过 `applyFoodBump()` 统一挂到所有食材材质（没有 UV 的几何体、透明贴图面片跳过），煎面/鱼皮/豆腐不再是塑料感。

#### 第七轮改动（2026-12-06，作者口述需求）

1. **小黄鱼重做 + 加量**（作者：「根本不像」「数量太少」）：
   - `src/textures.js` 新增 `createCroakerSkinTexture()`（512×192：背灰黄→腹乳白渐变、交错鳞片弧纹、侧线、鳃盖弧线、头部加深、嘴、反光斑点；画布 x=体长 0 尾→1 头，y 顶=背）。
   - `src/levels.js` 的 `buildCroakerMesh` 整体重做：`croakerHalfWidth(t, W)`（t∈[-1 尾,+1 头] 半宽）+ `gridSurface(NX, NY, fn, flip)` 网格曲面（`flip` 翻转绕序用于朝下的底面）→ 圆润鱼身（顶面生鱼皮、底面煎面）+ 叉形尾鳍 + 背鳍小刺 + 胸鳍 + 眼白/瞳孔（上下两面都有）+ 破皮面片；`L=0.78+(seed%3)*0.045`、`W=0.28+(seed%2)*0.025`、`T=0.11+(seed%2)*0.012`。
   - 摆盘 `croaker()`：**8 条 → 16 条**（中间 1 + 内圈 5 @r=0.72 + 外圈 10 @r=1.46，首尾相接）；参数 `maxDrops 2→3`、`charFail 3→4`、`goldenClear 8→13`。
   - 实测（VM 无头 swiftshader）：开局 16 条全部在锅内不重叠；锅巴成形后一次 0.92 颠锅 16 条全部翻面、直接通关。
2. **底部提示极简化**（作者：「不要把什么数字都列出来」「不要折行，只要一行」）：
   - 四关块状关的 `clearText/failDrop/failChar/failBreak` 全部改成**无参短句**（如「金黄酥脆！小黄鱼出锅」「小黄鱼掉出锅了 · 颠轻点」「小黄鱼煎糊了 · 红屏前翻面」「蛋饼翻破了 · 定型再翻」「豆腐颠碎了 · 只能轻颠」）；蛋关「翻早啦！蛋白还没凝固」「蛋黄磕破了 · 颠轻点」「煎糊啦！一直没翻面」；炒饭关「蛋炒饭洒出锅了 · 颠轻点」「炒糊啦 · 别停手太久」。
   - `getHUDState()` 改为一句短话：蛋「等蛋白凝固 / 脱锅了，该翻面 / 翻好了，等它煎香」；块状「还没达标，接着翻」（有锅巴未翻 →「粘成一片了，整片翻」；豆腐 →「两面都要煎到金黄」；蛋饼 →「先定型再翻，翻早会破」）；炒饭「勤颠别停手 / 快出锅了 / 要糊了，赶紧颠」。
   - **状态条去掉「得分」徽标与分隔点**（`index.html` 删 `#score-badge`/`.status-sep`，`main.js` 加 `setScoreBadge()` 空保护，`style.css` 状态条 `flex-wrap: nowrap` + 12.5px + ellipsis）。得分仍通过飘字 `+N` 与通关/失败文案呈现。实测 390 宽下状态条高 30px 单行。
   - 注意：通关文案保留 `+100` 这类**奖励**数字（属奖励反馈，不是要求数字）。

#### 第八轮改动（2026-12-06，作者口述反馈）

作者反馈两条：①「定型之后，它好像没有产生粘连」；②「鸡蛋还是之前那个版本好，变成液体之后摊的面太大了，不好看」。

1. **粘连提前到「定型后立刻出现」**（原来定型后要再煎 3~4 秒才粘，玩家按提示在定型时翻面就永远看不到锅巴）：
   - `bondAt` 改成 ≈ `unstickCook + 0.1`：鱼块 0.56→**0.44**、小黄鱼 0.62→**0.46**、豆腐 0.58→**0.5**（蛋饼 0.55 本来就贴着定型 0.5，不动）。
   - `CRUST_GROW_LEAD` 0.14→**0.1**：脆边从「定型」那一刻就开始长，长满即粘成一片。
   - 定型提示统一改成「定型了！等脆边连成一片」，显示时长 2200→1300ms（让「煎出锅巴！粘成一片，可以整个翻」马上接上）。
   - 修掉一个副作用：单面金黄的关卡里**已经翻好面的食材不再参与粘连**（否则鱼块关 2 块预煎金黄的鱼块开局就互相粘住）。
   - 实测：鱼块 12 对 / 小黄鱼 28 对 / 蛋饼 6 对 / 豆腐 4~12 对都在定型后约 1 秒内成形，整片翻一次即通关。
2. **蛋液摊开收小**（`src/eggFluid.js`）：`SPREAD_TOTAL` 0.55→**0.24**、`SPREAD_R_GROW` 0.3→**0.12**、液舌偏置 `1.15+rand*0.55`→`1.08+rand*0.34`（轮廓更圆润）。实测摊开幅度 1.40→**1.20**（半径 +20%，仍是明显的液体外流，但个头回到接近上一版）。

#### 体感与交互修复（2026-12-05 第四轮）

- `src/sensors.js`：授权后 1.5 秒内没有任何方向/动作事件 → 回调 `onPermissionStatus('noevents')`，`main.js` 提示「用 Safari / Chrome 打开，当前可拖木柄或上滑」；`denied` 提示去系统设置打开「动作与方向访问」。桌面端（`pointer: coarse` 为假）不打扰。
- `src/style.css`：`.status-line` 改 `pointer-events: none`（只留 `.calibrate-btn` 为 auto）——底部信息条原本会挡住木柄下段，导致按压木柄下半截颠不了勺。

---

## 3.1 第九轮改动（2026-12-06，网页版已上线）

1. **锅巴「整片刚体翻面」**：粘成一片的锅巴不再逐块给速度，`triggerToss` 里整片生成一个刚体 `group.rb = { cx, cy, cz, vx, vy, vz, rot, spinX/Y/Z, halfH, airborne }`，成员记录 `m.gOff` / `m.gRot0`；`_updateCrustRigid(step)` 每帧推进质心与旋转，成员位置 = 质心 + R·gOff、朝向 = R·gRot0；粘连桥在空中跟着刚体一起翻（不再隐藏）。整片甩出 `PAN_OUTER_R + 0.12` 全体记掉落；落地后成员 `vel/angVel` 清零、`crustLanded` 转成火花 + 落地声。
   - **落地朝向坑（已修）**：欧拉角分解可能给出 `-π`，落地 settle 逻辑若直接 `lerp(rot.x, +π)` 会绕回 `0` 把食材翻回去。已改成按最短角度差收敛：`d = atan2(sin(target - x), cos(target - x)); x += d * 0.3`。
2. **胶囊体排挤**：`_separateFishChunks()` 从「圆球」改成「沿长轴的胶囊体」（`halfW` / `halfL`，长轴 = 局部 X 轴；圆块退化成圆）。小黄鱼才能平行紧排成一片而不被挤散；豆腐用 `halfW = halfL = s * 0.5` 才能贴成方阵。块状关卡的碗底拉力 `pullK` 从 1.15 降到 0.42，避免整片摆盘被拽散。
3. **油层 + 滋啦**（新增 `src/oil.js`）：贴着铁锅内壁剖面的油膜（`PanOil`，挂在 `wokGroup` 上）。
   - **只在食材边缘滋啦**（第十轮按作者反馈重做）：`update()` 把「贴着锅的食材」轮廓（胶囊体：中心 + 长轴方向 + 半宽/线段半长，蛋用 `fluid.meanRadius`）传进着色器 `uFoodA[26]` / `uFoodB[26]` / `uCount`；片元里 `foodField()` 算出「贴边滋滋带 / 周围亮油 / 紧贴边缘的泡沫」三个场，油泡密度 = 贴边带 × 火候，离食材远的锅底几乎没有油泡、也几乎看不出油；食材在空中时不参与（`uCount` 减少）。
   - 油泡是三层程序化油泡（极细泡沫 / 细泡 / 偶尔大泡），亮环左上亮右下暗、带高光点；`uTilt` 让油往低的一侧流；食材下锅/落锅/撞击时 `oil.kick()` 猛地滋啦一下；`main.js` 里还会按火候在食材边缘随机溅油星。
   - **坑（已修）**：`bubbleLayer` 里格子坐标是「格单位」、半径是「世界单位」，两者直接比较会让油泡小到看不见，必须先 `c *= cell` 换算；另外所有 `smoothstep(a, b, x)` 都改成正向（`a < b`），反向 edge 在部分 GPU 上是未定义行为。
4. **音效按食材区分**（`src/audio.js`）：新增 `DROP_VOICES` / `LAND_VOICES` 两张音色表（蛋软糯、鱼块沉、小黄鱼脆、蛋饼闷、豆腐湿、香菇木质、炒饭沙沙），`playCrackDrop(kind)` / `playLand(kind, intensity)` 按 `levels.kind` 取音色；新增 `setSizzle(level)` + 每帧 `tick(dt)`：滋啦底噪随「油温 + 贴着锅的食材比例」变化，并随机炸油泡爆点（`_playCrackle`）。
5. 其它：`index.html` 第 6 个圆点标题改成「香菇煎苦瓜」；`getState()` 增加 `rotY` / `rotZ` / `pos` 便于回归。

## 4. 下一阶段深度升级计划（供后续 AI 迭代）

### 阶段 A：让“液体流动与烹饪质感”再上一个台阶（**已完成，2026-12-05**）
1. **荷包蛋真流体融合升级** ✅ 已实装：`src/eggFluid.js`（CPU 融球场 + 52 角度径向步进轮廓 + 锅壁硬夹取 + `settle()` 冻形），`eggEntity.js` 改用 `uniform float uRadius[52]` 驱动轮廓，液舌越长越薄越透。**未做**：两颗蛋靠太近时蛋白融合成“连体双黄蛋”（本轮按作者决定保持单蛋）。
2. **热油滋啦与烟雾粒子系统** ✅ 已实装：`src/particles.js`（油星 additive 池 64 + 焦烟池 28），下锅/落锅喷油星，`onHeatChange` 按阈值（第一关 `0.72`、第二/三关 `0.56`）持续冒焦烟，过关/失败清零。
3. **鱼块单块独立熟度与破皮风险** ✅ 已实装：每块独立 `sear` / `char` / `detached` / `torn`，破皮面片 + 粘锅提示，煎糊 ≥ 3 块失败。
4. **蛋炒饭真结团与打散物理** ✅ 已实装：4 坨饭团 + 落地撞击震散，改为“熟度 ≥ 98% 通关 / 焦糊率 > 25% 失败”。
5. **顶部大数字火候配色** ✅ 已实装：第二/三关绿 → 黄 → 红。

### 阶段 A 细节优化建议（2026-12-05 三关实测后整理，**均未实装**）

> 本节已按源码逐条核对（2026-12-05，行号对应 commit `0d954b8`）。每条格式为「位置 → 现状 → 建议 → 验收」，可直接照着改。

> **本轮进度（2026-12-05 第二轮）**
> - ✅ 已实装：**3、4、5、6、7、8、10、12**（第二关 HUD 分母、翻面成功率跟力度挂钩、失败提示带数值与建议、蛋液非线性流动度、油星放大加拖尾、焦烟从焦糊食材升起、粒子与音效联动、回归脚本与离线单文件脚本入库）。
> - ⏸ 按作者决定暂缓：**1、2、9（全部属于第三关）**。
> - 🔜 待办：**11（真机帧率兜底）** 需真机实测后再定降级档位。
> - 顺带修掉两处隐患：炒饭焦糊阈值拆出 `RICE_CHAR_COUNT_AT`（不再借用鱼块常量）；HUD 字号与「校准」按钮加了 `flex-shrink: 0`，避免长文案把按钮挤成两行。
> - ✅ 第三轮新增**第四/五/六关**（干煎豆腐 / 香煎小黄鱼 / 葱香蛋饼），顶部圆点变 6 个，通关卡片改「六关全通」；`scripts/verify.mjs` 已覆盖六关全流程。

**P0 · 玩法可读性与公平性**

1. **第三关焦糊全锅同步、没有反应窗口**
   - **位置**：`src/levels.js:661-676` `_updateRiceCook`（`restTime > burnSeconds(5.6)` 后 `char += step / 3.0`）；焦糊计数 `levels.js:1075`；失败线 `levels.js:1173`（`RICE_CHAR_FAIL_RATIO = 0.25`）。
   - **现状**：所有米粒共用同一 `burnSeconds` 和同一 `char` 速率，`restTime` 在任意一次颠锅时整体清零，所以焦糊是"全锅同一帧"事件。停手时间线：**约 2.7s 开始泛红**（`main.js:265-268` 红屏从 `heatRatio 0.48` 起渐变）→ **3.1s 脉冲报警 +「快糊了」提示 + 冒焦烟**（`0.56`）→ **约 5.2s 接近全红**（`0.92`）→ **5.6s 开始变黑** → **约 7.4s 全锅同时越过 0.6**，焦糊率 0%→100% 在同一帧并直接失败。
   - **建议**：每粒生成时写入 `burnAt = burnSeconds * (0.85~1.15)`、`charRate = (1/3.0) * (0.8~1.25)`，让焦糊从零星几粒蔓延成"逐粒变黑"；**同时把红屏改为跟随"已焦糊比例"而非 `maxRest`**，否则加抖动后红屏会长期亮着失去预警意义。
   - **验收**：停手后 5.6~7.5s 内焦糊率应逐粒爬升（每 0.3s 增长 < 8%），失败前至少有 1.5s 肉眼可见的预警。

2. **第三关缺熟度可视化（并纠正一处口径）**
   - **位置**：`index.html:34-40`（只有一行 `#sub-status`）、`src/main.js:159 / 245`（写 `hud.subStatus`）、`src/levels.js:1229-1236`（拼百分比）。
   - **现状**：熟度只在贴锅时涨（`step / riceCookSeconds(12)`，`levels.js:663`），空中完全不涨；HUD 只给百分比数字。
   - **建议**：大数字下方加细熟度条并标出 98% 出锅线（`RICE_DONE_CLEAR`）；颠锅瞬间让熟度条"停顿闪一下"，把"空中不涨熟度"变成可见事实。
   - **口径纠正（2026-12-06 已改）**：第六轮把重量感调实后，每次颠锅空中时间约 **0.45~0.75s**（`GRAVITY=-55`、`TOSS_VZ_SCALE=1.75`、`TOSS_H_SCALE=1.45`，抛高基本不变、滞空缩短、水平速度补偿保持甩飞风险），而**炒饭关没有任何时限**——所以"颠太勤米粒不着锅、炒不熟"目前只是**更慢**，不会失败；真正的失败条件只有"停手 > 5.6s"和"洒出 > 18%"。若要保留"节奏张力"，需另加出锅时限，或让重颠（`p > 1.2`）更容易洒。

3. **第二关 HUD 分母容易误读**
   - **位置**：`levels.js:1224` 硬编码 `做好 ${this.fishGolden}/9`；锅里实际 12 块（`levels.js:331-342`）。
   - **现状补充**：开局已有 2 块金黄面朝上（`idx < 2`、`sear = 0.5`、`prevGoldenFishCount = 2`，`levels.js:365-374`），所以 HUD 是从 `2/9` 起步的。
   - **建议**：改成 `做好 11/12 · 需 ≥9`，并把 `9` 提成常量 `FISH_GOLDEN_CLEAR`，与 `levels.js:1162` 的通关判定共用。

4. **第二关翻面纯随机、与力度无关**
   - **位置**：`levels.js:579-586` `spinMul`：生面朝下 65% 翻面 / 35% 只抖不翻；已翻面 80% 保持 / 20% 翻回去（`1.95`）。概率与 `p` 完全无关。
   - **现状补充**：落地后 `rot.x` 会向 `0` 或 `π` 吸附（`levels.js:979-984`），`spinMul` 决定最终落在哪一面；改手感时**别破坏这段吸附**，否则鱼块会侧躺不判翻面。
   - **建议**：轻颠（`p < 0.7`）翻面率 ~85%、重颠（`p > 1.1`）翻面率 ~55% 且"翻回去"概率上升；给即将翻回去的块一次抖动预警。

5. **失败提示补数值与可执行建议**
   - **位置**：`_fail()` 调用点 `levels.js:957 / 1041 / 1147 / 1151 / 1170 / 1174`（文案硬编码在 levels.js），渲染在 `src/main.js:323 onLevelFail`。
   - **建议**：`_fail(message, stats)` 带上结构化数据（如 `{ charredFish: 3, charRatio: 0.31, maxRest: 6.2 }`），由 main.js 拼成「煎糊 3 块 · 焦糊率 31% · 下次 5 秒内颠一次」。

**P1 · 质感与反馈**

6. **第一关液舌可以更放肆**：位置 `levels.js:856-857`（`uFluidity = 1 - cook / EGG_UNSTICK_COOK`，线性）与 `src/eggFluid.js:18 / 116`（`YOLK_GUARD = 0.52` + 锅壁夹取）。建议把流动度改成"前期稀、后期稠"的非线性（如 `(1 - cook/EGG_UNSTICK_COOK)^1.6`），并给蛋清加拉丝高光与油泡。验收：倾斜 `0.9` 持续 2 秒，液舌长度 ≥ 当前 1.5 倍且不爬锅壁。
7. **油星存在感偏弱**：位置 `src/main.js:293-294`（`Math.round(3 + intensity * 4)`，寿命 0.22~0.48s）；**另注意 `levels.js:943` 有"每帧最多 3 次爆点"的硬上限**。建议数量提到 `4 + intensity * 10`、加拖尾、并把 `sparkBursts` 上限放到 5；焦烟改为从"`char > 0` 的米粒/鱼块位置"升起——现在是由 `main.js:264-281 onHeatChange` 按全局阈值（第一关 `0.72`、第二/三关 `0.56`）在锅底随机点冒（`particles.setSmokeLevel`）。
8. **粒子与音效联动**：`src/audio.js` 本轮未改动。建议油星强度映射滋啦音量、焦烟映射低频嘶声（避免静音时"糊了也听不出"）。
9. **第三关补回"每次颠锅"的即时反馈**：熟度里程碑加分在 `levels.js:1177-1184`。建议每次有效颠锅给轻反馈（锅气白雾 + 轻音效），里程碑加分保留。

**P2 · 工程与回归**

10. **把 Playwright 回归脚本固化进仓库**：脚本**现在还在** `/tmp/wok_verify.mjs`（三关全流程 + 0 console error），可直接搬到 `scripts/verify.mjs`。搬迁时注意它硬编码依赖 `/opt/homebrew/lib/node_modules/mcp-dingtalk-doc/node_modules/playwright-core` 和本机 Chrome 路径，需改成 `playwright-core` devDependency + `WOK_CHROME` 环境变量；截图目录 `/tmp/wok-shots` 改成 `scripts/out/`（加进 `.gitignore`）；并把"必须用 `--use-angle=metal`（swiftshader 只有约 6fps，会让游戏变慢动作、计时类断言全部失真）"写进脚本注释。
11. **真机帧率兜底**：`eggFluid`（52 角度 × 20 步）与粒子池（`particles.js:13-14` `SPARK_MAX = 64` / `SMOKE_MAX = 28`）都在 CPU 侧，手机上需实测；如掉帧，先降 `SPARK_MAX` 与径向步进数，再考虑把轮廓求解改成隔帧。
12. **单文件离线版（现状与文档不符，需修正）**：产物**不在仓库里**——生成脚本 `/tmp/make_standalone.mjs` 把 `docs/` 的 CSS/JS 内联后输出到 `~/Desktop/temp_20261205_01/cyber-wok-standalone.html`（约 586 KB，`file://` 可跑）。建议把脚本搬进 `scripts/make-standalone.mjs`、输出到 `release/`（加进 `.gitignore`），并在离线版顶部提示“陀螺仪需 HTTPS，此版只能拖拽 / 键盘”。**方向键不用再加**——`sensors.js:117-146` 已有方向键 / WASD 倾斜 + 空格 / W / ↑ 颠锅兜底。

**改动时别踩的隐含耦合（重要）**

- 第三关的"焦糊判定"复用了鱼类常量 `FISH_CHAR_COUNT_AT = 0.6`（`levels.js:1075`），改鱼的阈值会**静默**改变炒饭失败线 → 动之前先拆出 `RICE_CHAR_COUNT_AT`。
- 鱼/蛋的翻面判定统一走 `_isFlippedUp`（法线 `z < -0.35`，`levels.js:625-629`）；第二关通关要求 `airborneCount === 0`（`levels.js:1162`），第一关要求 `levelTosses > 0`。
- 顶部大数字配色与红屏/焦烟完全由 `heatRatio` 驱动，而三关口径不同：第一关 = 蛋熟度（红屏 `0.72`，`levels.js:1034`）；第二关 = 生面朝下鱼块的最大 `sear`（`levels.js:1045-1059`）；第三关 = 上面那个 `max(...)`。改任一关阈值时，要同步检查 `main.js:264-281` 的冒烟/红屏阈值。
- `dist/` 已被 `.gitignore` 忽略，线上产物是 `docs/`（`vite.config.js` 输出），改动后记得 `npm run build` 再提交 `docs/`。

**新玩法方向（保留）**

- 第二关可加"双面都要金黄"的更高难度模式（现在做好 = 金黄面朝上，单面即可）。
- 第三关可加"蛋液裹饭"阶段（先炒蛋再下饭）与葱花爆香的时间窗。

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
# window.__WOK_APP__.getState()   # 含 levelIndex/state/score/heatRatio/airborne/active/hud

# 3. 本地预览构建产物（docs/）
npm run preview   # http://127.0.0.1:4173/

# 4. Playwright 手机竖屏回归（脚本已入库：`scripts/verify.mjs`）
node scripts/verify.mjs
# - 视口 390x844、deviceScaleFactor 2、isMobile + hasTouch
# - 必须用真实 GPU：launch args ['--use-gl=angle','--use-angle=metal','--ignore-gpu-blocklist','--enable-gpu']
#   （swiftshader 只有 ~6fps，会让游戏变成慢动作，计时类断言全部失真）
# - 节奏：第二关要等 getState().airborne === 0 再颠下一锅；第三关每 ~4.5 秒颠一次
#   （低于 5.6 秒焦糊线），颠太勤米粒不着锅、熟度不涨
# - 回归标准：六关全流程 + 0 console error（否则脚本 exit 1）

# 5. 生成离线单文件版（输出 release/cyber-wok-standalone.html，已 gitignore）
node scripts/make-standalone.mjs

# 6. 发布到 GitHub Pages（推送 main 分支约 30 秒生效）
git add index.html src/ docs/ HANDOFF.md
git commit -m "feat: ..."
git push origin main
```

**已安装的小红书开发/发布技能位置**（后续 AI 可直接读取）：
- [minitool-zip-builder/SKILL.md](file:///Users/a1/.gemini/config/skills/minitool-zip-builder/SKILL.md)
- [redapp-cli/SKILL.md](file:///Users/a1/.gemini/config/skills/redapp-cli/SKILL.md)

---

## 3.2 第十一轮：油层常驻 + 生蛋色泽修复（src/oil.js）

用户反馈两点：①食材被颠到空中时锅里的油整个消失；②有油时半透明生蛋清颜色被染怪。

- **`foodField()` 返回值 `vec3` → `vec4`**：第 4 分量 `under = 1 - smoothstep(-0.04, 0.02, dist)`，即「食材 footprint 正下方」。`main()` 末尾 `alpha *= 1.0 - under` —— 食材正下方不画油，半透明蛋清不再被油染色，恢复原有色泽。
- **常驻锅底油**：新增 `float pool = 1.0 - smoothstep(0.5, 0.96, r)`（锅心一片）。`alpha = (0.2 * pool + 0.19 * halo + 0.13 * near) * rim`；高光 `spec` 改成 `*(0.35 + 0.65 * max(halo, pool * 0.85))`；油泡密度补 `+ 0.11 * pool * (1.0 - near)`。**食材全在空中（uCount = 0）时也看得见一层薄油 + 零星油泡，只是不再贴着食材滋啦。**
- **`this.mesh.renderOrder` 从 `1` 改成 `-1`**：油层先于其它半透明物体（蛋清）绘制，避免油盖在半透明食材上。坑：蛋清是 transparent 且不写深度，油层 renderOrder 更大时会直接画在蛋清上面染色。
- **蛋的 footprint 放大 1.12 倍**（`meanRadius * 1.12`）：蛋清形状不规则，用平均半径会漏出一圈油从半透明蛋清里透出来。
- 验证：`wok-test/oil5.mjs`（豆腐/蛋抓空中帧，uCount=0 时油仍在）、`oil6.mjs`（生蛋半透明色泽）。

---

## 3.3 第十二轮：音效听不见 / 蛋的油是圆的 / 锅巴空中没油

用户反馈三点：①完全听不到音效；②荷包蛋周围的油是一个圆，而蛋本身不规则，显得很假；③锅巴颠到空中时油看不到。

**① 音效（src/audio.js + src/main.js）**
- 根因：各个音效的增益都写得很轻（0.05~0.2），噪声缓冲还被粉红滤波压过一遍（`×0.55`），叠起来实际输出只有 -35dB 左右，笔记本扬声器基本听不见。
- 新增**主音量 + 限幅**：`unlock()` 里建 `this.master = ctx.createGain()`（`MASTER_GAIN = 3.4`）→ `DynamicsCompressor`（threshold -10 / ratio 12）→ `destination`；**所有**音源 `connect(this.ctx.destination)` 改成 `connect(this.master)`（共 17 处）。
  ⚠️ 坑：批量替换时把 `limiter.connect(this.ctx.destination)` 也替换成了 `limiter.connect(this.master)`，形成 master→limiter→master 环路，必须单独改回 `destination`。
- 滋啦底噪 `0.018 + level*0.075` → `0.16 + level*0.42`；油泡爆点 vol `(0.035+rand*0.075)*(0.4+power*0.8)` → `(0.11+rand*0.17)*(0.55+power*0.9)`；焦烟嘶声 `×0.07` → `×0.3`。
- 解锁更稳：`click/touchend` 的 `once: true` 改成 `pointerdown/pointerup/touchend/click/keydown` 每次都尝试（iOS 切后台回来会再次 suspended），并加 `visibilitychange` 补一次；`unlock()` 里 `state !== 'running'` 就 resume（原来只判断 suspended）。
- 实测（无头 Chromium，`sound.master` 接 AnalyserNode 读时域峰值）：生蛋下锅 peak 0.61 / rms 0.056；猛火 peak 0.85 / rms 0.21；豆腐下锅 peak 0.27 / rms 0.074；颠锅瞬间 peak 0.48。`window.__WOK_APP__.sound` 已暴露，便于后续量音量。

**② 荷包蛋的油跟着真实轮廓（src/oil.js）**
- 之前用 `meanRadius * 1.12` 的圆当蛋的 footprint，所以油泡排成一个圆。
- 现在着色器新增 `eggDist(p)`：把锅面坐标用 `uEggInv`（锅面→蛋局部的逆 2×2，已除以 scale）换回蛋局部坐标，按角度在 `uEggR[52]`（`fluid.radii`，蛋清每个角度的真实边缘半径）里线性插值，再乘 `uEggSpread`，`length(lp) - r` 即到蛋清边缘的距离。`foodField()` 里蛋单独走这条分支，**不再进 uFoodA/uFoodB 胶囊体数组**。
- `update()` 里对蛋：`uEggC = it.pos.xy`；逆矩阵取 `makeRotationFromQuaternion(rot).elements` 的 `m00=e[0], m01=e[4], m10=e[1], m11=e[5]`（列主序），`det = m00*m11 - m01*m10`，`uEggInv = (m11/det, -m01/det, -m10/det, m00/det)/scale`；`det` 绝对值 < 0.3 时钳到 ±0.3（蛋侧立时别把轮廓压成一条线）。翻面（绕 X 转 π）时 M = diag(1,-1)，轮廓自动镜像。

**③ 锅巴在空中时油也在（src/oil.js）**
- 新增 `uniform float uFoodW[MAX_FOOD]` 权重：贴着锅 = 1，**在空中 = `GHOST_W = 0.62`**；`foodField()` 里 edge/halo/foam 都乘 `w`，`under`（食材正下方不画油）改成 `step(0.99, w) * …` —— 空中的食材不该让锅底那圈油消失。
- 蛋同理走 `uEggW`。所以整片锅巴颠起来时，锅底原地还留着一圈油泡 + 锅心那层常驻油（第十一轮的 `pool`）。
- 验证：`wok-test/verify12.mjs`（音效音量 + 蛋轮廓 + 空中油）、`audio12.mjs`（三档音量）、`smoke12.mjs`（六关冒烟，0 error）。

**④ 顺手修掉一个「首屏蛋清铺满整口锅」的隐藏 bug（验收时截图才发现）**
- 现象：直接打开页面（不调 `loadLevel`）的头 2 秒，蛋清会铺满整口锅成一个白圆盘，油泡浮在上面。
- 根因：`src/main.js` 主循环 `const dt = Math.min((now - prevTime)/1000, 0.05)` **没有下界**。初始化（生成贴图等）阻塞了 2 秒多，首帧 rAF 时间戳早于初始化末尾取的 `prevTime`，于是第一帧 dt ≈ -2.3s；`levels.js` 里 `item.age += step` 被加成一个负数，`uSpread = 0.84 + 0.16 * (1 - exp(-age/0.09))` 直接变成 -9e8，蛋清顶点着色器 `rr = fluidR * uSpread` 炸开。
- 修法：`dt = Math.max(0, Math.min(..., 0.05))`；`item.age = Math.max(0, item.age + step)`；`oil.js` 里 `uEggSpread` 再钳到 [0.5, 1.2] 兜底。
- ⚠️ 之前所有截图脚本都是先 `loadLevel(0)` 重建一遍蛋，所以一直没暴露；验收脚本 `accept12.mjs` 直接用首屏才抓到。

---

## 3.4 第十三轮：翻面成功「PERFECT」音效 + 弹出效果

用户要求：每次翻完（翻面成功）要有一个 perfect 音效 + 一个弹出来的效果，让每一关都有强反馈。

**触发点（src/levels.js）**
- 新增 `_firePerfect(count, wx, wy)`：700ms 内只触发一次（整片锅巴一次只弹一次），5 秒内连续成功累计 `perfectCombo`，通过新回调 `onPerfectFlip(count, wx, wy, combo)` 通知外部。
- 块状关卡：`goldenCount > prevGoldenFishCount && airborneCount === 0`（翻面落锅后煎面开始上色）时触发。
- 荷包蛋：`!egg.airborne && _isFlippedUp(egg) && levelTosses > 0` 且 `eggFlippedHold === 0`（翻面成功那一刻）触发。
- 过关：`_clear()` 已有 `onLevelClear`，在 main.js 里延后 460ms 再弹大号「完美出锅」，避免和翻面的 PERFECT 叠在一起。

**音效（src/audio.js）**
- `playPerfect(combo)`：两声上扬的三角波叮（`784Hz × 1.0595^(combo-1)` 起步，第二个音 ×1.5）+ 高八度正弦泛音闪一下；连击越高音越高（最多升 7 个半音）。同时 `sizzleBoost = 0.5`、震动 `[12, 22, 18]`。

**弹出效果（src/main.js + src/style.css）**
- `spawnPerfectPop(worldX, worldY, combo, big)`：把锅内坐标投影到屏幕，在 `#float-layer` 里插一个扩散金环 `.perfect-ring` + 大字 `.perfect-pop`；文字是 `PERFECT` / `PERFECT ×N`（连击）/ `完美出锅`（过关 big）。
- 样式要点：`-webkit-text-stroke: 7px` + **`paint-order: stroke fill`**（描边画在填充后面，字不被描边吃掉），填充 `#fffbe0`，配 `0 3px 0 #a35400` 立体阴影；动画 `perfectPop`（0.3 → 1.2 → 1 弹出，再上飘淡出）。
- `onPerfectFlip` 里同时 `oil.kick(0.7)` + 食材位置 `particles.burstSparks`（>20 块时按 1/3 抽样）。

**验证**：`wok-test/perfect14.mjs`（鱼块关翻面 → PERFECT 弹出 + 音效调用 + 峰值）、`perfect15.mjs`（MutationObserver 确认 float-layer 依次新增 `perfect-ring`/`perfect-pop`/`perfect-ring big`/`perfect-pop big`）、`popstyle.mjs`（单独注入元素截样式图）、`smoke12.mjs`（六关 0 error）。

---

## 3.5 第十四轮：油边跟蛋边逐帧对齐（修「蛋一动油边慢半拍」）

用户验收小红书预览时反馈：第一关荷包蛋移动时，油的边缘和蛋的边缘不一致、有延迟。

**根因（src/oil.js）**
1. 片元着色器里 `vec2 p = vP - uTilt * 0.42`（油往低侧流）把**整张场**都偏移了，食材边缘场 `foodField(p)`、泡沫 shimmer、贴边油泡 `bubbleLayer(p…)` 跟着一起偏，倾斜时油边和食材边最大错位约 0.42 个单位。
2. 蛋清顶点着色器（`src/eggEntity.js`）对轮廓做过三处位移，油的 `eggDist()` 一样都没算：
   - 倾斜剪切 `pos.x += uTilt.x * 0.14 * shearWeight`（外缘 aRadial = 1 时 shearWeight = uFluidity）
   - 液态涟漪 `pos.xy += pos.xy * ripple * uFluidity * aRadial`
   - 下锅流瓣 `rr = fluidR * (uSpread + lobeNoise * (1.0 - uSpread) * 2.0)`

**修法**
- 新增 `pf = vP`（未偏移的锅面坐标），`foodField` / shimmer / `bubbleLayer` 全部改用 `pf`；偏移后的 `p` 只留给油池 / 高光 / 涟漪；`rim` 改用 `length(vP)`。
- `eggDist()` 新增 `uEggTilt / uEggFluidity / uEggSeed / uEggTime` 四个 uniform，用与顶点着色器**同一套公式**同算剪切、流瓣、涟漪（查询点按相反方向挪回去）。
- `update()` 每帧从 `it.uniforms` 同步这四个值，油边和蛋边逐帧对齐。

**验证**：`wok-test/oilweb.mjs`（生蛋 / 倾斜两个方向 / 凝固后倾斜截图，uniform 同步核对，六关 0 error，豆腐空中 `uFoodW` 仍保留）。小红书工程同一份 `src/oil.js` 已同步修复并出 1.2.1。
