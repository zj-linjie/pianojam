# PianoJam · Orbit Run

本地运行的桌面键盘节奏游戏。太空航道、5 / 9 轨、MP3 自动谱面和三首内置曲目。

## 运行

```bash
npm install
npm run dev -- --host 127.0.0.1 --port 4173 --strictPort
```

打开 http://127.0.0.1:4173/ 。Node.js 22 环境已验证。

## 玩法

- 初级：`D F / Space / J K`；进阶：`A S D F / Space / J K L ;`。
- 短条到线轻点；长条按住至尾部。漏拍断连击但歌曲继续。
- `Esc` 暂停；离开窗口自动暂停。暂停后可继续、重试或回曲库。
- 设置支持音乐音量、打击音量、音符可见时间、判定偏移和 12 拍空格校准。
- 初始判定窗口：Perfect ±55 ms，Great ±110 ms，Good ±160 ms；对应权重 1 / 0.75 / 0.4 / 0。总分上限一百万，准确率按已结算音符计算。
- 设置和个人最佳保存在浏览器本地；导入音频仅保留当前会话内最近一首，刷新后重新选择。

## 歌曲

内置 Voxel Revolution、Local Forecast、Cipher，均为 Kevin MacLeod 作品，官方音源按 CC BY 4.0 分发，原音频未修改。见 [署名和校验值](public/music/CREDITS.md)。界面“音乐鸣谢”同样提供署名与许可链接。

导入入口支持非空 MP3，50 MB、6 分钟以内。浏览器本地解码后降采样，后台 Worker 提取声音起点并按难度编排。弱节拍或复杂变速歌曲的自动谱面可能不够贴合；无可靠 BPM 时显示“自由节奏”。音频不会上传。

《心之火DJ》仅作为本地测试素材，不在发行包内；开发服务器也拒绝直接访问测试目录。可通过正常文件选择器从本机导入。

## 开发与验证

```bash
npm test              # 判定、时钟、谱面约束及边界回归
npm run test:import   # 本地 MP3 五轨回归，需 FFmpeg 和测试音频
npm run build         # 生产构建，输出 dist/client
npm run test:sites    # 模板的静态资源与打包检查，需先构建
```

`test:import` 使用本地《心之火DJ》测试素材，可用 `PIANOJAM_TEST_MP3` 指定替代路径。它验证 FFmpeg 解码后的分析、五轨编排、长按和结算，不代替浏览器文件选择器与 Web Audio 实测。

固定谱面位于 `public/charts/`，运行时直接读取。需要重新生成时执行 `node scripts/generate-charts.mjs`（需已安装 FFmpeg）；这会覆盖三首固定谱面，生成后应重新验证和试玩。

- UI 真源：[design.MD](design.MD) 与其中参考图。
- 开发约束：[agent.md](agent.md)。
- 判定：`src/game/rules.js`；音频时钟：`src/game/audio.js`。
- 分析与编排：`src/game/analyze.js`；后台入口：`analysis.worker.js`。
- 流程与曲库：`src/App.jsx`；航道绘制：`src/GameCanvas.jsx`。
- 验证记录：[docs/validation.md](docs/validation.md)。

内置谱面是基于真实声音起点生成、保存并通过约束检查的首版，不是原作者提供的官方谱面。音乐贴合度、真实耳机延迟及实体键盘多键冲突仍需在目标设备上试玩调校。当前不支持移动触屏。
