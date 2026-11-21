use super::{CmdResult, CommandFailure, WithErrorCode as _};
use crate::feat;

/// 单节点下载测速:后端完成「切换 GLOBAL → 限时下载 → 恢复 GLOBAL」全过程。
///
/// url 与测速时长由前端传入(03 号工单接入设置后来自 verge 配置);maxBytes 为
/// 可选的测速流量上限(参数按字节传),未传或 0 不限,达到上限提前结束并按实际数据计速。
/// 下载错误/HTTP 非 2xx/窗口内 0 字节返回明确错误,由前端落入失败态;
/// 前端另有兜底超时,命令迟迟未返回时落入超时态。
#[tauri::command]
#[specta::specta]
pub async fn speedtest_node(
    name: String,
    url: String,
    duration_secs: u64,
    max_bytes: Option<f64>,
) -> CmdResult<feat::SpeedTestResult> {
    feat::speedtest_node(name, url, duration_secs, max_bytes)
        .await
        .with_error_code("SPEEDTEST_FAILED")
}

/// 读取并行测速槽的端口表(下标即槽号,None 表示未注入);前端据此决定并行度。
#[tauri::command]
#[specta::specta]
pub async fn speedtest_slot_ports() -> CmdResult<Vec<Option<u16>>> {
    feat::speedtest_slot_ports_runtime()
        .await
        .with_error_code("SPEEDTEST_FAILED")
}

/// 经指定测速槽测单节点:后端把节点绑到槽组并从该槽端口下载,不触碰 GLOBAL。
#[tauri::command]
#[specta::specta]
pub async fn speedtest_node_via_slot(
    slot: u16,
    name: String,
    url: String,
    duration_secs: u64,
    max_bytes: Option<f64>,
) -> CmdResult<feat::SpeedTestResult> {
    match feat::speedtest_node_via_slot(slot, name, url, duration_secs, max_bytes).await {
        Ok(result) => Ok(result),
        // 通道不可用与测速失败分开:前者可回退 GLOBAL 通道重测,后者重测只会多耗流量。
        Err(err) if err.downcast_ref::<feat::SpeedtestChannelUnavailable>().is_some() => {
            Err(CommandFailure::coded("SPEEDTEST_CHANNEL_UNAVAILABLE", err))
        }
        Err(err) => Err(CommandFailure::coded("SPEEDTEST_FAILED", err)),
    }
}
