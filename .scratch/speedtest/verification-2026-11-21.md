# 测速订阅实测记录(2026-11-21)

目的:验证下载测速的槽通道、GLOBAL 兜底通道与内置测速源在真实订阅节点上的行为。记录可照此复跑。

## 订阅

`https://aa.mibei77.com/202611/1121Clashqdr.yaml`

- HTTP 200,约 62 KB。
- 解析出 75 个节点:ss 15、vless 56、vmess 3、trojan 1;10 个分组(9 select、1 url-test),无 proxy-providers。

## 方法

不触碰正在运行的客户端,单独生成配置并启动隔离内核:

1. 下载订阅,保留其 `proxies`;自建 8 个 `verge-speedtest-slot-N` 隐藏 select 组与 `include-all`。
2. 配置 `mode: global`、`external-controller: 127.0.0.1:19090`,并注入与应用一致的 listener:
   - `verge-speedtest`(19666,`proxy: GLOBAL`);
   - `verge-speedtest-slot-0..7`(19700–19707,`proxy` 同名槽组)。
3. 启动 `target/debug/verge-mihomo.exe -d <临时目录> -f <config.yaml>`。
4. 每个节点执行 `PUT /proxies/verge-speedtest-slot-N {"name": "<节点>"}`,再 `curl -x http://127.0.0.1:1970N` 下载 Google DMG。
5. 记录 HTTP 状态、字节数、TTFB;并检查 GLOBAL 前后仍是 `DIRECT`。GLOBAL 兜底通道单独测一次并恢复原选择。

## 结果

| 节点 | 槽绑定 | Google 下载 |
| --- | --- | --- |
| 西班牙 | 成功 | 200,405,618 B,TTFB 2.14s |
| 尼日利亚 | 成功 | 200,593,026 B,TTFB 4.65s |
| 荷兰 | 成功 | 200,422,154 B,TTFB 1.42s |
| 法国 | 成功 | 200,86,249 B,TTFB 11.42s |
| 加拿大 | 成功 | 0 B,TTFB 5s 后无数据 |

- 每个槽的选择结果与请求节点一致。
- 槽测试前后 GLOBAL 均为 `DIRECT`,未切走用户选择。
- GLOBAL 兜底通道:同一节点 200,1,425,408 B,TTFB 2.4s;测后恢复 `DIRECT`。
- 法国/加拿大节点 TTFB 超过默认 5s 窗口或不可达,应用会按失败/超时处理,属节点质量。

## 测速源对照(经订阅节点)

| 源 | 西班牙节点 | 荷兰节点 |
| --- | --- | --- |
| Google DMG | 200 | 200 |
| OVH 100MB | 200 | 200 |
| Cloudflare 50MB | 429 | 超时 |
| 清华 Ubuntu ISO | 200 | 超时 |
| 中科大 Ubuntu ISO | 200(慢) | 超时 |

结论:Google/OVH 标为推荐优先;其余预设保留为备选,失败可能来自节点线路或地区网络。Cloudflare 200MB 直连即 403,预设改用 50MB。

## 限制

- 本记录使用 curl 经同一 listener/槽设计验证通道,不是应用 UI 点击;数值含连接与 TTFB,不能与应用内"响应头后计时"的读数直接比较。
- 临时内核与配置测试后已停止、清理。
