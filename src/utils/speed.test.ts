import { describe, expect, test } from 'vitest'

import {
  DEFAULT_SPEEDTEST_WINDOW_SECS,
  DEFAULT_SPEEDTEST_URL,
  MAX_SPEEDTEST_DURATION_SECS,
  MAX_SPEEDTEST_MAX_MB,
  MIN_SPEEDTEST_DURATION_SECS,
  SPEEDTEST_URL_PRESET_OPTIONS,
  SPEEDTEST_URL_PRESETS,
  SPEED_TESTING,
  SPEED_TIMEOUT,
  clampSpeedtestDurationSecs,
  compareBySpeed,
  classifySpeed,
  formatSpeed,
  formatSpeedColor,
  resolveSpeedtestDurationSecs,
  resolveSpeedtestMaxBytes,
  resolveSpeedtestMaxMb,
  resolveSpeedtestUrl,
  speedtestCommandBudgetMs,
} from './speed'

describe('classifySpeed', () => {
  test('语义归一与延迟状态机一致', () => {
    expect(classifySpeed(SPEED_TESTING)).toBe('testing')
    expect(classifySpeed(SPEED_TIMEOUT)).toBe('timeout')
    expect(classifySpeed(-1)).toBe('untested')
    expect(classifySpeed(Number.NaN)).toBe('untested')
    expect(classifySpeed(0)).toBe('failed')
    expect(classifySpeed(1024)).toBe('measured')
  })
})

describe('formatSpeed', () => {
  test('KB/s 取整数', () => {
    expect(formatSpeed(100 * 1024)).toBe('100 KB/s')
    expect(formatSpeed(100 * 1024 + 512)).toBe('101 KB/s')
  })

  test('MB/s 一位小数', () => {
    expect(formatSpeed(1024 * 1024)).toBe('1.0 MB/s')
    expect(formatSpeed(2.56 * 1024 * 1024)).toBe('2.6 MB/s')
  })

  test('状态文本', () => {
    expect(formatSpeed(SPEED_TESTING)).toBe('testing')
    expect(formatSpeed(SPEED_TIMEOUT)).toBe('Timeout')
    expect(formatSpeed(-1)).toBe('-')
    expect(formatSpeed(0)).toBe('Failed')
  })
})

describe('formatSpeedColor', () => {
  test('超时/失败红色,结果按量级分色', () => {
    expect(formatSpeedColor(0)).toBe('error.main')
    expect(formatSpeedColor(SPEED_TIMEOUT)).toBe('error.main')
    expect(formatSpeedColor(100 * 1024)).toBe('warning.main')
    expect(formatSpeedColor(2 * 1024 * 1024)).toBe('primary.main')
    expect(formatSpeedColor(8 * 1024 * 1024)).toBe('success.main')
    expect(formatSpeedColor(-1)).toBe('')
    expect(formatSpeedColor(SPEED_TESTING)).toBe('')
  })
})

describe('compareBySpeed', () => {
  test('有结果降序,越大越前', () => {
    expect(compareBySpeed(3 * 1024 * 1024, 1024 * 1024)).toBeLessThan(0)
    expect(compareBySpeed(1024 * 1024, 3 * 1024 * 1024)).toBeGreaterThan(0)
    expect(compareBySpeed(1024 * 1024, 1024 * 1024)).toBe(0)
  })

  test('非测量结果按 超时 > 失败 > 测量中 > 未测试 排后,彼此不分先后', () => {
    expect(compareBySpeed(1024, 0)).toBeLessThan(0)
    expect(compareBySpeed(1024, SPEED_TIMEOUT)).toBeLessThan(0)
    expect(compareBySpeed(SPEED_TIMEOUT, 0)).toBeLessThan(0)
    expect(compareBySpeed(0, -1)).toBeLessThan(0)
    expect(compareBySpeed(-1, SPEED_TESTING)).toBeGreaterThan(0)
    // 测量中排在失败之后(与延迟 rank 同序)。
    expect(compareBySpeed(SPEED_TESTING, 0)).toBeGreaterThan(0)
    expect(compareBySpeed(0, 0)).toBe(0)
    expect(compareBySpeed(SPEED_TIMEOUT, SPEED_TIMEOUT)).toBe(0)
  })
})

describe('clampSpeedtestDurationSecs', () => {
  test('区间内原样返回,越界夹到边界', () => {
    expect(clampSpeedtestDurationSecs(5)).toBe(5)
    expect(clampSpeedtestDurationSecs(0)).toBe(MIN_SPEEDTEST_DURATION_SECS)
    expect(clampSpeedtestDurationSecs(120)).toBe(MAX_SPEEDTEST_DURATION_SECS)
  })
})

describe('默认参数', () => {
  test('默认测速 URL 与测速窗口', () => {
    expect(DEFAULT_SPEEDTEST_URL).toContain('googlechrome.dmg')
  })
})

describe('SPEEDTEST_URL_PRESETS', () => {
  test('全部内置源保留', () => {
    expect(SPEEDTEST_URL_PRESETS.map((preset) => preset.id)).toEqual([
      'google',
      'ovh',
      'cloudflare',
      'hetzner',
      'cachefly',
      'tele2',
    ])
    expect(
      SPEEDTEST_URL_PRESETS.filter((preset) => preset.recommended).map(
        (preset) => preset.id,
      ),
    ).toEqual(['google', 'ovh'])
  })

  test('展示顺序按推荐标志置顶,不依赖手工数组顺序', () => {
    expect(SPEEDTEST_URL_PRESET_OPTIONS.map((preset) => preset.id)).toEqual([
      'google',
      'ovh',
      'cloudflare',
      'hetzner',
      'cachefly',
      'tele2',
    ])
    expect(SPEEDTEST_URL_PRESET_OPTIONS.slice(0, 2).every((p) => p.recommended))
      .toBe(true)
  })

  test('URL 均为 http/https 且互不重复', () => {
    const urls = SPEEDTEST_URL_PRESETS.map((preset) => preset.url)
    for (const url of urls) {
      expect(url).toMatch(/^https?:\/\//)
    }
    expect(new Set(urls).size).toBe(urls.length)
  })
})

describe('speedtestCommandBudgetMs', () => {
  test('槽通道:两段窗口 + 一次控制器调用 + 余量', () => {
    expect(speedtestCommandBudgetMs(1, 'slot')).toBe(17_000)
    expect(speedtestCommandBudgetMs(5, 'slot')).toBe(25_000)
    expect(speedtestCommandBudgetMs(30, 'slot')).toBe(75_000)
  })

  test('GLOBAL 通道:额外覆盖读取、切换与恢复三次控制器调用', () => {
    expect(speedtestCommandBudgetMs(1, 'global')).toBe(27_000)
    expect(speedtestCommandBudgetMs(5, 'global')).toBe(35_000)
    expect(speedtestCommandBudgetMs(30, 'global')).toBe(85_000)
  })
})

describe('resolveSpeedtestUrl', () => {
  test('已配置返回去除首尾空白后的值', () => {
    expect(resolveSpeedtestUrl(' https://example.com/file ')).toBe(
      'https://example.com/file',
    )
  })

  test('空白或未配置回落内置默认', () => {
    expect(resolveSpeedtestUrl('')).toBe(DEFAULT_SPEEDTEST_URL)
    expect(resolveSpeedtestUrl('   ')).toBe(DEFAULT_SPEEDTEST_URL)
    expect(resolveSpeedtestUrl(undefined)).toBe(DEFAULT_SPEEDTEST_URL)
    expect(resolveSpeedtestUrl(null)).toBe(DEFAULT_SPEEDTEST_URL)
  })
})

describe('resolveSpeedtestDurationSecs', () => {
  test('区间内的整数原样返回', () => {
    expect(resolveSpeedtestDurationSecs(1)).toBe(1)
    expect(resolveSpeedtestDurationSecs(5)).toBe(5)
    expect(resolveSpeedtestDurationSecs(MAX_SPEEDTEST_DURATION_SECS)).toBe(
      MAX_SPEEDTEST_DURATION_SECS,
    )
  })

  test('超范围夹到区间边界', () => {
    expect(resolveSpeedtestDurationSecs(0)).toBe(MIN_SPEEDTEST_DURATION_SECS)
    expect(resolveSpeedtestDurationSecs(-3)).toBe(MIN_SPEEDTEST_DURATION_SECS)
    expect(resolveSpeedtestDurationSecs(120)).toBe(MAX_SPEEDTEST_DURATION_SECS)
  })

  test('非法值回落内置默认', () => {
    expect(resolveSpeedtestDurationSecs(Number.NaN)).toBe(
      DEFAULT_SPEEDTEST_WINDOW_SECS,
    )
    expect(resolveSpeedtestDurationSecs(2.5)).toBe(
      DEFAULT_SPEEDTEST_WINDOW_SECS,
    )
    expect(resolveSpeedtestDurationSecs(undefined)).toBe(
      DEFAULT_SPEEDTEST_WINDOW_SECS,
    )
    expect(resolveSpeedtestDurationSecs(null)).toBe(
      DEFAULT_SPEEDTEST_WINDOW_SECS,
    )
  })
})

describe('resolveSpeedtestMaxMb', () => {
  test('区间内原样返回,越界夹到上界(0 是合法输入,表示不限)', () => {
    expect(resolveSpeedtestMaxMb(0)).toBe(0)
    expect(resolveSpeedtestMaxMb(1)).toBe(1)
    expect(resolveSpeedtestMaxMb(5)).toBe(5)
    expect(resolveSpeedtestMaxMb(MAX_SPEEDTEST_MAX_MB)).toBe(
      MAX_SPEEDTEST_MAX_MB,
    )
    expect(resolveSpeedtestMaxMb(2000)).toBe(MAX_SPEEDTEST_MAX_MB)
  })

  test('负数、非整数与非有限值归 0(不限)', () => {
    expect(resolveSpeedtestMaxMb(-3)).toBe(0)
    expect(resolveSpeedtestMaxMb(2.5)).toBe(0)
    expect(resolveSpeedtestMaxMb(Number.NaN)).toBe(0)
    expect(resolveSpeedtestMaxMb(Number.POSITIVE_INFINITY)).toBe(0)
    expect(resolveSpeedtestMaxMb(undefined)).toBe(0)
    expect(resolveSpeedtestMaxMb(null)).toBe(0)
  })
})

describe('resolveSpeedtestMaxBytes', () => {
  test('合法值由 MB 换算为字节', () => {
    expect(resolveSpeedtestMaxBytes(1)).toBe(1_048_576)
    expect(resolveSpeedtestMaxBytes(1024)).toBe(1_073_741_824)
  })

  test('0、未配置、非法(负数、非整数、越界)一律不限', () => {
    expect(resolveSpeedtestMaxBytes(0)).toBeUndefined()
    expect(resolveSpeedtestMaxBytes(-1)).toBeUndefined()
    expect(resolveSpeedtestMaxBytes(2.5)).toBeUndefined()
    expect(resolveSpeedtestMaxBytes(Number.NaN)).toBeUndefined()
    expect(resolveSpeedtestMaxBytes(2000)).toBeUndefined()
    expect(resolveSpeedtestMaxBytes(undefined)).toBeUndefined()
    expect(resolveSpeedtestMaxBytes(null)).toBeUndefined()
  })
})
