// 将唯一矢量母版 assets/icon-master.svg 以 1:1 像素透明渲染成 1024 PNG。
// 用 Electron 自带 Chromium 渲染，确保 Windows 上的中文字体、渐变与圆角一致。
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

app.commandLine.appendSwitch('force-device-scale-factor', '1');

app.whenReady().then(async () => {
  const root = path.resolve(__dirname, '..');
  const source = path.join(root, 'assets', 'icon-master.svg');
  const target = path.join(root, 'assets', 'icon.png');
  const window = new BrowserWindow({
    width: 1024,
    height: 1024,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    webPreferences: { offscreen: true }
  });
  await window.loadFile(source);
  await new Promise((resolve) => setTimeout(resolve, 400));
  const image = await window.webContents.capturePage({ x: 0, y: 0, width: 1024, height: 1024 });
  fs.writeFileSync(target, image.toPNG());
  const size = image.getSize();
  console.log(`icon-master.svg → icon.png ${size.width}×${size.height}`);
  app.exit(size.width === 1024 && size.height === 1024 ? 0 : 1);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
