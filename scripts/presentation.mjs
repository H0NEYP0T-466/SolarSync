// Build the browser-only demo as one file that can run from a USB drive.
import { build } from 'vite'
import { readFile, writeFile } from 'node:fs/promises'

const { output } = await build({
  mode: 'presentation',
  build: {
    write: false,
    assetsInlineLimit: Infinity,
    cssCodeSplit: false,
    rolldownOptions: {
      input: 'src/main.tsx',
      output: { codeSplitting: false },
    },
  },
})
const script = output.find((file) => file.type === 'chunk').code
const css = output.find((file) => file.fileName.endsWith('.css')).source
const icon = 'data:image/svg+xml;base64,' + (await readFile('public/favicon.svg')).toString('base64')
const page = (await readFile('index.html', 'utf8'))
  .replace('</head>', () => `<style>${css}</style></head>`)
  .replace(
    '<script type="module" src="/src/main.tsx"></script>',
    () => `<script type="module">${script.replaceAll('</script', '<\\/script')}</script>`,
  )
  .replaceAll('/favicon.svg', icon)
await writeFile('SolarSync.html', page)
