"""从干净的 dist/bundle 和官方 Node.js 压缩包生成 x64 自解压部署包。"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import zipfile

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parents[1]
BUNDLE = ROOT / "dist/bundle"
NODE = "node-v24.22.3-win-x64"
NODE_SHA = "e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f"
APP = "server/node_modules/wrong-notebook"


def digest(file):
    with file.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def compile_launcher(dest, *extra):
    csc = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    subprocess.run([str(csc), "/nologo", "/target:winexe", "/platform:x64", "/optimize+",
                    "/codepage:65001", "/out:" + str(dest), "/win32icon:" + str(ROOT / "src/app/favicon.ico"),
                    "/reference:System.Windows.Forms.dll,System.Drawing.dll,System.IO.Compression.dll,Microsoft.CSharp.dll",
                    *extra, str(TOOLS / "Xiaobi.cs")], check=True)


def add_bundle(archive):
    seed = BUNDLE / "prisma/seed.db"
    with sqlite3.connect(seed.resolve().as_uri() + "?mode=ro", uri=True) as db:
        for table in ("User", "ErrorItem", "ExamPaper", "Subject"):
            if db.execute("SELECT count(*) FROM " + table).fetchone()[0]:
                raise ValueError("预置数据库包含用户记录")
    # Next 和 Prisma 的构建元数据写有绝对目录；目标电脑通过部署目录定位文件。
    paths = {str(ROOT), ROOT.as_posix(), json.dumps(str(ROOT), ensure_ascii=False)[1:-1]}
    for file in sorted(BUNDLE.rglob("*")):
        # Prisma 下载缓存不参与运行，缓存键会令 Windows 用户目录下的路径过长。
        if ".cache" in file.relative_to(BUNDLE).parts:
            continue
        if file.is_symlink() or file.is_junction():
            raise ValueError("部署包中存在链接：" + file.name)
        if not file.is_file():
            continue
        relative = file.relative_to(BUNDLE).as_posix()
        if (file.name.startswith(".env") or file.name in {"app-config.json", "setup-token", ".nextauth_secret", ".npmrc"}
                or file.suffix.lower() in {".pem", ".key", ".log", ".sqlite", ".db-wal", ".db-shm"}
                or (file.suffix == ".db" and file != seed)):
            raise ValueError("部署包中存在非分发文件：" + relative)
        name = APP + "/" + relative
        if file.suffix in {".js", ".json", ".map", ".cjs", ".mjs"}:
            data = file.read_bytes()
            for path in sorted(paths, key=len, reverse=True):
                data = data.replace(path.encode("utf8"), b".")
            archive.writestr(name, data)
        else:
            archive.write(file, name)
    archive.write(ROOT / "packaging/npm/bin/wrong-notebook.js", APP + "/bin/wrong-notebook.js")


def build(node_zip, output):
    if digest(node_zip) != NODE_SHA:
        raise ValueError("Node.js 压缩包版本或 SHA-256 不匹配")
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="xiaobi-build-") as tmp:
        stage = Path(tmp)
        launcher = stage / "小毕错题本.exe"
        compile_launcher(launcher)
        payload = stage / "payload.zip"
        with zipfile.ZipFile(payload, "w", zipfile.ZIP_DEFLATED, compresslevel=5) as archive:
            with zipfile.ZipFile(node_zip) as node:
                for name in ("node.exe", "LICENSE"):
                    archive.writestr("node/" + name, node.read(NODE + "/" + name))
            archive.write(launcher, launcher.name)
            for name in ("service.cjs", "来源和许可.txt"):
                archive.write(TOOLS / name, name)
            add_bundle(archive)
        marker = stage / "Build.cs"
        marker.write_text('static class Build { public const string Id = "r2-' + digest(payload)[:16] + '"; }')
        installer = output / "Xiaobi-Notebook-Windows-x64.exe"
        compile_launcher(installer, "/define:INSTALLER", "/resource:" + str(payload) + ",payload.zip", str(marker))
        print(installer, digest(installer), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--node-zip", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=ROOT / "dist/xiaobi-windows")
    args = parser.parse_args()
    build(args.node_zip, args.output)
