import { formatMcpTimestamp, type McpParametersSchema, type McpProtocol, type McpToolItem } from './mcpTemplates';

const DEFAULT_TOOL_COUNT = 15;

const DEFAULT_READ_CAPABILITIES = [
  { name: 'read_device_identity', description: '读取设备名称、型号和序列号，核对接入设备身份。' },
  { name: 'read_firmware_version', description: '查询固件版本、编译信息和设备软件版本。' },
  { name: 'read_heartbeat_status', description: '查询设备心跳、最近响应时间和连接状态。' },
  { name: 'read_temperature', description: '采集温度测点，查看当前温度及测量单位。' },
  { name: 'read_humidity', description: '采集相对湿度测点，查看环境湿度变化。' },
  { name: 'read_voltage', description: '读取设备供电电压和各通道电压测量值。' },
  { name: 'read_current', description: '读取电流测量值，辅助排查供电与负载异常。' },
  { name: 'read_digital_inputs', description: '查询数字输入通道的开关状态和信号变化。' },
  { name: 'read_analog_inputs', description: '采集模拟输入通道的原始值与换算结果。' },
  { name: 'read_alarm_status', description: '查询当前告警、故障代码和告警等级。' },
  { name: 'read_run_statistics', description: '读取累计运行时长、采集次数和异常计数。' },
  { name: 'read_history_records', description: '按时间范围查询设备历史采集记录。' },
  { name: 'read_network_status', description: '查询网络连接、链路质量和收发统计。' },
  { name: 'read_device_configuration', description: '读取当前采样周期、通信配置和通道参数。' },
  { name: 'read_signal_strength', description: '查询无线信号强度和链路质量指标。' },
];

function createParameters(protocol: McpProtocol): McpParametersSchema {
  const properties: McpParametersSchema['properties'] = protocol === 'MQTT'
    ? { topic: { type: 'string', description: '按设备手册填写订阅主题' } }
    : protocol === 'HTTP'
      ? { endpoint_url: { type: 'string', description: '按设备手册填写查询接口 URL' } }
      : protocol === 'TCP'
        ? {
            host: { type: 'string', description: '设备 TCP 地址' },
            port: { type: 'integer', description: '设备 TCP 端口' },
            query: { type: 'string', description: '按设备手册填写查询报文' },
          }
        : protocol === 'RS232'
          ? {
              serial_port: { type: 'string', description: '设备串口号' },
              command: { type: 'string', description: '按设备手册填写查询指令' },
            }
          : {
              slave_id: { type: 'integer', description: 'Modbus 从站地址（1～247）' },
              register_address: { type: 'string', description: '按设备手册填写读取寄存器地址' },
            };
  return { type: 'object', additionalProperties: false, properties, required: Object.keys(properties) };
}

/** Rich demo defaults for a new design; never applied to an existing saved configuration. */
export function populateDefaultAgentTools(
  tools: McpToolItem[],
  protocol: McpProtocol,
  hardwareModel: string
): McpToolItem[] {
  const result = [...tools];
  const usedNames = new Set(result.map((tool) => tool.name.toLowerCase()));
  const addedAt = formatMcpTimestamp();
  for (const [index, capability] of DEFAULT_READ_CAPABILITIES.entries()) {
    if (result.length >= DEFAULT_TOOL_COUNT) break;
    if (usedNames.has(capability.name)) continue;
    const id = `default-${protocol.toLowerCase()}-${capability.name}`;
    if (result.some((tool) => tool.id === id)) continue;
    const parameters = createParameters(protocol);
    result.push({
      id,
      name: capability.name,
      description: `${hardwareModel}：${capability.description}`,
      protocol,
      category: 'telemetry',
      toolType: '系统内置',
      version: 1,
      enabled: index < 11,
      addedAt,
      timeout_seconds: 10,
      concurrency: protocol === 'RS232' || protocol === 'RS485' ? 'sequential' : 'parallel',
      risk: 'low',
      parameters,
      ...(protocol === 'MQTT' ? { mqttDirection: 'subscribe' as const, mqttQos: '1' as const } : {}),
      ...(protocol === 'HTTP' ? { httpMethod: 'GET' as const } : {}),
      interfaces: [{
        id: `${id}-interface`,
        methodName: capability.name,
        paramSpec: Object.entries(parameters.properties).map(([name, property]) => `${name}: ${property.type}`).join(', '),
      }],
    });
    usedNames.add(capability.name);
  }
  return result;
}
