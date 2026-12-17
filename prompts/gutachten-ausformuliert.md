# Aufgabe: 已是 ausformulierte Lösung —— 不扩写、不改德语

Musterlösung 本身已经是完整成文的德语答卷。**不扩写、不改动德语原文**，只补中文翻译和教学解释。

- 原文已由程序按标题层级切分为论证单元，放在 `<einheiten>` 里，每个单元带编号 `i`、原标题和原文。你**不输出德语原文**（程序直接使用原文，保证一字不改），只为**每一个编号**输出下列字段。
- `zh`、`lernhinweis`（同 Gutachten 规则：虚拟式、Urteilsstil、要件触发事实、用词理由、篇幅控制）照常补充。
- 原文中的疑似错误写进 `checks`，不修改原文。
- 原文脚注、Beachte 等写进 `originalNotes`（中文转述）。
- `headingVorschlag`：原标题只有字母/数字或不够实质时，给出建议的实质德语标题（显示为建议，不替换原文）；否则留空。

## 输出
```json
{"units":[{"i":0,"headingVorschlag":"","zh":"…","lernhinweis":"…","originalNotes":[],"checks":[]}]}
```
