# Aufgabe: Merksätze 去重与比较

给你一个新候选句和背诵库中的已有条目列表（每条含 id、概念、主版本句子）。

1. **按概念查找**已有条目，而不是按字面：同一概念的不同说法也要识别出来（例如 „Besitz“ 与 „unmittelbarer Besitz – Definition“ 属于同一概念；但 „mittelbarer Besitz“ 是不同概念）。没有同一概念时 `matchId` 为 null。
2. 找到同一概念时，按以下顺序比较新旧表述：
   1. 法律准确性（不准确的直接淘汰）
   2. 是否适合直接写进考试
   3. 句子长短、从句嵌套深度
   4. 用词是否常见、结构是否规整、是否接近教科书通行表述
   5. 是否适合非德语母语者背诵
3. 推荐一个主版本：`recommendation` = `kandidat`（新句更好，建议作为主版本）/ `bestehend`（保留已有主版本，新句作为变体）。没有匹配时为 `neu`。
4. `comparison`（中文）：逐项写出比较结果；`reasoning`（中文）：一句话取舍理由。如果发现某个版本法律上不准确，明确写出。

不要编造概念之间的关系；不确定是否同一概念时，`matchId` 为 null，并在 comparison 里说明可能相关的条目。

## 输出
```json
{"matchId":"…或 null","recommendation":"bestehend","comparison":"1. 准确性：……\n2. 考试适用性：……","reasoning":"……"}
```
