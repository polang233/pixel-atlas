import { parseArgs } from 'node:util'

export const DEFAULT_BASE = 'https://cdn.pixelatlas.org/atlas/v2'
const commands = {
  search: ['encoder', 'limit', 'style', 'subject'],
  similar: ['limit', 'style', 'subject'],
  get: ['out'],
  sheet: ['encoder', 'limit', 'style', 'subject', 'columns', 'out'],
}

export const usage = `Pixel Atlas CLI (Node.js 24)
  search [query] [--encoder directory] [--style name] [--subject name] [--limit N]
  similar <cell> [--style name] [--subject name] [--limit N]
  get <cell> [--out sprite.png]
  sheet [query] --out sheet.png [--encoder directory] [--style name] [--subject name] [--limit N] [--columns N]
All commands accept --json and --base <URL-or-directory>.
Default base: ${DEFAULT_BASE}. See cli/README.md.`

function integer(value, label, min, max) {
  const number = Number(value)
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < min || number > max) {
    throw new Error(`${label} must be an integer from ${min} to ${max}`)
  }
  return number
}

export function parseCommand(args) {
  const [command, ...argv] = args
  if (command === undefined || ['--help', '-h', 'help'].includes(command)) return null
  if (!Object.hasOwn(commands, command)) throw new Error(`Unknown command: ${command}\n${usage}`)

  const options = Object.fromEntries(commands[command].map((name) => [name, { type: 'string' }]))
  const { values, positionals, tokens } = parseArgs({
    args: argv,
    allowPositionals: true,
    tokens: true,
    options: { ...options, base: { type: 'string' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
  })
  if (values.help) return null

  const seen = new Set()
  for (const token of tokens) {
    if (token.kind !== 'option') continue
    if (seen.has(token.name)) throw new Error(`--${token.name} can only be specified once`)
    seen.add(token.name)
    if (typeof token.value === 'string' && !token.value.trim()) {
      throw new Error(`--${token.name} must not be empty`)
    }
  }
  for (const name of ['style', 'subject']) {
    if (values[name] !== undefined && !/[\p{L}\p{N}]/u.test(values[name].normalize('NFKC'))) {
      throw new Error(`--${name} must contain a letter or number`)
    }
  }

  const cellCommand = command === 'get' || command === 'similar'
  const [argument] = positionals
  if (positionals.length > 1 || (cellCommand && argument === undefined)) {
    throw new Error(`${command} takes ${cellCommand ? 'one cell' : 'at most one query'}`)
  }
  const query = cellCommand ? '' : (argument?.trim() ?? '')
  if (values.encoder && !query) throw new Error('--encoder requires a text query')
  if (!cellCommand && !query && !values.style && !values.subject) {
    throw new Error(`${command} requires a query, --style, or --subject`)
  }
  if (query.length > 256) throw new Error('Query must be at most 256 characters')
  if (command === 'sheet' && !values.out) throw new Error('sheet requires --out sheet.png')
  if (values.out && !/\.png$/i.test(values.out)) throw new Error('--out must end in .png')

  return {
    command,
    query,
    encoder: values.encoder,
    cell: cellCommand ? integer(argument, 'cell', 0, Number.MAX_SAFE_INTEGER) : undefined,
    limit: integer(values.limit ?? '12', '--limit', 1, 500),
    columns: integer(values.columns ?? '8', '--columns', 1, 500),
    base: values.base ?? DEFAULT_BASE,
    out: values.out,
    style: values.style?.trim() ?? '',
    subject: values.subject?.trim() ?? '',
  }
}
