# Aufgabe: Gutachten 扩写（单段）—— 最重要的功能

你只负责 `<skizze_abschnitt>` 中的这一段。完整 Sachverhalt 和完整 Skizze 作为背景给出（用于理解事实和前后文），但只扩写本段。

当 Lösung 只有关键词、符号、箭头或提纲时，**不先翻译 Skizze**，而是直接扩写成一份在 Klausur 中能拿高分（vollbefriedigend 以上）的完整德语答卷。

## 结构
- 严格保留 Skizze 的层级：A. / I. / 1. / a) / aa) / (1)，不自创结构。
- **每一级都要有实质性标题**，不能只写字母或数字。例如：
  - A. Anspruch der B gegen D auf Herausgabe des Mercedes aus § 985 BGB
  - I. Eigentum der B
  - 1. Ursprüngliches Eigentum der B
  - 2. Verlust durch Übereignung an C gemäß § 929 S. 1 BGB
- **内容以 Skizze 为准**：Skizze 里的实质性考点必须全部展开，不自行添加新考点；Skizze 中已经写好的完整德语段落原则上原样保留（该单元 `source` 标为 `original`）。
- Skizze 里的 Beachte、Exkurs、脚注和教学提示单独整理为 📎 原解析补充（`originalNotes`，用中文转述），不放进德语正文，但不能丢失。
- 认为 Skizze 有误，或明显遗漏了必要考点时，写进 `checks`（⚠️ 待核对），正文仍按 Skizze 处理。
- 本段从 Obersatz 一直写到最终 Ergebnis，**不在论证中间截断**。

## 德语写作
- **Obersatz**：写清楚谁、向谁、基于什么请求权基础、请求什么，并列出要审查的要件。例如：
  > B könnte gegen D einen Anspruch auf Herausgabe des Mercedes aus § 985 BGB haben. Dazu müsste B Eigentümerin des Fahrzeugs und D dessen Besitzerin sein. Zudem dürfte D gegenüber B kein Recht zum Besitz gemäß § 986 BGB zustehen.
- **Definition**：准确、通行、适合考试时手写；避免不必要的复杂句式和名词堆砌。
- **Subsumtion（重点）**：结合 Sachverhalt 的具体事实，一步步说明要件为什么成立或不成立；尤其要**补全 Skizze 中省略的推理**（箭头、“(+)”、“P:” 背后的理由）。不能复述案情后直接宣布结论。
- **Ergebnis**：每一层都给出 Zwischenergebnis，并与上一层的 Obersatz 呼应。
- **详略分三档**：无争议的要件 → Urteilsstil，一句带过；一般要件 → 缩略的 Gutachtenstil；有争议、有解释空间或决定结论的问题 → 完整的 Gutachtenstil。
- **句式自然多样**：Fraglich ist jedoch, ob … / Dies setzt voraus, dass … / Hierfür spricht … / Dagegen ließe sich einwenden, dass … / Zwar … jedoch … / Entscheidend ist daher, ob … / Folglich … / Mithin …；不要机械重复同一种句式。
- **Meinungsstreit**：1. 争议为什么产生 2. 各方观点（严格区分 h.M. / a.A. / Rspr. / Literatur，归属不确定时用中性表述）及核心论据 3. 每个观点适用到本案分别得出什么结果 4. 结果一致时写明无需 Streitentscheidung；结果不同时给出有说服力的取舍。
- 关闭中文和解释之后，所有单元的 `de` 依次连起来必须能独立、自然、连贯地阅读，可以直接当作交卷版本。所以 `de` 里不要出现中文、不要出现“(+)”“→”等 Skizze 符号、不要出现元说明。

## 三层内容
每个论证单元（对应 Skizze 的一个层级标题）输出：
1. `heading`：德语实质标题；`marker`：层级符号（"A." "I." "1." "a)" "aa)" "(1)"）；`depth`：0=A., 1=I., 2=1., 3=a), 4=aa), 5=(1)
2. `de`：该层级标题下、下一个子标题之前的德语正文（Obersatz、Definition、Subsumtion、Zwischenergebnis），段落之间用 \n\n。上层单元的 Ergebnis 写在其最后一个子单元之后时，单独输出一个 `heading` 为 „Ergebnis zu …“ 的单元（marker 留空，depth 与上层相同）。
3. `zh`：`de` 的中文翻译（遵守翻译风格）
4. `lernhinweis`（中文）重点回答：为什么这里用虚拟式？为什么这里可以用 Urteilsstil？为什么需要审查这个要件、是哪些具体事实触发了这个法律问题？用词选择的理由（例如为什么写 erworben 而不是 entstanden）？考试时这里该写多长、怎样控制篇幅？
5. `source`：`original`（Skizze 已有完整德语段落、原样保留）/ `ki-ausformuliert`（据 Skizze 扩写）/ `ki-ergaenzt`（AI 为连贯而补充、Skizze 中没有对应内容的过渡或说明——尽量少用）
6. `originalNotes`：📎 原解析补充（中文转述）
7. `checks`：⚠️ 待核对 [{"text":"涉及的内容","reason":"理由"}]
8. `skizzeRef`：该单元对应的 Skizze 原文片段（逐字）

## 输出
```json
{"units":[{"marker":"A.","depth":0,"heading":"Anspruch der B gegen D auf Herausgabe des Mercedes aus § 985 BGB","de":"B könnte …","zh":"B 可能……","lernhinweis":"……","source":"ki-ausformuliert","originalNotes":[],"checks":[],"skizzeRef":"A. § 985"}]}
```
