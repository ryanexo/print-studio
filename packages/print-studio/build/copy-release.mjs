import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'

const declarations = new URL('../dist/composables/', import.meta.url)
await mkdir(declarations, { recursive: true })
await cp(
  new URL('../../ui/dist/use-keyboard-shortcuts.d.ts', import.meta.url),
  new URL('use-keyboard-shortcuts.d.ts', declarations),
)
const uiDeclaration = new URL('../dist/ui.d.ts', import.meta.url)
const buttonGroupDeclaration = new URL(
  '../dist/components/button-group/types/button-group.d.ts',
  import.meta.url,
)
await mkdir(
  new URL('../dist/components/button-group/types/', import.meta.url),
  {
    recursive: true,
  },
)
await cp(
  new URL('../../ui/dist/button-group/types.d.ts', import.meta.url),
  buttonGroupDeclaration,
)
const buttonGroupComponentDeclaration = new URL(
  '../dist/components/button-group/ButtonGroup.d.ts',
  import.meta.url,
)
await writeFile(
  buttonGroupComponentDeclaration,
  (await readFile(buttonGroupComponentDeclaration, 'utf8')).replaceAll(
    /(['"])@printstack\/ui\/components\1/g,
    "'./types/button-group'",
  ),
)
await writeFile(
  uiDeclaration,
  (await readFile(uiDeclaration, 'utf8')).replaceAll(
    /(['"])@printstack\/ui\1/g,
    "'./composables/use-keyboard-shortcuts'",
  ),
)
for (const declaration of [uiDeclaration, buttonGroupComponentDeclaration]) {
  if ((await readFile(declaration, 'utf8')).includes('@printstack/ui')) {
    throw new Error('Release declarations contain internal UI imports')
  }
}

const release = new URL('../../../dist/lib/', import.meta.url)
await rm(release, { force: true, recursive: true })
await cp(
  new URL('../src/styles/', import.meta.url),
  new URL('../dist/styles/', import.meta.url),
  { recursive: true },
)
await cp(new URL('../dist/', import.meta.url), release, { recursive: true })
