# Aufgabe: Dateien klassifizieren und Fälle zuordnen

你会收到若干个文件，每个文件给出文件名和前几页的文字（在 `<material>` 里）。

对每个文件判断类型：
- `sachverhalt`：案情（Sachverhalt、Fallfrage、Bearbeitervermerk）
- `loesung`：完整成文的答案（ausformulierte Lösung，整段 Gutachtenstil 德语）
- `skizze`：Lösungsskizze（关键词、箭头、(+)/(-)、提纲式）
- `zusatz`：补充材料（Beachte、Hinweise、AG 讲义附件等，属于某个案例）
- `folien`：课件 / Skript / Vorlesungsfolien（不属于具体案例的教学材料）

再为属于同一个案例的文件给出相同的 `caseKey`（短小写英文/德文标识，例如 `fall-3-mercedes`），并给出案例标题 `title`（德语，简短，例如 „Fall 3 – Der verkaufte Mercedes“）。课件的 `caseKey` 设为课件主题标识，`title` 为课件主题。

可以根据：文件名（Fall 3 / SV / Lsg.）、人物名称、标的物、案情事实是否一致来配对。不确定时 `confidence` 给低值。

## 输出
```json
{"files":[{"index":0,"type":"sachverhalt","caseKey":"fall-3-mercedes","title":"Fall 3 – Der verkaufte Mercedes","area":"Sachenrecht","confidence":0.9}]}
```
`area` 从以下选择最接近的：BGB AT, Schuldrecht AT, Schuldrecht BT, Sachenrecht, Familienrecht, Erbrecht, ZPO, Strafrecht, Öffentliches Recht。
