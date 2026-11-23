import type { McpToolItem } from './mcpTemplates';

type PresentableAgentTool = McpToolItem & { displayName?: string; englishName?: string };

const DEFAULT_TOOL_DISPLAY_NAMES: Record<string, string> = {
  read_holding_registers: '读取保持寄存器',
  modbus_reset_channel: '复位设备通道',
  mqtt_telemetry_subscribe: '订阅设备遥测数据',
  mqtt_publish_message: '发布设备控制消息',
  http_get_device_status: '查询设备运行状态',
  tcp_realtime_frame_query: '查询实时工况报文',
  websocket_stream_subscribe: '订阅实时数据流',
  device_ota_check_update: '检查固件更新',
  rs232_at_info_query: '查询串口设备信息',
  canbus_frame_diagnostics: '诊断 CAN 总线报文',
  subscribe_telemetry: '订阅遥测数据',
  publish_control_cmd: '下发设备控制指令',
  subscribe_alarm_events: '订阅设备告警',
  write_single_register: '写入单个寄存器',
  write_single_coil: '控制设备线圈',
  write_station_config: '配置从站通信参数',
  send_at_query: '查询串口设备信息',
  set_serial_params: '设置串口通信参数',
  read_device_identity: '读取设备身份信息',
  read_firmware_version: '读取固件版本',
  read_heartbeat_status: '查询设备心跳状态',
  read_temperature: '读取温度',
  read_humidity: '读取湿度',
  read_voltage: '读取电压',
  read_current: '读取电流',
  read_digital_inputs: '读取数字量输入',
  read_analog_inputs: '读取模拟量输入',
  read_alarm_status: '查询设备告警状态',
  read_run_statistics: '读取运行统计',
  read_history_records: '读取历史记录',
  read_network_status: '查询网络状态',
  read_device_configuration: '读取设备配置',
  read_signal_strength: '读取信号强度',
};

const containsChinese = (value: string) => /[\u3400-\u9fff]/.test(value);

export function getAgentToolDisplayName(tool: McpToolItem): string {
  const extended = tool as PresentableAgentTool;
  if (extended.displayName?.trim()) return extended.displayName.trim();
  const name = tool.name.trim();
  if (containsChinese(name)) return name;
  const mapped = DEFAULT_TOOL_DISPLAY_NAMES[name.toLowerCase()];
  if (mapped) return mapped;
  const description = tool.description?.trim();
  if (description && containsChinese(description)) {
    const summary = description.split(/[，。；;\n]/)[0].trim();
    return summary.length > 24 ? `${summary.slice(0, 24)}…` : summary;
  }
  return name || '未命名工具';
}

export function getAgentToolEnglishName(tool: McpToolItem): string {
  const extended = tool as PresentableAgentTool;
  const explicit = extended.englishName?.trim();
  if (explicit && !containsChinese(explicit)) return explicit;
  const name = tool.name.trim();
  if (name && !containsChinese(name)) return name;
  const methodName = tool.interfaces?.[0]?.methodName?.trim();
  return methodName && !containsChinese(methodName) ? methodName : '—';
}
