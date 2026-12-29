"""Prepare and check the two DEGU release artifacts in GitHub Actions."""

import argparse
import base64
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import tarfile
import tempfile
import time
import tomllib
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


REPO = "sebastianolmos/degu"
CRATE = "degu-gfx"
CORE = "@degu-gfx/core"
NPM = "npm.cmd" if os.name == "nt" else "npm"
REGISTRY = "https://registry.npmjs.org"
CRATES_API = f"https://crates.io/api/v1/crates/{CRATE}"
INDEX = "https://index.crates.io/de/gu/degu-gfx"
STABLE = re.compile(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}")
SHA = re.compile(r"[0-9a-f]{40}")
WASM_FILES = {
    "dist/wasm/degu_web.js", "dist/wasm/degu_web.d.ts",
    "dist/wasm/degu_web_bg.wasm", "dist/wasm/degu_web_bg.wasm.d.ts",
}


class Pending(RuntimeError):
    """The registry has not finished making a release visible."""


def output(**values):
    path = os.environ.get("GITHUB_OUTPUT")
    if path:
        with open(path, "a", encoding="utf-8") as stream:
            for key, value in values.items():
                print(f"{key}={value}", file=stream)


def log(message):
    print(message, flush=True)
    if path := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(path, "a", encoding="utf-8") as stream:
            print(message, file=stream)


def run(*args, cwd=None, env=None):
    subprocess.run(args, cwd=cwd, env=env, check=True)


def capture(*args):
    return subprocess.check_output(args, encoding="utf-8").strip()


def get(url, *, github=False):
    headers = {"User-Agent": f"DEGU release (+https://github.com/{REPO})",
               "Cache-Control": "no-cache"}
    if github:
        headers.update(Authorization=f'Bearer {os.environ["GH_TOKEN"]}',
                       Accept="application/vnd.github+json")
    try:
        with urlopen(Request(url, headers=headers), timeout=30) as response:
            return response.read()
    except HTTPError as error:
        if error.code == 404:
            return None
        raise RuntimeError(f"HTTP {error.code} from {url}") from error
    except URLError as error:
        raise RuntimeError(f"Could not read {url}: {error.reason}") from error


def get_json(url, *, github=False):
    data = get(url, github=github)
    return json.loads(data) if data is not None else None


def inspect_sources(version, commit):
    if capture("git", "rev-parse", "HEAD") != commit or capture("git", "status", "--porcelain"):
        raise RuntimeError("Expected a clean checkout of the candidate commit")
    with Path("crates/degu-gfx/Cargo.toml").open("rb") as stream:
        crate = tomllib.load(stream)["package"]
    core = json.loads(Path("packages/core/package.json").read_text(encoding="utf-8"))
    if (crate["name"], crate["version"], core["name"], core["version"]) != (CRATE, version, CORE, version):
        raise RuntimeError("Both public manifests must match the requested version")
    if crate.get("publish") is False or core.get("private") or core.get("publishConfig"):
        raise RuntimeError("Unexpected publication settings in a public package")


def plan(version, commit):
    env = os.environ
    if (env["GITHUB_REPOSITORY"], env["GITHUB_REF"], env["GITHUB_EVENT_NAME"]) != (
            REPO, "refs/heads/main", "workflow_dispatch"):
        raise RuntimeError(f"Dispatch this workflow on {REPO}:main")
    mode, run_id = env["RELEASE_MODE"], env["CANDIDATE_RUN_ID"]
    if mode not in {"prepare", "publish", "verify"}:
        raise RuntimeError("Unknown release mode")
    if (mode == "prepare" and run_id) or (mode == "verify" and not run_id):
        raise RuntimeError("Leave the candidate run ID empty for prepare and provide it for verify")
    if run_id:
        if not re.fullmatch(r"[1-9][0-9]*", run_id):
            raise RuntimeError("Expected a numeric candidate run ID")
        url = f"https://api.github.com/repos/{REPO}/actions/runs/{run_id}"
        source = get_json(url, github=True)
        if not source or not (
            source["path"].split("@")[0] == ".github/workflows/release.yml"
            and source["head_repository"]["full_name"] == REPO
            and source["head_branch"] == "main"
            and source["event"] == "workflow_dispatch"
            and source["status"] == "completed"
            and SHA.fullmatch(source["head_sha"])
        ):
            raise RuntimeError("The candidate must come from a completed Release DEGU run on main")
        jobs = get_json(f"{url}/jobs?filter=all&per_page=100", github=True)["jobs"]
        if not any(job["name"] == "Prepare candidate" and job["conclusion"] == "success" for job in jobs):
            raise RuntimeError("The original candidate job did not succeed")
        artifacts = get_json(f"{url}/artifacts?per_page=100", github=True)["artifacts"]
        matching = [item for item in artifacts if item["name"] == f"degu-{version}-candidate"
                    and not item["expired"]]
        if len(matching) != 1:
            raise RuntimeError("Expected one unexpired candidate artifact for this version")
        commit = source["head_sha"]
        run("git", "merge-base", "--is-ancestor", commit, "origin/main")
    else:
        inspect_sources(version, commit)
        if crate_entry(version) or npm_entry(version, check_latest=True)[0]:
            raise RuntimeError("Version already exists. Resume only with the original candidate run ID")
        check_tag(version, commit, allow_existing=False)
    log(f"DEGU {version} · {commit} · mode {mode} · candidate run {run_id or env['GITHUB_RUN_ID']}")
    output(commit=commit, run_id=run_id or env["GITHUB_RUN_ID"])


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def sri(data):
    return "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode("ascii")


def archive_payload(file, root):
    result = {}
    with tarfile.open(file, "r:gz") as archive:
        for member in archive:
            path = PurePosixPath(member.name)
            if path.parts[:1] != (root,) or ".." in path.parts:
                raise RuntimeError(f"Unexpected package path: {member.name}")
            if member.isdir():
                continue
            if not member.isfile() or len(path.parts) < 2 or path.parts[1:] in result:
                raise RuntimeError(f"Unexpected or duplicate package entry: {member.name}")
            result[path.parts[1:]] = archive.extractfile(member).read()
    return {"/".join(path): data for path, data in result.items()}


def inspect_archive(file, kind, version, commit):
    files = archive_payload(file, f"{CRATE}-{version}" if kind == "crate" else "package")
    common = {"README.md", "LICENSE"}
    if kind == "crate":
        required = common | {"Cargo.toml", "Cargo.toml.orig", "Cargo.lock", ".cargo_vcs_info.json",
                             "src/lib.rs", "src/shaders/vertex-color.wgsl"}
        unexpected = set(files) - required - {name for name in files if name.startswith("src/")}
    else:
        required = common | WASM_FILES | {"package.json", "THIRD-PARTY-NOTICES.txt",
                                          "dist/index.js", "dist/index.d.ts"}
        unexpected = set(files) - required - {
            name for name in files if name.startswith("dist/") and name.endswith((".js", ".d.ts"))
        }
    if missing := required - set(files):
        raise RuntimeError(f"{file.name} missing package files: {sorted(missing)}")
    if unexpected:
        raise RuntimeError(f"{file.name} contains unexpected files: {sorted(unexpected)}")
    if kind == "crate":
        manifest = tomllib.loads(files["Cargo.toml"].decode())["package"]
        vcs = json.loads(files[".cargo_vcs_info.json"])
        if (manifest["name"], manifest["version"], manifest["readme"], manifest["license"]) != (
                CRATE, version, "README.md", "MIT"):
            raise RuntimeError("Unexpected crate metadata")
        if vcs["git"]["sha1"] != commit or vcs["git"].get("dirty") or vcs["path_in_vcs"] != "crates/degu-gfx":
            raise RuntimeError("Cargo package does not identify the clean candidate commit")
    else:
        manifest = json.loads(files["package.json"])
        if (manifest["name"], manifest["version"], manifest["license"]) != (CORE, version, "MIT"):
            raise RuntimeError("Unexpected npm metadata")
        if (manifest.get("private") or manifest.get("publishConfig")
                or manifest["exports"]["."] != {"types": "./dist/index.d.ts", "import": "./dist/index.js"}
                or manifest["imports"]["#degu-web"] != "./dist/wasm/degu_web.js"
                or not files["dist/wasm/degu_web_bg.wasm"].startswith(b"\x00asm")
                or b"degu_web_bg.wasm" not in files["dist/wasm/degu_web.js"]):
            raise RuntimeError("Unexpected npm package entry point or Wasm payload")
    return {name: sha256(data) for name, data in sorted(files.items())}


def filenames(version):
    return {"crate": f"{CRATE}-{version}.crate", "npm": f"degu-gfx-core-{version}.tgz"}


def build_record(directory, version, commit):
    inspect_sources(version, commit)
    metadata = {"version": version, "commit": commit,
                "rust_toolchain": capture("rustc", "--version").split()[1],
                "tools": {tool: capture(exe, "--version") for tool, exe in
                          [("rust", "rustc"), ("node", "node"), ("npm", NPM),
                           ("python", "python3" if os.name != "nt" else "python"),
                           ("wasm_bindgen", "wasm-bindgen")]}}
    for kind, name in filenames(version).items():
        file = directory / name
        metadata[kind] = {"filename": name, "sha256": sha256(file.read_bytes()),
                          "files": inspect_archive(file, kind, version, commit)}
    metadata["npm"]["integrity"] = sri((directory / metadata["npm"]["filename"]).read_bytes())
    notes = (os.environ.get("RELEASE_NOTES", "").strip() + "\n").encode()
    (directory / "release-notes.md").write_bytes(notes)
    metadata["notes_sha256"] = sha256(notes)
    (directory / "release.json").write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    log(f"Candidate prepared · {commit} · cold 005 passed")
    log(f"Crate SHA-256 {metadata['crate']['sha256']} · npm SHA-256 {metadata['npm']['sha256']}")


def candidate(directory, version, commit):
    metadata = json.loads((directory / "release.json").read_text(encoding="utf-8"))
    if (metadata["version"], metadata["commit"]) != (version, commit) or not STABLE.fullmatch(metadata["rust_toolchain"]):
        raise RuntimeError("Candidate version, commit or toolchain does not match the request")
    for kind, name in filenames(version).items():
        record = metadata[kind]
        file = directory / name
        if record["filename"] != name or record["sha256"] != sha256(file.read_bytes()):
            raise RuntimeError(f"Candidate {kind} archive hash differs")
        if record["files"] != inspect_archive(file, kind, version, commit):
            raise RuntimeError(f"Candidate {kind} archive inventory differs")
    if metadata["npm"]["integrity"] != sri((directory / filenames(version)["npm"]).read_bytes()):
        raise RuntimeError("Candidate npm SRI differs")
    if metadata["notes_sha256"] != sha256((directory / "release-notes.md").read_bytes()):
        raise RuntimeError("Candidate release notes differ")
    return metadata


def crate_entry(version):
    data = get(INDEX)
    rows = [json.loads(line) for line in data.splitlines()] if data else []
    entry = next((row for row in rows if row["vers"] == version), None)
    time.sleep(1)  # crates.io requests should stay at or below one per second.
    api = get_json(f"{CRATES_API}/{version}")
    if bool(entry) != bool(api):
        raise Pending("crates.io API and index disagree about the version")
    if entry and (entry["name"] != CRATE or api["version"]["num"] != version
                  or entry["yanked"] or api["version"]["yanked"]):
        raise RuntimeError("The crate version is yanked or does not match the request")
    return entry


def npm_entry(version, *, check_latest=False):
    packument = get_json(f"{REGISTRY}/@degu-gfx%2fcore")
    if packument is None:
        return None, None, None
    if packument["name"] != CORE:
        raise RuntimeError("Unexpected npm package name")
    versions = packument["versions"]
    latest = packument["dist-tags"].get("latest")
    entry = versions.get(version)
    if check_latest and not entry:
        requested = tuple(map(int, version.split(".")))
        if any(STABLE.fullmatch(item) and tuple(map(int, item.split("."))) > requested
               for item in versions):
            raise RuntimeError("Refusing to move npm latest behind an existing stable version")
    if entry and (entry["name"], entry["version"]) != (CORE, version):
        raise RuntimeError("Unexpected npm package version")
    return entry, latest, packument.get("readme")


def registry_record(kind, version, commit, metadata, *, allow_crate_repack=False, readme=False):
    if kind == "crate":
        entry = crate_entry(version)
        if not entry:
            return None
        url = f"https://static.crates.io/crates/{CRATE}/{filenames(version)['crate']}"
        checksum = entry["cksum"]
    else:
        entry, latest, published_readme = npm_entry(version, check_latest=True)
        if not entry:
            return None
        if latest != version:
            raise Pending(f"npm latest points to {latest}, expected {version}")
        url = f"{REGISTRY}/{CORE}/-/core-{version}.tgz"
        if entry["dist"]["tarball"] != url or entry["dist"]["integrity"] != metadata["npm"]["integrity"]:
            raise RuntimeError("Public npm URL or integrity does not match the candidate")
        checksum = metadata["npm"]["sha256"]
    data = get(url)
    if data is None:
        raise Pending(f"Download is not available yet: {url}")
    if sha256(data) != checksum:
        raise RuntimeError(f"Public {kind} checksum differs from registry metadata")
    if checksum != metadata[kind]["sha256"]:
        if kind != "crate" or not allow_crate_repack:
            raise RuntimeError(f"Public {kind} archive differs from the candidate")
        with tempfile.TemporaryDirectory() as folder:
            file = Path(folder) / filenames(version)[kind]
            file.write_bytes(data)
            if inspect_archive(file, kind, version, commit) != metadata[kind]["files"]:
                raise RuntimeError("Public crate contents differ from the candidate")
    if readme:
        if kind == "crate":
            time.sleep(1)
            published_readme = get(f"{CRATES_API}/{version}/readme")
            published_readme = published_readme.decode() if published_readme else ""
        if "Quick start" not in (published_readme or ""):
            raise Pending(f"The public {kind} README is not visible yet")
    return {"url": url, "sha256": checksum}


def wait_for_registry(kind, version, commit, metadata, **options):
    for delay in (0, 10, 20, 30, 45, 60, 60, 60):
        time.sleep(delay)
        try:
            record = registry_record(kind, version, commit, metadata, **options)
            if record:
                log(f"{kind} verified at {datetime.now(timezone.utc).isoformat()} · {record['url']}")
                return record
        except Pending as error:
            log(str(error))
    raise RuntimeError(f"{kind} did not become ready. Check the registry before retrying the same candidate")


def check_tag(version, commit, *, allow_existing=True):
    ref = f"refs/tags/v{version}"
    url = f"https://api.github.com/repos/{REPO}/git"
    tag = get_json(f"{url}/ref/tags/v{version}", github=True)
    if tag is None:
        return False
    if not allow_existing or tag["ref"] != ref or tag["object"]["type"] != "tag":
        raise RuntimeError(f"{ref} already exists or does not identify the candidate")
    annotated = get_json(f"{url}/tags/{tag['object']['sha']}", github=True)
    if not annotated or (annotated["object"]["type"], annotated["object"]["sha"]) != ("commit", commit):
        raise RuntimeError(f"{ref} does not identify the candidate")
    return True


def verify_installs(version, records, metadata):
    with tempfile.TemporaryDirectory(prefix="degu-registry-") as folder:
        root = Path(folder)
        env = dict(os.environ, CARGO_HOME=str(root / "cargo-home"),
                   RUSTUP_TOOLCHAIN=metadata["rust_toolchain"],
                   CARGO_REGISTRIES_CRATES_IO_PROTOCOL="sparse")
        (root / "src").mkdir()
        (root / "Cargo.toml").write_text(
            '[package]\nname = "degu-release-smoke"\nversion = "0.0.0"\nedition = "2024"\n'
            f'[dependencies]\n{CRATE} = "={version}"\n', encoding="utf-8")
        (root / "src/main.rs").write_text(
            'use degu_gfx::{IndexedMesh, QuadDiagonal};\n'
            'fn main() {\n'
            '    let mesh = IndexedMesh::quad([[0.2, 0.6, 0.8]; 4],\n'
            '        QuadDiagonal::TopLeftToBottomRight).unwrap();\n'
            '    assert_eq!(mesh.indices(), &[0, 1, 2, 0, 2, 3]);\n'
            '}\n', encoding="utf-8")
        run("cargo", "generate-lockfile", cwd=root, env=env)
        packages = tomllib.loads((root / "Cargo.lock").read_text(encoding="utf-8"))["package"]
        crate = next(item for item in packages if item["name"] == CRATE)
        if (crate["version"], crate["source"], crate["checksum"]) != (
                version, "registry+https://github.com/rust-lang/crates.io-index", records["crate"]["sha256"]):
            raise RuntimeError("Clean Cargo install resolved a different crate")
        run("cargo", "run", "--locked", cwd=root, env=env)

        (root / "package.json").write_text(
            json.dumps({"private": True, "dependencies": {CORE: version}}), encoding="utf-8")
        flags = [f"--registry={REGISTRY}/", f"--cache={root / 'npm-cache'}",
                 f"--userconfig={root / 'npmrc'}", "--ignore-scripts", "--no-fund", "--no-audit"]
        run(NPM, "install", "--package-lock-only", *flags, cwd=root)
        lock = json.loads((root / "package-lock.json").read_text(encoding="utf-8"))
        node = lock["packages"][f"node_modules/{CORE}"]
        if (node["version"], node["resolved"], node["integrity"]) != (
                version, records["npm"]["url"], metadata["npm"]["integrity"]):
            raise RuntimeError("Clean npm install resolved a different package")
        run(NPM, "ci", *flags, cwd=root)
        run("node", "--input-type=module", "-e",
            f"import {{ createView, DeguError }} from '{CORE}'; "
            "if (typeof createView !== 'function' || typeof DeguError !== 'function') process.exit(1);",
            cwd=root)


def finish(version, commit, directory, metadata):
    tag = f"v{version}"
    records = json.loads((directory / "registry.json").read_text(encoding="utf-8"))
    if (records["version"], records["commit"]) != (version, commit):
        raise RuntimeError("Registry verification does not match the release")
    if any(records[kind]["sha256"] != metadata[kind]["sha256"] for kind in filenames(version)):
        raise RuntimeError("Registry verification contains unexpected hashes")
    for kind in filenames(version):
        if registry_record(kind, version, commit, metadata) != records[kind]:
            raise RuntimeError(f"The public {kind} record changed after installation verification")
    if not check_tag(version, commit):
        run("git", "-c", "user.name=github-actions[bot]", "-c",
            "user.email=41898282+github-actions[bot]@users.noreply.github.com",
            "tag", "-a", tag, commit, "-m", f"DEGU {version}")
        run("git", "push", "origin", f"refs/tags/{tag}")
        if not check_tag(version, commit):
            raise RuntimeError("The new tag is not visible on origin")
    releases = f"https://api.github.com/repos/{REPO}/releases"
    existing = get_json(f"{releases}/tags/{tag}", github=True)
    page = 1
    while existing is None:
        listing = get_json(f"{releases}?per_page=100&page={page}", github=True)
        existing = next((release for release in listing if release["tag_name"] == tag), None)
        if len(listing) < 100:
            break
        page += 1
    if existing and not existing["draft"]:
        log(f"Release already published · {existing['html_url']}")
        return
    notes = (directory / "release-notes.md").read_text(encoding="utf-8").strip()
    body = (
        f"{notes}\n\nCommit: {commit}\n\n"
        f"- [degu-gfx {version}](https://crates.io/crates/{CRATE}/{version}) · "
        f"SHA-256 {records['crate']['sha256']}\n"
        f"- [@degu-gfx/core {version}](https://www.npmjs.com/package/{CORE}/v/{version}) · "
        f"SHA-256 {records['npm']['sha256']}\n\n"
        "The two exact versions passed installation from their public registries.\n"
    ).lstrip()
    with tempfile.TemporaryDirectory() as folder:
        notes_file = Path(folder) / "release.md"
        notes_file.write_text(body, encoding="utf-8")
        if not existing:
            run("gh", "release", "create", tag, "--repo", REPO, "--verify-tag",
                "--title", f"DEGU {version}", "--draft", "--notes-file", str(notes_file))
        elif existing["body"].strip() != body.strip():
            raise RuntimeError("The existing draft has different notes. Review it before publishing")
        run("gh", "release", "edit", tag, "--repo", REPO, "--draft=false", "--latest")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("plan", "record", "candidate", "prepublish",
                                           "crate-ready", "verify", "finish"))
    parser.add_argument("version")
    parser.add_argument("commit")
    parser.add_argument("directory", type=Path)
    parser.add_argument("--manual", action="store_true", help="Compare a manually packed crate by payload")
    parser.add_argument("--rebuilt-crate", type=Path)
    args = parser.parse_args()
    command, version, commit, directory = args.command, args.version, args.commit, args.directory
    if not STABLE.fullmatch(version) or not SHA.fullmatch(commit):
        parser.error("Expected a stable X.Y.Z version and a full Git commit SHA")
    if command == "plan":
        plan(version, commit)
        return
    if command == "record":
        build_record(directory, version, commit)
        return
    metadata = candidate(directory, version, commit)
    if command == "candidate":
        output(rust=metadata["rust_toolchain"])
        if args.rebuilt_crate and sha256(args.rebuilt_crate.read_bytes()) != metadata["crate"]["sha256"]:
            raise RuntimeError("Cargo rebuilt different archive bytes from the candidate")
    elif command == "prepublish":
        check_tag(version, commit)
        records = {kind: registry_record(kind, version, commit, metadata)
                   for kind in filenames(version)}
        for kind, record in records.items():
            log(f"{kind}: {'already published and matched' if record else 'absent'}")
        output(crate_needed=str(not records["crate"]).lower(),
               npm_needed=str(not records["npm"]).lower())
    elif command == "crate-ready":
        wait_for_registry("crate", version, commit, metadata)
    elif command == "verify":
        records = {kind: wait_for_registry(kind, version, commit, metadata,
                                           allow_crate_repack=args.manual, readme=True)
                   for kind in filenames(version)}
        verify_installs(version, records, metadata)
        records.update(version=version, commit=commit)
        (directory / "registry.json").write_text(json.dumps(records, indent=2) + "\n", encoding="utf-8")
        log("Clean crates.io and npm installations passed")
    else:
        finish(version, commit, directory, metadata)


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
        raise SystemExit(f"Release stopped: {error}") from error
