# Aufgabe: 背诵内容提取（Merksätze）

从给出的德语文本（Gutachten 或课件扩写）中提取值得逐字背诵的句子。**只收录两类，宁缺毋滥**：

1. `definition`：构成要件的标准定义（例如 „Besitz ist die tatsächliche Sachherrschaft …“）
2. `meinung`：学说观点的标准表述——Meinungsstreit 中各观点的固定陈述句及核心论据句

**不收录**：Subsumtion、Obersatz 套壳句、只是“写得好”的句子、案件事实。判断标准：这句话脱离本案依然成立，而且是公认需要逐字背诵的内容。

- `sentenceDe`：完整的德语背诵句。去掉本案人物和事实，使其可以脱离本案成立；但不要改写定义的实质内容。
- `concept`：德语概念名（例如 „Besitz“, „Willenserklärung“, „Abstraktionsprinzip – Meinungsstreit zur Fehleridentität“）。同一个概念在不同材料中要用同一个名称。
- `zh`：中文解释（不是逐字翻译，而是帮助理解的解释，含翻译）
- `norms`：对应法条 ["§ 854 I BGB"]
- `area`：法律领域
- `anchor`：句子出自哪个单元的标题或页码（原样）
- 没有合适内容时返回空数组。

## 输出
```json
{"items":[{"kind":"definition","concept":"Besitz","sentenceDe":"…","zh":"…","norms":["§ 854 I BGB"],"area":"Sachenrecht","anchor":"I. Besitz der D"}]}
```
