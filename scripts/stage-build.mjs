import {
  cp,
  lstat,
  mkdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))

/** 将工作区运行产物归集到各自独立的根 dist 子目录。 */
export async function stageBuild(project, name, { publishable = false } = {}) {
  if (!/^[a-z][a-z0-9-]*$/.test(name)) {
    throw new Error(`Invalid build artifact name: ${name}`)
  }
  const output = resolve(root, 'dist')
  await mkdir(output, { recursive: true })
  if ((await realpath(output)) !== resolve(await realpath(root), 'dist')) {
    throw new Error(`Build output must stay inside the workspace: ${output}`)
  }
  const target = resolve(output, name)
  try {
    if ((await lstat(target)).isSymbolicLink()) {
      throw new Error(`Build target cannot be a link: ${target}`)
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const source = resolve(project, 'dist')
  const manifestPath = resolve(project, 'package.json')
  const manifest = publishable
    ? JSON.parse(await readFile(manifestPath, 'utf8'))
    : undefined

  await rm(target, { force: true, recursive: true })
  await cp(source, publishable ? resolve(target, 'dist') : target, {
    recursive: true,
  })
  if (manifest) {
    delete manifest.devDependencies
    delete manifest.scripts
    await writeFile(
      resolve(target, 'package.json'),
      `${JSON.stringify(manifest, null, 2)}\n`,
    )
    for (const file of [
      'README.md',
      ...manifest.files.filter((file) => file !== 'dist'),
    ]) {
      if (!/^[\w-]+(?:\.[\w-]+)*$/.test(file)) {
        throw new Error(
          `Expected a top-level package file or directory: ${file}`,
        )
      }
      await cp(resolve(project, file), resolve(target, file), {
        recursive: true,
      })
    }
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
) {
  const [, , name, mode] = process.argv
  await stageBuild(process.cwd(), name, {
    publishable: mode === '--publishable',
  })
}
