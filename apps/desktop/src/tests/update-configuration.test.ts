import { describe, expect, it } from 'vitest'

import { resolveUpdateConfiguration } from '../main/application/update-configuration'

const development = {
  developmentPublicKey: 'test-key',
  developmentVersion: '1.0.0',
  installedNsis: false,
  packaged: false,
  releasePublicKey: 'release-key',
  version: '2.0.0',
}

describe('offline update startup configuration', () => {
  it('opts an unpackaged client into verification without installation', () => {
    expect(resolveUpdateConfiguration(development)).toEqual({
      currentVersion: '1.0.0',
      mode: 'verify',
      publicKey: 'test-key',
    })
  })

  it('does not use the release key to enable updates in regular development', () => {
    expect(
      resolveUpdateConfiguration({
        ...development,
        developmentPublicKey: undefined,
        developmentVersion: undefined,
      }),
    ).toBeUndefined()
  })

  it.each([
    { developmentPublicKey: undefined },
    { developmentVersion: undefined },
    { developmentVersion: '1.0.0-beta' },
  ])(
    'rejects incomplete or invalid developer configuration: %j',
    (override) => {
      expect(() =>
        resolveUpdateConfiguration({ ...development, ...override }),
      ).toThrow('有效的三段版本号')
    },
  )

  it('uses the release version and key in a packaged NSIS installation', () => {
    expect(
      resolveUpdateConfiguration({
        ...development,
        developmentVersion: 'invalid',
        installedNsis: true,
        packaged: true,
      }),
    ).toEqual({
      currentVersion: '2.0.0',
      mode: 'install',
      publicKey: 'release-key',
    })
  })

  it.each([{ installedNsis: false }, { releasePublicKey: '' }])(
    'cannot enable a packaged client with test credentials: %j',
    (override) => {
      expect(
        resolveUpdateConfiguration({
          ...development,
          installedNsis: true,
          packaged: true,
          ...override,
        }),
      ).toBeUndefined()
    },
  )
})
