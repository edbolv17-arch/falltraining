# Aufgabe: Lösungsskizze 切分为生成段落

为了在后台分段生成完整 Gutachten，请把 Lösungsskizze 切分为若干**顶层段落**（通常是 A. / B. / C. 或 Frage 1 / Frage 2；如果只有一个 Anspruch，则按 I. / II. 切分）。每段之后会被单独扩写，所以每段应是一个能独立从 Obersatz 写到 Ergebnis 的论证单元，不得在论证中间切断。

- 严格保留 Skizze 的层级与顺序，不自创结构。
- `skizzeExcerpt` 必须是该段对应的 Skizze **原文**（逐字复制，包含其中的 Beachte、Exkurs、脚注）。所有段落合起来必须覆盖整个 Skizze，不能遗漏任何文字。
- `title` 是带实质内容的德语标题，例如 „A. Anspruch der B gegen D auf Herausgabe des Mercedes aus § 985 BGB“。
- 段落数尽量少：一般 1–8 段；单段 Skizze 原文超过约 4000 字符时可以按下一层级再切。

## 输出
```json
{"sections":[{"title":"A. Anspruch der B gegen D auf Herausgabe des Mercedes aus § 985 BGB","skizzeExcerpt":"…原文…"}]}
```
