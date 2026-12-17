# Engineering Notes

Git + Markdown 技术知识库。静态部署，无数据库。内容在 content/，附件在 attachments/<Markdown 文件名（不含 .md）>/。支持 PPT/PPTX、PDF、图片、日志等，以原文件链接打开/下载。浏览器未必支持预览 Office 格式。

新增 Markdown 按 templates/ 模板编写，分类由 category 的斜杠分隔生成，标签与状态由文件头提供。文件名必须唯一。

构建依赖 Python 3、PyYAML、Pandoc、Graphviz dot。执行 `python src/build.py` 生成 dist/，可静态托管。支持 Pandoc Markdown、C 代码高亮、MathML、基础 Mermaid flowchart（节点、决策、带标签箭头），复杂 Mermaid 图需转换为图片。附件随部署分发，请勿添加未获许可的机密资料。示例记录待核实实际状态。

## GitHub Pages

在 Settings → Pages 中将 Source 设为 GitHub Actions。推送到 main 后，工作流会从 Markdown 重新生成 dist 并部署。可在 Actions 中手动运行 Publish Engineering Notes。请修改 src 和 content 中的源文件，直接修改 dist 的内容会在部署时被覆盖。
