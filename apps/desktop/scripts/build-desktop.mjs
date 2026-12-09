import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'

import {
  encodeUpdatePublicKey,
  loadUpdatePublicKey,
} from './update-signing-key.mjs'

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      help: { type: 'boolean' },
      'public-key': { type: 'string' },
    },
  })

  if (values.help) {
    console.log('Usage: pnpm desktop:build [--public-key <path-or-content>]')
    console.log(
      'Use --public-key= to build without a key, overriding the environment.',
    )
  } else {
    const input = (
      values['public-key'] ??
      process.env.PRINT_STUDIO_UPDATE_PUBLIC_KEY ??
      ''
    ).trim()
    await buildDesktop(input ? await resolvePublicKey(input) : '')
  }
}

/** Build with a normalized public key; release builds stage a Windows x64 installer. */
export function buildDesktop(publicKey, windowsOutput) {
  const pnpmCli = process.env.npm_execpath
  if (!pnpmCli) {
    throw new Error('Run this script with pnpm')
  }
  const useNode = /\.[cm]?js$/i.test(pnpmCli)
  const command = useNode ? process.execPath : pnpmCli
  const prefix = useNode ? [pnpmCli] : []
  const env = { ...process.env }
  delete env.PRINT_STUDIO_UPDATE_PRIVATE_KEY

  env.PRINT_STUDIO_UPDATE_PUBLIC_KEY = publicKey

  const filter = ['--filter', '@printstack/desktop']
  const commands = [['bridge:build']]
  if (windowsOutput) {
    commands.push(
      [...filter, 'build:app'],
      [
        ...filter,
        'exec',
        'electron-builder',
        '--win',
        'nsis',
        '--x64',
        '--publish',
        'never',
        `--config.directories.output=${windowsOutput}`,
      ],
    )
  } else {
    commands.push([...filter, 'build'])
  }

  for (const args of commands) {
    const result = spawnSync(command, [...prefix, ...args], {
      cwd: new URL('../../../', import.meta.url),
      env,
      stdio: 'inherit',
    })
    if (result.error) {
      throw result.error
    }
    if (result.status !== 0) {
      process.exitCode = result.status ?? 1
      throw new Error(
        `pnpm ${args.join(' ')} failed (${result.signal ?? result.status})`,
      )
    }
  }
}

async function resolvePublicKey(input) {
  const isKeyText =
    input.startsWith('-----BEGIN ') ||
    /^ssh-\S+\s/.test(input) ||
    /^[A-Za-z0-9+/]{59}=$/.test(input)
  const keyText = isKeyText ? input : await readFile(input, 'utf8')
  return encodeUpdatePublicKey(loadUpdatePublicKey(keyText))
}
