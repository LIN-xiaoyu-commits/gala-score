import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from './config.js';
import { openDatabase } from './db.js';
import { createApp } from './app.js';

function lanAddresses() {
  const addresses = [];
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) addresses.push(entry.address);
    }
  }
  return [...new Set(addresses)];
}

let config;
try {
  config = loadConfig();
} catch (error) {
  console.error(`启动失败: ${error.message}`);
  process.exit(1);
}

const db = openDatabase(config.databasePath, { programs: config.programs });
const app = createApp({ db, config });

const server = app.listen(config.port, config.host, () => {
  const local = `http://localhost:${config.port}`;
  const hasClient = fs.existsSync(path.join(config.clientDist, 'index.html'));
  console.log('');
  console.log(`  ${config.event.name} · 节目评分`);
  console.log(`  本地预览      ${local}`);
  console.log(`  观众入口      ${local}/`);
  console.log(`  主持人控台    ${local}/host`);
  console.log(`  舞台大屏      ${local}/stage`);
  console.log(`  最终结果      ${local}/results`);
  if (!hasClient) {
    console.log('  前端尚未构建，请另开终端运行 npm run dev，或执行 npm run build 后再启动。');
  }
  if (config.publicUrl) {
    console.log(`  二维码地址    ${config.publicUrl}/`);
  } else {
    const lan = lanAddresses().map((address) => `http://${address}:${config.port}`);
    console.log('  二维码地址    使用打开大屏时的当前域名；手机扫码请通过公网域名或局域网地址访问。');
    if (lan.length > 0) {
      console.log(`  同一 Wi-Fi 测试  ${lan.join('  ')}`);
      console.log('               想让二维码指向局域网地址，请在 .env 设置 PUBLIC_URL。');
    }
  }
  console.log(`  数据文件      ${config.databasePath}`);
  console.log('');
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`端口 ${config.port} 已被占用，请修改 .env 中的 PORT 后重试。`);
  } else {
    console.error('服务器启动失败：', error);
  }
  db.close();
  process.exit(1);
});

let closing = false;
function shutdown(signal) {
  if (closing) return;
  closing = true;
  console.log(`\n收到 ${signal}，正在关闭服务。`);
  server.close(() => {
    try {
      db.close();
    } catch {
      // ignore
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
