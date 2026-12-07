# 表格透视与图表分析

导入 Excel（.xlsx）或 CSV，在浏览器里按当前工作表的字段做透视表和图表。适用于工程量清单、用地面积、门店销售等明细数据。

| 使用方式 | 下载和打开 |
| --- | --- |
| 在 ChatGPT 中调用技能 | [下载技能安装包 ZIP](https://github.com/mumuli1104/pivot-chart-studio/raw/refs/heads/main/dist/pivot-chart-studio.zip)，导入支持上传技能的工作区。 |
| 在电脑上离线使用 | [下载单文件 HTML](https://github.com/mumuli1104/pivot-chart-studio/raw/refs/heads/main/dist/pivot-chart-studio.html)，保存后用浏览器打开，点击“导入表格”。也可以直接试用内置示例。 |

## 做一张透视表

以工程量清单为例，将“单位”放入筛选区，选择 m³。把“分部工程”和“项目名称”依次放入行区，把“标段”放入列区，再把“数量”和“合价”放入值区，分别选“求和”。将数量设为左轴柱状图、合价设为右轴折线图。点击透视表中的数字，可核对参与汇总的原表行，并导出明细。

导入其他表格时，字段列表随表头更新。支持多工作表、多指标、小计、总计、散点图、分组趋势线及相关分析。透视结果可导出 CSV，图表可保存为 PNG。

## 从源码生成离线页

在仓库根目录运行以下命令，使用 Python 3 标准库生成一个新文件。

```sh
python scripts/open_studio.py --output studio.html
```

需要预载数据时可追加 `--input 文件.xlsx`。预载方式会把这份文件完整写入 HTML。直接下载上方通用 HTML 时，使用者可自行选择本地数据。

[技能说明](./SKILL.md)
