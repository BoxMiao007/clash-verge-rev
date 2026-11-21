/** 下载速度的语义归一、展示与排序比较。
 *
 * 速度值语义与延迟共用同一套测量状态(见 GLOSSARY.md):
 * -2 测量中;-3 超时(前端兜底时限内命令未返回);0 失败(下载失败/节点不通/窗口内无数据);
 * >0 有结果(字节/秒);其余负值视为未测试(-1)。
 */

export const SPEED_TESTING = -2

/** 超时哨兵:取负值与未测试族相邻,正数域全部保留给真实速度。 */
export const SPEED_TIMEOUT = -3

export type SpeedState =
  | 'testing'
  | 'untested'
  | 'timeout'
  | 'failed'
  | 'measured'

export const classifySpeed = (speed: number): SpeedState => {
  if (!Number.isFinite(speed)) return 'untested'
  if (speed === SPEED_TESTING) return 'testing'
  if (speed === SPEED_TIMEOUT) return 'timeout'
  if (speed === 0) return 'failed'
  if (speed < 0) return 'untested'
  return 'measured'
}

const KB = 1024
const MB = 1024 * 1024

/** 展示文本:MB/s 一位小数,KB/s 整数(与延迟的 formatDelay 同风格,状态词保持原文)。 */
export const formatSpeed = (speed: number): string => {
  switch (classifySpeed(speed)) {
    case 'testing':
      return 'testing'
    case 'untested':
      return '-'
    case 'timeout':
      return 'Timeout'
    case 'failed':
      return 'Failed'
    case 'measured': {
      if (speed < MB) return `${Math.round(speed / KB)} KB/s`
      // 1 GB/s 以上仍以 MB/s 展示,量级足够直观且避免引入第三种单位。
      return `${(speed / MB).toFixed(1)} MB/s`
    }
  }
}

/** 展示配色:与延迟分色独立,速度越快越绿;超时与失败同延迟的 Timeout/Error 一样仅以文字区分。 */
export const formatSpeedColor = (speed: number): string => {
  switch (classifySpeed(speed)) {
    case 'untested':
    case 'testing':
      return ''
    case 'timeout':
    case 'failed':
      return 'error.main'
    case 'measured': {
      const mbps = speed / MB
      if (mbps >= 5) return 'success.main'
      if (mbps >= 1) return 'primary.main'
      return 'warning.main'
    }
  }
}

/** 排序分档:有结果 > 超时 > 失败 > 测量中 > 未测试(与延迟的 rank 同序)。 */
const rankOf = (state: SpeedState): number => {
  switch (state) {
    case 'measured':
      return 0
    case 'timeout':
      return 1
    case 'failed':
      return 2
    case 'testing':
      return 3
    case 'untested':
      return 4
  }
}

/** 速度排序比较:降序(越大越前),非测量结果不分先后。 */
export const compareBySpeed = (a: number, b: number): number => {
  const rankDifference = rankOf(classifySpeed(a)) - rankOf(classifySpeed(b))
  if (rankDifference !== 0) return rankDifference

  if (classifySpeed(a) !== 'measured') return 0
  return b - a
}

/** 内置默认参数:verge 设置未配置或非法时的兜底值(设置项见 03 号工单)。 */
export const DEFAULT_SPEEDTEST_URL =
  'https://dl.google.com/chrome/mac/universal/stable/GGRO/googlechrome.dmg'
export const DEFAULT_SPEEDTEST_WINDOW_SECS = 5

/** 并行测速:并发数即唯一的并行开关,1 = 逐个测速;默认 4,允许 1–8(ADR-0005)。 */
export const DEFAULT_SPEEDTEST_CONCURRENCY = 4
export const MIN_SPEEDTEST_CONCURRENCY = 1
export const MAX_SPEEDTEST_CONCURRENCY = 8

/** 夹取并发数到允许区间并将非法输入回落默认值。 */
export const clampSpeedtestConcurrency = (value: number): number =>
  Math.min(
    MAX_SPEEDTEST_CONCURRENCY,
    Math.max(MIN_SPEEDTEST_CONCURRENCY, Math.trunc(value)),
  )

export const resolveSpeedtestConcurrency = (
  configured?: number | null,
): number => {
  if (configured == null || !Number.isFinite(configured)) {
    return DEFAULT_SPEEDTEST_CONCURRENCY
  }
  return clampSpeedtestConcurrency(configured)
}

/** 后端控制器调用上限;与 src-tauri/src/feat/speedtest.rs 的 CONTROLLER_TIMEOUT 对齐。
 *  跨语言无法共享常量,两处需同步修改。 */
const SPEEDTEST_CONTROLLER_TIMEOUT_MS = 5_000
/** 两段下载窗口之外的收尾余量。 */
const SPEEDTEST_TRANSFER_GRACE_MS = 10_000

/** 前端兜底时限:两段下载窗口 + 对应通道的控制器调用上限 + 收尾余量。
 *
 *  槽通道只有一次绑组调用;GLOBAL 通道要读当前选择、切换、恢复,共三次。
 *  按通道分别计算,避免 GLOBAL 路径在慢控制器下被前端提前判成超时。 */
export const speedtestCommandBudgetMs = (
  windowSecs: number,
  channel: 'slot' | 'global',
): number =>
  windowSecs * 2_000 +
  (channel === 'global' ? 3 : 1) * SPEEDTEST_CONTROLLER_TIMEOUT_MS +
  SPEEDTEST_TRANSFER_GRACE_MS

/** 并行测速槽组的名字前缀(与后端 feat/speedtest.rs 保持一致);前端据此隐藏内部组。 */
export const SPEEDTEST_SLOT_GROUP_PREFIX = 'verge-speedtest-slot-'

export const isSpeedtestSlotGroupName = (name: string): boolean =>
  name.startsWith(SPEEDTEST_SLOT_GROUP_PREFIX)

/** 内置测速源预设:选中即把对应 URL 写入配置;仍允许“自定义”手填。 */
export interface SpeedtestUrlPreset {
  id: string
  /** i18n 键,展示时按当前语言取文案。 */
  labelKey: string
  url: string
  /** 推荐优先可用:真实订阅节点实测稳定,列表置顶并标注“推荐”。 */
  recommended?: boolean
}

/** 内置源全部保留:实测失败可能来自节点线路或地区网络,不能据此判定源失效。
 *  推荐位只标记真实订阅节点实测稳定、大文件且无风控的 Google 与 OVH;其余为备选,
 *  Cloudflare 把 bytes 收敛到 50MB(200MB 会直接 403)。 */
export const SPEEDTEST_URL_PRESETS: readonly SpeedtestUrlPreset[] = [
  {
    id: 'google',
    labelKey: 'settings.components.verge.speedtest.urlPresets.google',
    url: DEFAULT_SPEEDTEST_URL,
    recommended: true,
  },
  {
    id: 'ovh',
    labelKey: 'settings.components.verge.speedtest.urlPresets.ovh',
    url: 'https://proof.ovh.net/files/100Mb.dat',
    recommended: true,
  },
  {
    id: 'cloudflare',
    labelKey: 'settings.components.verge.speedtest.urlPresets.cloudflare',
    // __down 的 bytes 上限约 50MB,100MB/200MB 会直接 403。
    url: 'https://speed.cloudflare.com/__down?bytes=50000000',
  },
  {
    id: 'hetzner',
    labelKey: 'settings.components.verge.speedtest.urlPresets.hetzner',
    // speed.hetzner.de 已停止解析,改用官方新域名。
    url: 'https://ash-speed.hetzner.com/100MB.bin',
  },
  {
    id: 'cachefly',
    labelKey: 'settings.components.verge.speedtest.urlPresets.cachefly',
    url: 'https://cachefly.cachefly.net/100mb.test',
  },
  {
    id: 'tele2',
    labelKey: 'settings.components.verge.speedtest.urlPresets.tele2',
    url: 'https://speedtest.tele2.net/100MB.zip',
  },
] as const

/** 展示顺序:推荐项按标志置顶,其余保持声明顺序;不再手工维护第二份顺序。 */
export const SPEEDTEST_URL_PRESET_OPTIONS = [
  ...SPEEDTEST_URL_PRESETS,
].sort(
  (left, right) =>
    Number(Boolean(right.recommended)) - Number(Boolean(left.recommended)),
)

/** 测速时长允许范围(秒):下限保证有数据可算,上限限制整组测速的流量消耗。
 *  后端 src-tauri/src/feat/speedtest.rs 持有同一份界限做服务端校验,两处需同步修改。 */
export const MIN_SPEEDTEST_DURATION_SECS = 1
export const MAX_SPEEDTEST_DURATION_SECS = 30

/** 夹取测速时长到允许区间:设置输入框即时归一与配置解析共用。 */
export const clampSpeedtestDurationSecs = (secs: number): number =>
  Math.min(
    MAX_SPEEDTEST_DURATION_SECS,
    Math.max(MIN_SPEEDTEST_DURATION_SECS, secs),
  )

/** 解析测速 URL:空白视为未配置,回落内置默认。 */
export const resolveSpeedtestUrl = (configured?: string | null): string => {
  const trimmed = configured?.trim()
  return trimmed ? trimmed : DEFAULT_SPEEDTEST_URL
}

/** 解析测速时长(秒):非整数或超范围回落内置默认,夹在允许区间内。 */
export const resolveSpeedtestDurationSecs = (
  configured?: number | null,
): number => {
  if (
    configured == null ||
    !Number.isFinite(configured) ||
    !Number.isInteger(configured)
  ) {
    return DEFAULT_SPEEDTEST_WINDOW_SECS
  }
  return clampSpeedtestDurationSecs(configured)
}

/** 测速流量上限合法区间(MB):0 表示不限,1–1024 为有效上限。
 *  后端 src-tauri/src/feat/speedtest.rs 持有同一份界限做服务端校验,两处需同步修改。
 *  仅模块内使用不导出:界限随解析函数生效,外部无消费方。 */
const MIN_SPEEDTEST_MAX_MB = 1
export const MAX_SPEEDTEST_MAX_MB = 1024

const BYTES_PER_MB = 1024 * 1024

/** 两解析函数共用的合法性判断:未配置、非整数或低于下限即非法;
 *  越上界的语义两函数不同(MB 夹到上界、字节不限),由各自函数处理。 */
const isValidMaxMb = (configured?: number | null): configured is number =>
  configured != null &&
  Number.isInteger(configured) &&
  configured >= MIN_SPEEDTEST_MAX_MB

/** 解析测速流量上限为展示/保存值(MB):未配置、负数、非整数归 0(不限),
 *  越界夹到上界。设置条目的展示与输入即时归一共用;与时长不同,0 是合法输入。 */
export const resolveSpeedtestMaxMb = (configured?: number | null): number => {
  if (!isValidMaxMb(configured)) {
    return 0
  }
  return Math.min(MAX_SPEEDTEST_MAX_MB, configured)
}

/** 解析测速流量上限(MB 配置)为按字节传入后端的参数:0/未配置/非法(负数、
 *  非整数、越界)一律不限(返回 undefined,不传参数),合法值由 MB 换算为字节。
 *  语义与后端 normalize_max_bytes 一致:非法输入自动归一,坏配置不悄悄生效。 */
export const resolveSpeedtestMaxBytes = (
  configured?: number | null,
): number | undefined => {
  if (!isValidMaxMb(configured) || configured > MAX_SPEEDTEST_MAX_MB) {
    return undefined
  }
  return configured * BYTES_PER_MB
}

/** 一次测速的三要素:下载 URL、时长窗口(秒)、流量上限(字节,undefined=不限)。
 *  单项测速与整组测速共用同一解析入口,避免设置解析在两处各写一遍。 */
export interface SpeedtestOptions {
  url: string
  durationSecs: number
  maxBytes: number | undefined
  /** 并发数(1–8);1 表示逐个测速,未配置默认 4。 */
  concurrency: number
}

/** 从 verge 设置解析测速三要素;未配置项各自落到内置默认(单项/整组一致)。 */
export const resolveSpeedtestOptions = (verge?: {
  default_speedtest_url?: string | null
  default_speedtest_duration?: number | null
  default_speedtest_max_mb?: number | null
  default_speedtest_concurrency?: number | null
}): SpeedtestOptions => ({
  url: resolveSpeedtestUrl(verge?.default_speedtest_url),
  durationSecs: resolveSpeedtestDurationSecs(verge?.default_speedtest_duration),
  maxBytes: resolveSpeedtestMaxBytes(verge?.default_speedtest_max_mb),
  concurrency: resolveSpeedtestConcurrency(
    verge?.default_speedtest_concurrency,
  ),
})
