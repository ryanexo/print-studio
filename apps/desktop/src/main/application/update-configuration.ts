/** 离线升级使用的信任根、比较基线与安装权限。 */
export interface UpdateConfiguration {
  currentVersion: string
  mode: 'install' | 'verify'
  publicKey: string
}

interface UpdateConfigurationOptions {
  developmentPublicKey?: string
  developmentVersion?: string
  installedNsis: boolean
  packaged: boolean
  releasePublicKey: string
  version: string
}

/** 正式包仅使用内置公钥和实际版本；开发配置只允许验签到暂存完成。 */
export function resolveUpdateConfiguration({
  developmentPublicKey,
  developmentVersion,
  installedNsis,
  packaged,
  releasePublicKey,
  version,
}: UpdateConfigurationOptions): undefined | UpdateConfiguration {
  if (packaged) {
    if (!installedNsis || !releasePublicKey) {
      return undefined
    }
    return {
      currentVersion: version,
      mode: 'install',
      publicKey: releasePublicKey,
    }
  }
  if (!developmentPublicKey && !developmentVersion) {
    return undefined
  }
  if (
    !developmentPublicKey ||
    !developmentVersion ||
    !/^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/.test(
      developmentVersion,
    )
  ) {
    throw new Error('开发离线升级需要测试公钥和有效的三段版本号')
  }
  return {
    currentVersion: developmentVersion,
    mode: 'verify',
    publicKey: developmentPublicKey,
  }
}
