"""Build the 005 example from the same artifacts an external consumer receives."""

import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile


EXAMPLE = Path(__file__).resolve().parent
ROOT = EXAMPLE.parents[1]
TARGET = ROOT / "target"
WASM = "wasm32-unknown-unknown"
BINDGEN = "0.2.130"
CRATE = "degu-gfx-0.1.0"
NPM = "npm.cmd" if os.name == "nt" else "npm"


def run(*command, cwd=ROOT):
    print("+", subprocess.list2cmdline(command), flush=True)
    subprocess.run(command, cwd=cwd, check=True)


def require_files(path, names):
    missing = [name for name in names if not (path / name).is_file()]
    if missing:
        raise RuntimeError(f"Missing files in {path}: {', '.join(missing)}")


def main():
    version = subprocess.check_output(["wasm-bindgen", "--version"], text=True).strip()
    if version != f"wasm-bindgen {BINDGEN}":
        raise SystemExit(f"Install wasm-bindgen {BINDGEN} to match Cargo.lock (found {version}).")

    stage = Path(tempfile.mkdtemp(prefix="degu-isolated-")).resolve()
    if stage.is_relative_to(ROOT):
        raise SystemExit("Set your temporary directory outside the DEGU checkout.")
    print(f"Isolated example directory: {stage}", flush=True)
    rust = stage / "rust"
    web = stage / "web"
    shutil.copytree(EXAMPLE / "rust", rust)
    shutil.copytree(EXAMPLE / "web", web)
    data = ROOT / "demos" / "shared" / "indexed-quad.json"
    shutil.copyfile(data, rust / data.name)
    shutil.copyfile(data, web / "src" / data.name)
    branding = ROOT / "demos" / "shared" / "branding"
    (rust / "branding").mkdir()
    for filename in ("window.rs", "windows.rs", "degu.rgba", "degu.res"):
        shutil.copyfile(branding / filename, rust / "branding" / filename)
    for filename in ("degu-white.svg", "degu-favicon.svg", "degu.ico"):
        shutil.copyfile(ROOT / "demos" / "rust" / "web" / filename, web / filename)

    run("cargo", "package", "--locked", "--allow-dirty", "--list", "-p", "degu-gfx")
    run("cargo", "package", "--locked", "--allow-dirty", "-p", "degu-gfx",
        "--target-dir", str(TARGET))
    with tarfile.open(TARGET / "package" / f"{CRATE}.crate") as archive:
        archive.extractall(stage, filter="data")
    require_files(stage / CRATE, ["Cargo.toml", "LICENSE", "README.md", "src/shaders/vertex-color.wgsl"])

    # Start from the candidate's dependency versions, letting Cargo resolve the new root package.
    shutil.copyfile(ROOT / "Cargo.lock", rust / "Cargo.lock")
    run("cargo", "tree", "--depth", "1", cwd=rust)
    isolated_target = rust / "target"
    run("cargo", "build", "--locked", "--target-dir", str(isolated_target), cwd=rust)
    run("cargo", "build", "--locked", "--release", "--lib", "--target", WASM,
        "--target-dir", str(isolated_target), cwd=rust)
    run("wasm-bindgen", "--target", "web", "--out-dir", str(web / "src" / "rust-wasm"),
        str(isolated_target / WASM / "release" / "isolated_degu_consumer.wasm"))

    run("cargo", "build", "--locked", "--release", "--lib", "-p", "degu-web",
        "--target", WASM, "--target-dir", str(isolated_target))
    core = ROOT / "packages" / "core"
    run("wasm-bindgen", "--target", "web", "--out-dir", str(core / "dist" / "wasm"),
        str(isolated_target / WASM / "release" / "degu_web.wasm"))
    run(NPM, "run", "build", cwd=core)
    run(NPM, "pack", "--pack-destination", str(stage), cwd=core)
    run(NPM, "install", "--no-audit", "--no-fund", cwd=web)
    installed = web / "node_modules" / "@degu-gfx" / "core"
    if installed.resolve() != installed:
        raise RuntimeError(f"Expected a local tarball install at {installed}, found a link")
    require_files(installed, [
        "LICENSE", "dist/index.js", "dist/index.d.ts", "dist/wasm/degu_web.js",
        "dist/wasm/degu_web_bg.wasm",
    ])
    run(NPM, "run", "typecheck", cwd=web)
    run(NPM, "run", "build", cwd=web)
    run(NPM, "test", cwd=web)
    print(f"Ready to run from {stage}", flush=True)


if __name__ == "__main__":
    main()
