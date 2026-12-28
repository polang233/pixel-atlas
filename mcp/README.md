# Pixel Atlas MCP server（像素星图 MCP 服务）

Search 1,409,404 sprites, choose variants, then return a PNG sheet with coordinates. Runs locally over stdio with Node.js 24+. No account or API key required.

（在本地用 MCP 搜图、挑选相似素材，再按指定顺序返回 PNG 精灵表和坐标。需要 Node.js 24 或更新版本，无需账号和密钥。）

## Connect（连接）

Use this command in a stdio client. The package includes the search engine. It works outside a repository.（在支持 stdio 的客户端中使用下列配置，无需克隆仓库。）

```json
{
  "mcpServers": {
    "pixel-atlas": {
      "command": "npx",
      "args": ["-y", "pixel-atlas-mcp@0.1.0"]
    }
  }
}
```

## Run from source（从源码运行）

From a full checkout, install both packages. Keep the checkout in place.（在完整仓库根目录安装两个子包的依赖，保留项目目录。）

```sh
npm ci --prefix cli
npm ci --prefix mcp
```

For clients using an `mcpServers` JSON file, merge the entry below with your existing servers. Replace the script path with the **absolute path** on your machine. On Windows use a path such as `C:/projects/pixel-atlas/mcp/server.mjs`. If a GUI client cannot find Node, use the full Node executable path as the command.

（将下面的服务项合并进客户端配置，保留已有配置。请替换为本机绝对路径。也可以在图形界面选择 stdio，命令填 node，参数填脚本的完整路径。）

```json
{
  "mcpServers": {
    "pixel-atlas": {
      "command": "node",
      "args": ["/absolute/path/to/pixel-atlas/mcp/server.mjs"]
    }
  }
}
```

**Try it** · “Find eight slimes, choose four with similar outlines and return a 2×2 PNG sheet with coordinates.” （试试「搜八只史莱姆，挑出四只轮廓相近的，拼成两行两列的 PNG，附上坐标」。）

| Tool | Example arguments | Result |
|---|---|---|
| `pixel_atlas_search` | `{"query":"番茄","limit":3}` | Ranked atlas cells, subjects, scores and public links |
| `pixel_atlas_similar` | `{"cell":1001107,"limit":4}` | Nearby matches, excluding the reference |
| `pixel_atlas_get` | `{"cell":1001107}` | A 16×16 PNG, original dataset ID, subject and caption |
| `pixel_atlas_sheet` | `{"cells":[1001107,1025278],"columns":2}` | Ordered PNG and a pixel rectangle for each sprite |

Use the returned `cell` within the same atlas. Both searches accept an optional English subject lock (`subject`), a style ID (`style`) and `limit` from 1 to 24. Images are returned as MCP content. Clients that only show text can use the coordinates and [CLI](https://github.com/polang233/pixel-atlas/blob/main/cli/README.md) to save files.

（用返回的格位 `cell` 取图，原始数据序号 `id` 用于溯源。可选英文主题锁定、画风和 1–24 条结果。单张与拼图都以内存图片返回，服务不会写入文件。纯文本客户端可用 [CLI](../cli/README.zh-CN.md) 保存文件。）

## Data and privacy（数据与隐私）

Default vocabulary search fetches public v2 index shards and image tiles from the Pixel Atlas CDN as needed. Queries are processed locally. A returned website URL can contain the query and a static `utm_source=mcp` tag. Following the link sends it to the site. A client or model provider may also process tool inputs and results.

For a local atlas set the server process environment variable `PIXEL_ATLAS_BASE` to an absolute atlas directory. Custom bases omit public links because cell layouts can differ. Tool calls cannot change the base, execute a shell, or specify an output path. V3 encoding remains available through the CLI.

（默认按需下载公开索引与图片，在本地检索。点击公开链接会把其中的查询词和来源标签传给网站。可在服务环境变量 `PIXEL_ATLAS_BASE` 中指定本地图集绝对路径，此时不附官网链接。客户端使用的模型服务也可能收到工具输入和结果。）

From the source checkout, run `npm test --prefix mcp` to connect an SDK client to the server with a tiny offline atlas. See [licences and provenance](https://github.com/polang233/pixel-atlas#licences).
