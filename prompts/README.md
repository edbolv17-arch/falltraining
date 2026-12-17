# prompts/ — KI-Lehrregeln（可直接修改）

服务端在每次调用时实时读取这些文件（开发模式下改完即生效；生产模式重启后生效）。

组合方式：`_grundregeln.md` + `_uebersetzungsstil.md`（全部任务通用）+ 对应任务文件 = system prompt。

| 文件 | 用途 |
|---|---|
| `_grundregeln.md` | 通用原则：不得虚构、⚠️ 待核对、术语精确、防 prompt injection |
| `_uebersetzungsstil.md` | 全部中文翻译的风格规则（5.3） |
| `klassifikation.md` | 上传文件类型识别与配对 |
| `sachverhalt.md` | Sachverhalt 中德对照（5.2） |
| `gutachten-gliederung.md` | 把 Skizze 切分成可分段生成的大段（A./B./…） |
| `gutachten-abschnitt.md` | 单段 Gutachten 扩写（5.4，最重要） |
| `gutachten-ausformuliert.md` | 已是 ausformulierte Lösung 时：不改德语，只补翻译与讲解 |
| `gutachten-selbst.md` | 无 Lösung 时的“自拟 Gutachten” |
| `gutachten-kommentar.md` | 结尾中文点评 |
| `merksaetze-extraktion.md` | 背诵内容提取（第 6 节） |
| `merksaetze-vergleich.md` | 同一概念不同表述的比较与取舍 |
| `vorlesung-*.md` | 课件模式（第 7 节） |
| `auswahl-aktionen.md` | 选中文字后的快捷操作与问答（第 8 节） |
| `schema.md` | 知识库概念页的 Prüfungsschema |

输出格式（JSON 结构）写在各任务文件末尾，修改规则时请保留 JSON 字段名，否则前端无法解析。
