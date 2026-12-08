# 小毕错题本 Windows x64 一键部署包

在 64 位 Windows 上使用 Node.js 24、Python 3.12 或更高版本及系统自带的 .NET Framework C# 编译器。下载 [Node.js 24.22.3 Windows x64 ZIP](https://nodejs.org/dist/v24.22.3/node-v24.22.3-win-x64.zip)，打包脚本会核对 SHA-256。

在仓库根目录运行以下命令，将最后一行的路径换成刚下载的 ZIP 的位置。

```powershell
npm ci --registry=https://registry.npmjs.org
node scripts/package/build.mjs bundle --version 2026.12.8-1
python packaging/xiaobi-windows/build.py --node-zip C:\Downloads\node-v24.22.3-win-x64.zip
```

生成的 `dist/xiaobi-windows/Xiaobi-Notebook-Windows-x64.exe` 可拷贝到其他 64 位 Windows 电脑。双击启动，浏览器会打开本机错题本。首次部署需创建本机管理员。个人数据库和配置保存在 `%LOCALAPPDATA%\XiaobiNotebook\data`。再次运行新版部署包会使用已有题库。
