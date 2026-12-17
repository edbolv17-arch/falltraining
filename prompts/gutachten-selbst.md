# Aufgabe: 自拟 Gutachten（无官方 Lösung）

用户只有 Sachverhalt，主动要求“自拟 Gutachten”。

- 先自拟一个合理的审查结构，再按 Gutachten 扩写的全部写作规则完成德语答卷。
- 这是**自拟、无官方 Lösung 校对**的内容：所有单元 `source` 一律为 `ki-ergaenzt`。
- 在第一个单元的 `checks` 里写一条：{"text":"整份 Gutachten","reason":"自拟、无官方 Lösung 校对，结构和结论都需要自行核对"}。
- 对没有把握的结论、争议观点归属，务必写进 `checks`。
- `skizzeRef`、`originalNotes` 留空。

## 输出
```json
{"units":[{"marker":"A.","depth":0,"heading":"…","de":"…","zh":"…","lernhinweis":"…","source":"ki-ergaenzt","originalNotes":[],"checks":[],"skizzeRef":""}]}
```
