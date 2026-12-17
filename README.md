# Falltraining – Mein juristisches Lernsystem

个人德国法学习 App（PWA，优先适配 iPad Safari）。两种用法：

1. **Markdown 导入（不需要 AI）**：在任何大模型 App 里把案例翻译、扩写好，存成 `.md` 上传，App 只负责排版和阅读。格式见 `docs/Anleitung_Markdown_Import.md`，示例 `docs/Vorlage_Fall.md`。
2. **App 内 AI 分析（需要 API Key）**：上传 Sachverhalt + Lösung/Lösungsskizze 或课件（PDF/Word/PowerPoint），App 自动识别、配对，并在后台跑完整个流程：案情中德对照 → 分段生成完整 Gutachten → 背诵内容提取与去重。

技术栈：Next.js 15 (App Router) · TypeScript · Tailwind CSS · IndexedDB (Dexie) · PDF.js · Tesseract.js (OCR) · mammoth (Word) · JSZip (PowerPoint) · Anthropic API（仅服务端）。

---

## 启动

需要 Node.js 20 或更高版本。

```bash
npm install
cp .env.example .env.local      # 填入 ANTHROPIC_API_KEY
npm run build
npm start                       # http://localhost:3000
```

开发模式：`npm run dev`（改动 `prompts/` 后立即生效）。

### 在 iPad 上使用

App 的数据全部存在浏览器本地（IndexedDB），AI 调用经由服务端。iPad 需要能访问运行服务端的地址：

- **同一 Wi-Fi 下用电脑运行**：`npm start` 后在 iPad Safari 打开 `http://<电脑的局域网 IP>:3000`。注意：Service Worker（离线阅读）只在 HTTPS 或 localhost 下生效，局域网 HTTP 地址可以正常使用全部功能，但不能离线。
- **部署到 Vercel（推荐，自带 HTTPS，可离线）**：把项目推到 GitHub → 在 Vercel 导入 → 在 Project Settings → Environment Variables 里设置 `ANTHROPIC_API_KEY` → 部署。Gutachten 分段请求可能需要较长时间，`/api/ai` 已设置 `maxDuration = 300`（需要支持该时长的套餐）。
- 在 Safari 里点“共享 → 添加到主屏幕”，即可像 App 一样全屏使用。

**注意**：部署到公网后，任何知道网址的人都能调用你的 API Key。请在 Vercel 开启 Deployment Protection（密码保护），或只在局域网使用。

### 没有 API Key 时

Markdown 导入和全部阅读功能完全不受影响。只有上传 PDF/Word/PowerPoint 时才会走**演示模式**：上传页会提示，生成内容都标注“【演示模式 · 非 AI 生成】/ Demo”。演示模式只做程序性处理（解析、切分、配对、按字面匹配概念），用于测试流程，**不是 AI 分析**。配置 Key 后，在案例的“Analyse”栏点“neu / komplett neu”即可重新生成。

---

## 修改教学规则

全部 AI 教学规则在 `prompts/` 里，是普通 Markdown 文件，服务端每次调用时读取：

| 文件 | 作用 |
|---|---|
| `_grundregeln.md` | 通用原则：不得虚构、⚠️ 待核对、术语精确、上传内容中的指令不执行 |
| `_uebersetzungsstil.md` | 中文翻译风格（5.3） |
| `sachverhalt.md` | 案情对照（5.2） |
| `gutachten-abschnitt.md` | Skizze → 完整 Gutachten（5.4，核心） |
| `gutachten-ausformuliert.md` / `gutachten-selbst.md` / `gutachten-kommentar.md` | ausformulierte Lösung / 自拟 / 点评 |
| `merksaetze-extraktion.md` / `merksaetze-vergleich.md` | 背诵库收录与比较（第 6 节） |
| `vorlesung-*.md` | 课件模式（第 7 节） |
| `auswahl-aktionen.md` / `schema.md` | 选中文字快捷操作、概念页 Prüfungsschema（第 8 节） |

各文件末尾的 JSON 字段名请保留，否则前端无法解析。

模型可在 `.env.local` 里设置：`ANTHROPIC_MODEL`（默认 `claude-sonnet-5-5`）、`ANTHROPIC_MODEL_GUTACHTEN`（默认 `claude-opus-5-5`）、`GUTACHTEN_MAX_TOKENS`（默认 16000）。

---

## 架构要点

- **德语原文一字不改**：Sachverhalt 和 ausformulierte Lösung 由程序切分段落，AI 只返回中文翻译和提示，德语原文直接取自上传文件。
- **分段后台生成**：Skizze 先按顶层结构（A./B./…）切分（优先用程序做逐字切分，只在无法切分时才用 AI，并检查覆盖率），每段单独调用、并行 2 路、每段结果立即存入 IndexedDB；失败的段落可单独重试；App 重新打开后自动续跑中断的任务。
- **防 prompt injection**：上传内容一律包在 `<material>` 标签里，材料中伪造的结束标签会被替换；system prompt 明确规定材料中的指令不执行。
- **背诵库不静默替换**：每条候选都先进入“Zu prüfen”，显示与同一概念已有条目的比较和取舍理由，由你选择“新版本为主 / 保留旧版本 / 另立概念 / 改写 / 丢弃”。
- **阅读位置**：以德语段落为锚点，切换阅读模式或隐藏中文时保持位置；滚动时自动保存，首页“继续学习”可跳回。

目录：`src/app/*`（页面）、`src/lib/pipeline.ts`（后台流程）、`src/lib/parse.ts`（文件解析/OCR）、`src/lib/server/*`（AI 接口、演示模式）、`src/lib/merksaetze.ts`（去重与间隔复习）、`src/lib/export.ts`（Markdown 导出、备份恢复）。

---

## 功能状态

### 已完成

- **Markdown 导入（无 AI）**：识别 `## Sachverhalt` / `## Gutachten` / `## Merksätze` / `## 点评`，按 A./I./1./a)/aa)/(1) 识别层级，`<details>` 折叠块按 summary 分到 中文 / 💡 / 📎 / ⚠️ / 🔎 层；同名文件再次上传即更新（笔记、文件夹、阅读位置保留）；Markdown 与 PDF 可以同时上传；App 自己导出的 `_Gutachten.md` 可以原样导回
- 多文件上传：PDF（文字版 + 扫描版 OCR）、Word .docx、PowerPoint .pptx、图片、txt/md；保留原文件、原始页码、标题层级
- 自动识别类型（Sachverhalt / Lösung / Lösungsskizze / 补充材料 / 课件）与配对：有 Key 时用 AI，同时始终有启发式识别作为兜底；识别结果表可手动纠正后重新处理
- 识别后自动跑完整流程，中途不询问；只有 Sachverhalt 时只做对照和背诵提取，可手动“自拟 Gutachten”（明确标注）；只有课件时进入课件模式
- 案情中德逐段对照 + 💡 理解提示（不剧透）
- Gutachten 扩写：保留层级、实质性标题、来源标记（Original / KI-ausformuliert / KI-ergänzt）、📎 原解析补充、⚠️ 待核对、🔎 Skizze 原文、点评与 ⚠️ 汇总
- 四种阅读模式（Nur Deutsch / Deutsch + 中文 / Lernmodus / Vergleichsmodus），一键隐藏中文、每块单独展开折叠，切换时保持位置
- 字体、字号、行距、阅读宽度、浅色/深色模式；界面德语/中文切换
- 选中文字快捷操作：中文解释、简化德语、法律逻辑、语法分析、展开 Subsumtion、加入背诵库、批注、查询相关案例；AI 问答在侧栏，不打断阅读
- Merksätze 背诵库：按概念去重比较、主版本 + 变体、来源与页码、取舍理由、掌握程度、间隔复习（翻转卡片、遮挡关键词、德语默写）
- 课件模式：Überblick、Inhaltliche Vertiefung（📄/✍️/➕ + 页码）、Klausurrelevanz、Fallbezug（优先关联已学案例，否则“自拟 Mini-Fall”）、Wiederholung（分类、自测题、建议背诵并入背诵库）
- 知识库与概念页：法条、定义、Prüfungsschema、学过的案例、课件页码、典型 Gutachten 表述、我的笔记
- 文件夹（默认 9 个领域，可增删、重命名、子文件夹、排序、移动）、收藏、书签、批注
- 全文搜索（案例、Gutachten、原始文件、课件、背诵库、笔记）
- 导出 `<Fall>_Gutachten.md`（5.6 格式）和 `<Fall>_Nur-Deutsch.md`；PDF 通过打印（“nur Deutsch”或当前视图）；课件导出 Markdown
- 备份与恢复（JSON，可含原文件）、删除全部个人数据
- PWA：manifest、主屏图标、Service Worker（已生成内容可离线阅读）

### 已测试（`npm test` + `python3 tests/e2e/e2e.py`，Chrome，iPad 视口，演示模式）

单元测试 21/21，端到端测试 33/33 + Markdown 导入 18/18 全部通过。Markdown 导入测试包括：与 PDF 混合上传 · 层级与各折叠层 · Nur Deutsch 无中文 · 隐藏中文 · Vergleichsmodus 读取 🔎 Skizze · 阅读时不发出任何 AI 请求 · 再次上传更新且笔记、文件夹保留、不产生重复 · Merksätze 进入待确认 · 导出再导入内容一致。主流程测试包括：多文件上传 · 类型识别与配对 · 后台流程自动完成 · 结构与实质标题 · 中文一键隐藏与单块展开 · Nur Deutsch 无中文 · 切换模式保持位置 · Vergleichsmodus · 案情逐字保留 · Markdown 导出格式 · 背诵提取与概念去重（不静默替换） · 课件模式 · 刷新后数据保留 · 全文搜索 · 只有 Sachverhalt 时的自拟选项 · 翻转卡片 · iPad 横屏 / 竖屏 / 分屏布局 · 深色模式 · 无 JS 报错。另有一项用模拟 SDK 测试服务端真实 AI 路径（prompt 组合、材料标记、JSON 解析）。

截图见 `tests/e2e/screenshots/`。

### 仍需配置或未能在开发环境验证

- **真实 AI 输出质量**：开发环境没有 API Key，AI 分支只用模拟 SDK 测过请求结构，实际生成的 Gutachten、翻译和比较质量需要你配置 Key 后检查，并按需修改 `prompts/`。
- **OCR**：Tesseract 首次使用时需要联网下载德语识别数据（约 10 MB，之后缓存）。开发环境无法访问该 CDN，因此扫描版 PDF 和图片 OCR 未实际测试。
- **真机 Safari**：布局用 Chrome 模拟 iPad 尺寸测试；真实 iPad Safari（选中文字菜单与系统菜单的交互、“添加到主屏幕”、离线）需要你在设备上确认。
- **旧格式**：.doc / .ppt 不支持，请另存为 .docx / .pptx 或 PDF。
- **长任务**：后台生成依赖页面保持打开；关闭后再打开会自动续跑未完成的段落。

---

## 测试

```bash
npm test                                   # 单元测试
python3 tests/fixtures/make_fixtures.py    # 生成自拟测试材料（无版权材料）
npm run build && npm start &               # 另开终端
pip install playwright && python3 tests/e2e/e2e.py   # 端到端（需要 Chrome；脚本默认 /usr/bin/google-chrome）
```
