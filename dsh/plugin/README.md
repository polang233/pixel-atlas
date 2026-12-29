# Pixel Atlas for DeepSeek Harness

Open the **Pixel Atlas · 像素星图** sidebar panel. Search in English or Chinese, or choose a collection. The mine opens the website in kit mode. Toggle the language without losing your query.

![Pixel Atlas in the DSH Web sidebar](https://raw.githubusercontent.com/polang233/pixel-atlas/main/docs/screenshots/dsh-panel.png)

To continue drawing, [open the Aseprite extension guide](https://pixelatlas.org/en/?utm_source=dsh#aseprite). Import a downloaded PNG sheet and pick a sprite to add as a layer.（[在 Aseprite 中继续编辑](https://pixelatlas.org/?utm_source=dsh#aseprite)）

## Install from npm（通过 npm 安装）

```sh
dsh plugin --profile web add dsh-pixel-atlas@0.1.0
```

Restart the DSH Web profile to load the sidebar.（安装后重启 Web 配置即可使用侧栏。） Choose one installation method per profile.

## Local installation（本地安装）

Run from the repository root with the DSH CLI. Restart the web profile after installing. The package targets DSH 0.3.0-rc.4. On PowerShell use `dsh plugin --profile web add (Resolve-Path dsh/plugin).Path`.

```sh
dsh plugin --profile web add "$PWD/dsh/plugin"
```

To uninstall from the same profile, run `dsh plugin --profile web remove dsh-pixel-atlas`. For the desktop profile, fully quit DSH Desktop first and replace `web` with `desktop` after initializing that profile. The Web profile is the tested target.

在源码根目录运行上面的命令，重启 Web 配置后打开侧栏「Pixel Atlas · 像素星图」。输入中英文关键词，或选择地牢宝箱、废弃矿洞、史莱姆和长剑。切换语言会保留输入。桌面配置与 Web 配置分开，实测范围为 Web。

The panel embeds 20 sample sprites and needs no Pixel Atlas credentials, model or local atlas. Opening a link sends the query and a fixed `utm_source=dsh` tag to the site. The browser may keep the URL in history.（示例图随插件提供。打开链接时会将搜索词和固定来源标签发送给官网，浏览器可能保留历史记录。）

## Verify and pack

```sh
cd dsh/plugin
node --test test.mjs
npm pack
```

Code by polang233 under MPL-2.0. Sample arrangements by Pixel Atlas under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The AI-generated sprites originate from [Angais/pixel-art-atlas-1.4m](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m#rights-and-provenance). See [rights and upstream credits](https://github.com/polang233/pixel-atlas#licences).

| Sample | Original dataset indices |
|---|---|
| Treasure chests | 563241, 480725, 406993, 888856, 1063280 |
| Pickaxes | 333586, 167850, 1068972, 832375, 1262585 |
| Slimes | 453948, 517059, 819521, 852845, 726721 |
| Swords | 62023, 378957, 249518, 280275, 135898 |
