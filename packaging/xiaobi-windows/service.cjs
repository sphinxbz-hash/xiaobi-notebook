// Start the bundled server without requiring a console or a machine-wide Node installation.
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const [data, port] = process.argv.slice(2);
const logDir = path.join(data, "logs");
fs.mkdirSync(logDir, { recursive: true });
const log = path.join(logDir, "xiaobi-server.log");
if (fs.existsSync(log) && fs.statSync(log).size > 4 * 1024 * 1024)
    fs.renameSync(log, log + ".previous");
const fd = fs.openSync(log, "a");
const server = spawn(process.execPath, [
    path.join(__dirname, "server", "node_modules", "wrong-notebook", "bin", "wrong-notebook.js"),
    "--host", "127.0.0.1", "--port", port, "--data-dir", data
], {
    cwd: __dirname, detached: true, windowsHide: true, stdio: ["ignore", fd, fd],
    env: { ...process.env, TELEMETRY_DISABLED: "true", NEXT_TELEMETRY_DISABLED: "1",
        CHECKPOINT_DISABLE: "1", NEXTAUTH_URL: "http://127.0.0.1:" + port }
});
fs.closeSync(fd);
server.on("error", error => { console.error(error.message); process.exitCode = 1; });
server.once("spawn", () => { process.stdout.write(String(server.pid)); server.unref(); });

