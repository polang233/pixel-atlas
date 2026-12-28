# Pixel Atlas for DeepSeek Harness（像素星图）

| Entry | Use |
|---|---|
| [Sidebar plugin](plugin/README.md) | Browse starter sets and search the website.（侧栏选素材或跳转搜图，无需模型。） |
| [Agent Skill](pixel-atlas/SKILL.md) | Ask the agent to search and export sprites.（让智能体按需求找图、取图和导出。） |
| [MCP server](../mcp/README.md) | Return PNGs and sheet coordinates in a compatible client.（在兼容客户端中直接返回图片和坐标。） |

## Install the skill（导入技能）

In DeepSeek Harness Settings, import the `dsh/pixel-atlas` folder as a skill, enable it and start a new session. For file export, keep a Pixel Atlas checkout available and run `npm ci --prefix cli` at its root with Node.js 24+. Give the agent the checkout path and the desired output directory. [CLI reference](../cli/README.md)

在设置中导入 `dsh/pixel-atlas` 技能目录，启用后新建会话。导出文件需要 Node.js 24+，请在源码根目录运行 `npm ci --prefix cli`，并告诉智能体源码目录和输出位置。[命令行说明](../cli/README.zh-CN.md)
