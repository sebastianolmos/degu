"""Build the 005 example from the same artifacts an external consumer receives."""

import argparse
import os
from pathlib import Path
import shutil
import sys
import tarfile
import tempfile
import time


EXAMPLE = Path(__file__).resolve().parent
ROOT = EXAMPLE.parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from build_wasm import bindgen_cli, build_module, run


CRATE = "degu-gfx-0.1.0"
NPM = "npm.cmd" if os.name == "nt" else "npm"


def require_files(path, names):
    missing = [name for name in names if not (path / name).is_file()]
    if missing:
        raise RuntimeError(f"Missing files in {path}: {', '.join(missing)}")


def prepare(stage, target, compiler):
    print(f"Isolated example directory: {stage}", flush=True)
    print(f"Cargo target: {target}", flush=True)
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

    run("cargo", "package", "--locked", "--allow-dirty", "-p", "degu-gfx",
        "--target-dir", target, "--quiet")
    with tarfile.open(target / "package" / f"{CRATE}.crate") as archive:
        archive.extractall(stage, filter="data")
    require_files(stage / CRATE, [
        "Cargo.toml", "LICENSE", "README.md", "src/shaders/vertex-color.wgsl",
        "src/shaders/unlit-texture.wgsl", "src/shaders/sprite.wgsl",
        "src/shaders/two-samplers.wgsl", "src/shaders/uv-distortion.wgsl",
        "src/shaders/fragment-material-v1-vertex.wgsl",
        "src/shaders/collider-overlay-2d.wgsl",
    ])

    # Start from the candidate's dependency versions, letting Cargo resolve the new root package.
    shutil.copyfile(ROOT / "Cargo.lock", rust / "Cargo.lock")
    run("cargo", "tree", "--depth", "1", cwd=rust)
    run("cargo", "build", "--quiet", "--locked", "--target-dir", target, cwd=rust)
    build_module("isolated-degu-consumer", "isolated_degu_consumer",
                 web / "src/rust-wasm", target, cwd=rust)

    # The gallery can keep using its own dist while this candidate is assembled.
    core = stage / "core"
    source = ROOT / "packages/core"
    shutil.copytree(source / "src", core / "src")
    for filename in ("package.json", "tsconfig.json", "LICENSE"):
        shutil.copyfile(source / filename, core / filename)
    build_module("degu-web", "degu_web", core / "dist/wasm", target)
    run("node", compiler, cwd=core)
    run(NPM, "pack", "--silent", "--pack-destination", stage, cwd=core)
    run(NPM, "install", "--no-audit", "--no-fund", cwd=web)
    installed = web / "node_modules" / "@degu-gfx" / "core"
    if installed.resolve() != installed:
        raise RuntimeError(f"Expected a local tarball install at {installed}, found a link")
    require_files(installed, [
        "LICENSE", "dist/index.js", "dist/index.d.ts", "dist/wasm/degu_web.js",
        "dist/wasm/degu_web.d.ts", "dist/wasm/degu_web_bg.wasm",
    ])
    for artifact in (core / "dist").rglob("*"):
        if artifact.is_file():
            relative = artifact.relative_to(core)
            if artifact.read_bytes() != (installed / relative).read_bytes():
                raise RuntimeError(f"Installed artifact differs from candidate: {relative}")
    run(NPM, "run", "typecheck", cwd=web)
    run(NPM, "run", "build", "--", "--logLevel", "warn", cwd=web)
    run(NPM, "test", cwd=web)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cold", action="store_true", help="Build with an empty Cargo target directory.")
    parser.add_argument("--check", action="store_true", help="Discard the staged projects after verification.")
    args = parser.parse_args()
    start = time.monotonic()
    bindgen_cli()
    compiler = ROOT / "node_modules/typescript/bin/tsc"
    if not compiler.is_file():
        raise SystemExit("Run npm ci at the repository root first.")

    parent = Path(tempfile.gettempdir()).resolve()
    # Some Windows sandboxes include '#' in TEMP, which Vite treats as a URL fragment.
    if "#" in str(parent) or "?" in str(parent):
        parent = ROOT.parent
    if parent.is_relative_to(ROOT) or "#" in str(parent) or "?" in str(parent):
        raise SystemExit("Use a temporary directory outside the checkout without '#' or '?'.")
    with tempfile.TemporaryDirectory(prefix="degu-isolated-", dir=parent, delete=args.check) as folder:
        stage = Path(folder)
        target = stage / "target" if args.cold else ROOT / "target/isolated-consumers"
        prepare(stage, target, compiler)
        if not args.check:
            print(f"Ready to run from {stage}", flush=True)
    print(f"Rehearsal passed in {time.monotonic() - start:.1f}s", flush=True)


if __name__ == "__main__":
    main()
