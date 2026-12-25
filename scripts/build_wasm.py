"""Build the selected DEGU Wasm modules and their matching web bindings."""

import argparse
from functools import cache
from pathlib import Path
import shutil
import subprocess
import sys
import time
import tomllib


ROOT = Path(__file__).resolve().parents[1]
WASM = "wasm32-unknown-unknown"


def bindgen_version():
    with (ROOT / "Cargo.lock").open("rb") as lock:
        packages = tomllib.load(lock)["package"]
    return next(package["version"] for package in packages if package["name"] == "wasm-bindgen")


@cache
def bindgen_cli():
    version = bindgen_version()
    command = shutil.which("wasm-bindgen")
    if not command and sys.platform == "win32":
        # Support the extracted Windows release without editing the user's PATH.
        local = ROOT / "target" / f"wasm-bindgen-{version}-x86_64-pc-windows-msvc" / "wasm-bindgen.exe"
        if local.is_file():
            command = str(local)
    if not command:
        raise SystemExit(f"Install wasm-bindgen-cli {version} on PATH to match Cargo.lock.")
    installed = subprocess.check_output([command, "--version"], text=True).strip()
    if installed != f"wasm-bindgen {version}":
        raise SystemExit(f"Install wasm-bindgen-cli {version} to match Cargo.lock (found {installed}).")
    return command


def run(*command, cwd=ROOT):
    display = subprocess.list2cmdline(command)
    print(f"+ {display}", flush=True)
    start = time.monotonic()
    result = subprocess.run(command, cwd=cwd)
    elapsed = time.monotonic() - start
    if result.returncode:
        raise SystemExit(f"FAIL {elapsed:.1f}s (exit {result.returncode}) {display}")
    print(f"PASS {elapsed:.1f}s", flush=True)


def build_module(package, module, output, target, *, cwd=ROOT):
    cli = bindgen_cli()
    run("cargo", "build", "--quiet", "--locked", "--release", "--lib", "-p", package,
        "--target", WASM, "--target-dir", target, cwd=cwd)
    run(cli, "--target", "web", "--out-dir", output,
        target / WASM / "release" / f"{module}.wasm")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("module", choices=("demo", "bridge", "both"))
    parser.add_argument("--target-dir", type=Path, default=ROOT / "target")
    args = parser.parse_args()
    target = args.target_dir.resolve()
    if args.module in ("demo", "both"):
        build_module("degu-demos", "degu_demo", ROOT / "demos/rust/web/pkg", target)
    if args.module in ("bridge", "both"):
        build_module("degu-web", "degu_web", ROOT / "packages/core/dist/wasm", target)


if __name__ == "__main__":
    main()
