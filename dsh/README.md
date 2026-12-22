# DeepSeek Harness skill installation

Keep a Pixel Atlas checkout available. With Node.js 24 or newer, run this from the checkout root:

```sh
npm --cache .local/npm-cache ci --prefix cli
```

In DeepSeek Harness Settings, use the skill folder import and select `dsh/pixel-atlas`. Enable the skill and start an agent session with the Pixel Atlas checkout path. For semantic search against a local build, also give the agent `<checkout>/public/atlas` as the atlas base. The skill runs the CLI in that checkout. See the [CLI reference](../cli/README.md) for usage and installation checks.
