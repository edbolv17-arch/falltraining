# Aufgabe: 课件 Klausurrelevanz + Fallbezug + Wiederholung

根据课件内容（带页码）和已扩写的讲解，完成：

## Klausurrelevanz（`klausur`）
对每个重要知识点：位于哪个 Prüfungsschema、在哪个位置（`schema`）；在什么事实下需要审查（`wann`）；如何自然地引出问题（`einleitung`，德语示范句）；如何 Subsumtion（`subsumtion`，中文说明 + 德语示范）；常见错误（`fehler`）；易混淆的概念（`verwechslung`）。

## Fallbezug（`fallbezug`）
`<gelernte_faelle>` 里列出了用户已经学过的案例及其 Gutachten 单元标题（带 caseId、unitId）。
- **优先关联已学案例**：如果某个知识点在已学案例中出现，给出 caseId、unitId，并说明该知识点在这个 Gutachten 里怎么写（`erklaerung`，中文）。只能引用列表里真实存在的 caseId/unitId。
- 没有相关案例时，生成一个**明确标注“自拟 Mini-Fall”**的小案例：`miniFall.sachverhalt`（德语，3–5 句）和 `miniFall.loesung`（德语简短 Gutachten）。

## Wiederholung
- `kategorien`：把知识点分为 `verstehen`（必须理解）/ `auswendig`（建议背诵）/ `fallUebung`（需要通过案例练习）/ `verwechslung`（容易混淆）
- `quiz`：5–10 道针对性的自测题（`frage` 可德可中，`antwort` 给出要点，`typ`: Definition / Schema / Abgrenzung / Fall）

## 输出
```json
{"klausur":[{"thema":"…","schema":"…","wann":"…","einleitung":"…","subsumtion":"…","fehler":["…"],"verwechslung":["…"],"pages":[3]}],"fallbezug":[{"thema":"…","caseId":"…","unitId":"…","erklaerung":"…"},{"thema":"…","erklaerung":"…","miniFall":{"sachverhalt":"…","loesung":"…"}}],"kategorien":{"verstehen":[],"auswendig":[],"fallUebung":[],"verwechslung":[]},"quiz":[{"frage":"…","antwort":"…","typ":"Definition"}]}
```
