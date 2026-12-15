#!/usr/bin/env node
try {
  if (process.argv[2] === 'mcp') {
    const { start } = await import('../mcp/main.mjs')
    await start(process.argv.slice(3))
  } else {
    const { main } = await import('./commands.mjs')
    const report = await main()
    const stream = process.exitCode ? process.stderr : process.stdout
    stream.write(JSON.stringify(report, null, 2) + '\n')
  }
} catch (error) {
  const message =
    error.code === 'ERR_MODULE_NOT_FOUND' &&
    /playwright-core|@modelcontextprotocol|zod|\/lib\//.test(error.message)
      ? 'This tool requires optional packages. Run npm ci and npm run setup in the engine checkout and use its CLI.'
      : error.message
  console.error(
    JSON.stringify({ error: message, diagnostics: error.diagnostics, details: error.details }, null, 2),
  )
  process.exitCode = 1
}
