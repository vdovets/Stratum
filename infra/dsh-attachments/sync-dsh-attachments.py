#!/usr/bin/env python3
"""Зеркало вложений DSH в /workspace/.dsh-attachments (только чтение исходников).

files/  — загруженные файлы с исходными именами (files/<xx>/<hash>/<name>)
media/  — content-addressed объекты (картинки/PDF/…), расширение по magic
Запускается systemd-таймером на хосте stratum; можно запускать вручную.
"""
from __future__ import annotations

import json
import os
import shutil
import sys
import tempfile
import time
from pathlib import Path

SRC = Path(os.environ.get("DSH_ATTACHMENTS_SRC", "/opt/stacks/dsh/home/attachments/v1"))
DST = Path(os.environ.get("DSH_ATTACHMENTS_DST", "/srv/stratum/volume/.dsh-attachments"))


def magic_ext(head: bytes) -> str:
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if head.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if head.startswith((b"GIF87a", b"GIF89a")):
        return ".gif"
    if head.startswith(b"RIFF") and head[8:12] == b"WEBP":
        return ".webp"
    if head.startswith(b"%PDF"):
        return ".pdf"
    if head.startswith(b"PK\x03\x04"):
        return ".zip"
    if head.startswith(b"\x1f\x8b"):
        return ".gz"
    if head.startswith(b"\x1f\x9d"):
        return ".z"
    stripped = head.lstrip()
    if stripped.startswith(b"{") or stripped.startswith(b"["):
        return ".json"
    if head.startswith(b"<?xml") or head.startswith(b"<svg"):
        return ".xml"
    if all((32 <= b < 127) or b in (9, 10, 13) for b in head[:128]):
        return ".txt"
    return ".bin"


def ensure_dir(path: Path) -> None:
    path.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(path, 0o755)
    except OSError:
        pass


def copy_file(src: Path, dst: Path) -> bool:
    try:
        if dst.exists() and dst.stat().st_size == src.stat().st_size:
            return False
    except OSError:
        pass
    ensure_dir(dst.parent)
    fd, tmp = tempfile.mkstemp(prefix=".sync-", dir=str(dst.parent))
    os.close(fd)
    try:
        shutil.copyfile(src, tmp)
        os.chmod(tmp, 0o644)
        os.replace(tmp, dst)
        return True
    finally:
        try:
            if os.path.exists(tmp):
                os.unlink(tmp)
        except OSError:
            pass


def sync_files() -> tuple[int, int]:
    copied = seen = 0
    root = SRC / "files"
    if not root.is_dir():
        return copied, seen
    for dirpath, _dirnames, filenames in os.walk(root):
        for name in filenames:
            if name.startswith(".sync-"):
                continue
            src = Path(dirpath) / name
            rel = src.relative_to(root)
            dst = DST / "files" / rel
            seen += 1
            if copy_file(src, dst):
                copied += 1
    ensure_dir(DST / "files")
    return copied, seen


def sync_media() -> tuple[int, int]:
    copied = seen = 0
    root = SRC / "objects"
    if not root.is_dir():
        return copied, seen
    for prefix_dir in root.iterdir():
        if not prefix_dir.is_dir() or prefix_dir.name.startswith("."):
            continue
        for src in prefix_dir.iterdir():
            if not src.is_file() or src.name.startswith("."):
                continue
            seen += 1
            out_dir = DST / "media" / prefix_dir.name
            existing = list(out_dir.glob(f"{src.name}.*")) if out_dir.is_dir() else []
            if existing:
                continue
            try:
                with src.open("rb") as fh:
                    head = fh.read(256)
                ext = magic_ext(head)
                dst = out_dir / f"{src.name}{ext}"
                if copy_file(src, dst):
                    copied += 1
            except OSError as exc:
                print(f"skip {src}: {exc}", file=sys.stderr)
    ensure_dir(DST / "media")
    return copied, seen


def main() -> int:
    if not SRC.is_dir():
        print(f"attachments source missing: {SRC}")
        return 0
    ensure_dir(DST)
    fc, fs = sync_files()
    mc, ms = sync_media()
    readme = (
        "# Вложения DSH (зеркало)\n\n"
        "Обновляется автоматически на хосте stratum (systemd-таймер).\n\n"
        "- `files/` — загруженные файлы с исходными именами: `files/<xx>/<hash>/<имя>`.\n"
        "- `media/` — объекты вложений (картинки, PDF, тексты) с расширением по содержимому: `media/<xx>/<hash>.<ext>`.\n\n"
        "Это **копии**, а не исходный стор DSH: изменения здесь не меняют вложение DSH.\n"
        "Исходники: `/root/.dsh/attachments` в DSH; в VS Code папка видна как `.dsh-attachments`.\n"
    )
    (DST / "README.md").write_text(readme, encoding="utf-8")
    os.chmod(DST / "README.md", 0o644)
    (DST / "index.json").write_text(json.dumps({
        "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "source": str(SRC),
        "files": {"seen": fs, "copied": fc},
        "media": {"seen": ms, "copied": mc},
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.chmod(DST / "index.json", 0o644)
    if fc or mc:
        print(f"dsh-attachments: files {fc}/{fs}, media {mc}/{ms}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
