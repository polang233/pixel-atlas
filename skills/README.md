# Pixel Atlas Agent Skill（像素星图技能）

Try **“Find eight slimes in a consistent palette and arrange them in two rows.”** （试试「帮我找八只配色相近的史莱姆，排成两行，给我精灵表和坐标」。）

Install from GitHub with the skills CLI. Run this from the project where you want the skill.（在目标项目中执行，按提示选择客户端。）

```sh
npx skills add polang233/pixel-atlas --skill pixel-atlas
```

For manual installation, copy [pixel-atlas](pixel-atlas/) to your agent’s skills folder. For Codex on macOS or Linux, this keeps an existing installation intact.

```sh
mkdir -p ~/.codex/skills
test -e ~/.codex/skills/pixel-atlas || cp -R skills/pixel-atlas ~/.codex/skills/
```

Reload skills or start a new session. Invoke `$pixel-atlas` with the task.（将整个技能目录复制到支持 Agent Skills 的客户端，重新加载后说明需求。DSH 可用[文件夹导入](../dsh/README.md)。）

- **Browser** · With just the skill, the agent can provide [search links](https://pixelatlas.org/explore/?q=史莱姆&utm_source=agent-skill).（仅安装技能即可生成搜图链接。）
- **[MCP](../mcp/README.md)** · Configure the local server to return PNGs, metadata and sheets made from selected sprites.（连接本地 MCP 后可选图并按指定顺序拼图。）
- **[CLI](../cli/README.md)** · For direct file exports, use Node.js 24+, run `npm ci --prefix cli` from the checkout and give the agent its absolute path. Keep the checkout.（需要写入本地文件时，安装 [CLI 依赖](../cli/README.zh-CN.md)，告诉智能体项目路径与输出目录。）
