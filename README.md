# SCR Calculator v0.5

An offline research tool for Shielding, Capacity and Robustness. It uses the manuscript Methods and the R2-evidence-Final.3 reference database.

## Windows 上如何使用

1. 如果收到的是压缩包，先完整解压。不要单独移动其中的 `index.html`。
2. 双击 `index.html`，用 Edge、Chrome 或其他现代浏览器打开。不需要联网、安装依赖或启动服务。
3. 默认英文、浅色。右上角可切换中英文和深浅主题，切换时不清空填写内容或计算结果。
4. 填写参数后，点击表单右下角的 **Calculate SCR**。宽屏下方左侧为参数卡，右侧为图表和记录卡；窄屏通过标签切换。计算方法、参考条数和结果详情在弹窗中查看。
5. 首次验收可点击 **Load example → Calculate SCR**，预期看到 **59.7 / 89.3 / 26.8**。也可只算一个指标；不合格的轴不计分、不补零。

## 历史与 Excel

- 至少一项计算成功时自动保存一条记录。点击 **历史记录 → 查看** 恢复该次的输入和结果。清空表单不会删除历史。
- **导出 Excel** 下载当前记录；在历史弹窗点击 **导出全部 Excel** 可下载全部历史。工作簿包含「计算结果」与「输入参数」两张表，以序号和 UTC 时间对应；未计算的数值单元格留空。
- 历史仅存于当前浏览器，不上传。如果换浏览器、移动网页文件或清理浏览器数据，历史可能不可用，请用 `.xlsx` 备份。

## 验收案例

| 参考记录 | Shielding | Capacity | Robustness | 预期 S / C / R |
|---|---|---|---|---|
| 29（内置示例） | 18.45° | Oxytetracycline (OTC)，ECL；LOD 0.023 ng/mL，上限 100 µg/mL | 30 min，Deliberate fouling challenge，×100 | 59.7 / 89.3 / 26.8 |
| 132 | 12.8° | Mercury ion (Hg²⁺)，electrochemical aptasensor；LOD 2.30 pM，上限 100 nM | 24 h，Deliberate fouling challenge，×100 | 31.5 / 61.5 / 69.1 |

异常测试：把案例 29 的上限单位改成 nM 后重算。Capacity 应报告单位不兼容，另外两轴仍可计算。把 Shielding 的描述符改为 Direct early-fouling metric，Shielding 应明确显示不支持。

## 暂定口径（正式发布前请作者确认）

- 参考集固定：Shielding 62 条、Capacity 122 条、Robustness 110 条。Shielding 参考集包含 43 条接触角和 19 条直接证据记录，但新输入仅支持水接触角，不自动转换直接证据。
- 论文表内公式为 `100 × 平均名次 / N`。新值与参考值相等时使用这些参考记录的平均名次；不相等时，暂用低于该值的参考记录比例（低于全部为 0，高于全部为 100）。新值不会加入参考集。
- Capacity 的参考指数为 4 位小数，比较前将新值对齐到同样精度；原始指数仍显示 10 位小数。正式发布前应取得作者确认的完整精度基准和新样本排名规则。

## 源码与复算

`index.html` 为入口，`styles.css` 和 `dashboard.css` 为页面样式，`app.js` 管理表单、图表和历史，`i18n.js` 保存中英文文案，`calculator.js` 为计算模块，`reference-data.js` 保存新版离线参考数据，`workbook.js` 负责生成 Excel。运行网页不需要 Python、Node.js 或 SQLite 数据库。

开发者可在网页目录使用 Python 3.10+ 和 Node.js 运行独立核对：

```powershell
python -B tools/check.py "..\R2-evidence-Final\R2-evidence-Final.sqlite"
```

需要重建参考数据时，使用同一数据库运行 `python -B tools/build_reference.py <R2-evidence-Final.sqlite>`。参考数据取自三个轴的 evidence 表，不使用绘图子集或策略汇总数据。
