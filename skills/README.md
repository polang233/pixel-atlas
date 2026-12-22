# Agent skill installation

Keep a Pixel Atlas checkout available and install its CLI dependencies with Node.js 24 or newer. From the checkout root:

```sh
npm --cache .local/npm-cache ci --prefix cli
```

Copy the `skills/pixel-atlas` folder into your agent's personal skills directory. For Codex:

```sh
mkdir -p ~/.codex/skills
cp -R skills/pixel-atlas ~/.codex/skills/
```

Start a new agent session or reload skills. Invoke `pixel-atlas` with the checkout path and, for semantic search against a local build, the atlas path `<checkout>/public/atlas`. See the [CLI reference](../cli/README.md) for usage and installation checks.
