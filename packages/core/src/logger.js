const log = require("./init/clientLog.js");

const logBuffer = [];

// 窗口就绪会清空原始启动队列。独立保留固定事件名，绝不记录自由文本、参数或异常堆栈。
const recent = [];
const events = [
  "初始化中", "开始加载插件", "插件功能未启用", "插件加载完成", "插件加载失败",
  "插件加载中断", "跳过异常插件", "跳过异常首屏样式", "插件缺失或无效的 manifest",
  "插件目录不存在", "插件目录创建成功", "插件目录创建失败", "正在启动客户端",
  "MCP 调试端口已开启", "主进程调试服务已启动", "主进程调试服务出错", "启动主进程调试服务失败",
  "清理主进程调试令牌失败", "保存主进程调试令牌失败", "保留客户端版本",
  "读取客户端增量版本失败", "记录客户端运行版本失败",
];

function recordEvent(message) {
  const event = events.find(name => message.startsWith(name)) || "其他事件（内容已省略）";
  const path = /(?:[a-z]:[\\/]Users|[\\/](?:home|Users))[\\/]/i.test(message) ? " [<USER>]" : "";
  recent.push(new Date().toISOString() + " " + event + path);
  if (recent.length > 100) recent.shift();
}

function getLogs() {
  return [...logBuffer];
}

function clearLogs() {
  logBuffer.length = 0;
}

// 导出日志函数
module.exports = {
  log: (...args) => {
    const message = args.map(String).join(" ");
    log.info(message);
    recordEvent(message);
    logBuffer.push(args);
  },
  getRecentEvents: () => recent.slice(),
  getLogs,
  clearLogs
};
