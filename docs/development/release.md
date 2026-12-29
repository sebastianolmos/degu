# Compatibility, CI and distribution

The [integration workflow](../../.github/workflows/ci.yml) runs checks. Publication requires separate authorization.

## 6. Compatibility

```mermaid
flowchart TD
    Candidate --> Current[Current demos] & Frozen[Unedited historic consumers]
    Current --> Features
    Frozen --> Compatibility
    Features & Compatibility --> Review
```

Protect public Rust and TS signatures, runtime JS behavior, error codes, math, draw behavior, demo keys, package entry points and documented WGSL layouts. Generated glue is private. Freeze small consumers at milestones even before publication. Keep the source unchanged and vary the dependency resolution outside it. Run all current examples at milestones. Recheck wgpu upgrades the same way. Offer a replacement, deprecation notice, migration sample and at least one minor transition when practical. Preserve the original tag and semantic key.

## 7. Versioning

Coordinate degu-gfx and @degu-gfx/core releases at the same version and commit. This simplifies cross-client reports at the cost of sometimes releasing one unchanged package. Keep bridge, gallery and demos private. Version public shader contracts separately.

Use 0.x while learning from external consumers. An illustrative candidate is 0.1.0-rc.1. Use compatible patches within a 0.x minor line. Explicitly document breaks when changing the minor line. Cargo ^0.1.0 excludes 0.2.0. Test exact versions. Adopt 1.0 after external use, tested migrations and reliable maintenance. Then use major for breaks, minor for compatible features and patch for compatible fixes. Coordinate vX.Y.Z, changelog and commit. Use npm next for candidates and latest for recommended releases. Learning steps do not imply releases.

## 8. GitHub Actions

```mermaid
flowchart TD
    PR --> Rust & TypeScript & Wasm
    Rust --> Format[fmt, Clippy and tests]
    TypeScript --> Types[Strict types and tests]
    Wasm --> Build[Target build]
    Format & Types & Build --> Integrated --> RelevantDemos
```

| Workflow | Trigger and evidence |
|---|---|
| [ci.yml](../../.github/workflows/ci.yml) | PRs, pushes to main and manual dispatch. Windows and Linux run native builds, formatting, tests and Clippy. Linux also checks the roadmap, runs npm ci, Wasm Clippy and both module builds, then `npm run verify:web`. |
| Planned graphics.yml | Relevant PRs, manual and scheduled runs. Basics plus affected cases, broader periodic checks and full implemented matrix at milestones and releases. |
| [release.yml](../../.github/workflows/release.yml) | Manual dispatch on `main`. Reuses the integration matrix, prepares and verifies isolated packages, and can publish through the `release` environment. Creates the version tag only after both registry installs pass. |

The workflow caches Cargo outputs by OS, architecture, job, stable Rust version
and lockfile. npm caches downloads by lockfile. Native GPU readbacks, interactive
checks and isolated package verification have [separate evidence](testing.md#choose-verification-by-risk).

Target Windows and Linux compilation, phase in macOS, and build Wasm and TS. Verify actual GPU execution separately. Record hardware runs manually until automation is reliable. Label software rendering. Do not run unreviewed external changes on personal GPU runners. Use least privilege, full commit hashes for third-party actions, locked tools and protected environments. Reserve id-token write for authorized publishing jobs. Cancel stale checks without interrupting a release in progress.

```mermaid
flowchart TD
    Commit --> Rust & Web
    Rust & Web --> Package
    Package --> Isolated & Graphics
    Isolated & Graphics --> Ready{Required checks complete?}
    Ready -->|No| Hold
    Ready -->|Yes| Approval --> Cargo & npm
    Cargo & npm --> Verify[Clean public installs]
```

## 9. Distribution

```mermaid
flowchart TD
    Tree --> Crate[cargo package] & Tarball[npm pack]
    Crate --> RustProject
    Tarball --> WebProject
    RustProject & WebProject --> Check{Both work?}
    Check -->|No| Repair
    Check -->|Yes| Candidate
```

**005 rehearsal.** Run [Isolated consumers](setup.md#run-isolated-consumers) to
verify the Cargo and npm packages in clean projects. The rehearsal builds the
two Wasm artifacts as part of packaging. The installed TypeScript project
uses Node and Vite to build and run with the precompiled artifact.

For a distribution candidate, run `python demos/isolated-consumers/prepare.py --cold --check`
once on the final candidate. Record the revision and all client results. A normal
development rehearsal reuses its dedicated Cargo target.

**First authorized release.** Verify control of names and npm scope, asset rights, license, owners, metadata and current registry onboarding rules. Run `cargo publish --dry-run -p degu-gfx`. Use maintainer authentication for any required bootstrap. Set explicit public access for the scoped npm package. Avoid empty reservations.

In **Actions → Release DEGU → Run workflow**, select `main` and enter the
version from both public manifests. Choose `prepare` and leave
`candidate_run_id` empty. Enter any reviewed release notes in
`release_notes`. After the checks pass, download
`degu-<version>-candidate` from the run summary. It contains the `.crate`,
the tested `.tgz`, checksums and inventories in `release.json`, the release
notes, and the check logs. Keep the run ID. Artifacts are retained for 30
days, subject to repository retention settings.

Run the applicable native GPU readbacks and manual browser checks, and
record the exact artifact used by any external consumer. For the initial
release, publish from the clean candidate commit with maintainer
authentication. Use the candidate Rust toolchain and compare the crate
contents before upload. Publish the downloaded npm tarball with
`--access public --tag latest`. After both uploads, dispatch `verify` with
the same version and the preparation run ID. Verification checks the
downloads, README visibility and exact installations. For the first
manual Cargo upload, the crate container can have a different hash if
its extracted files match the candidate and its hash matches the
registry index. Create the tag and GitHub Release after verification.

When the Wasm build inputs change, review
[`THIRD-PARTY-NOTICES.txt`](../../packages/core/THIRD-PARTY-NOTICES.txt)
against `cargo tree --locked -p degu-web --target wasm32-unknown-unknown --edges normal`,
the embedded assets, and the Rust toolchain licenses. The npm tarball
includes the notice file alongside the DEGU license.

**Later releases.** After both packages exist, configure the `release`
environment in GitHub **Settings → Environments**. Restrict it to
`main` and configure required reviewers where available. In the settings
for each registry package, set up Trusted Publishing with owner
`sebastianolmos`, repository `degu`, workflow filename `release.yml`
and environment `release`. Enable direct `npm publish` on npm. Set up
the npm connection when a candidate is ready, as a new connection
expires if its first successful publication does not happen within two days.
Allow the workflow to create annotated version tags according to the
repository rules. [GitHub environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)

After the version change reaches `main`, choose `publish` in **Release
DEGU**. Leave the run ID empty to prepare and publish in one run, or
enter the ID of a candidate you already tested. Review the deployment
when GitHub asks for approval. The workflow publishes the verified
crate first and the retained npm archive with `latest`. It then installs
both exact versions from their public registries, creates the annotated
tag and publishes the GitHub Release. A run against an earlier candidate
after `main` advances keeps the earlier commit in the release evidence
and disables the npm attestation for the newer dispatch commit.

**Partial failure.** Stop the announcement and inspect both registries.
Dispatch `publish` with the original `candidate_run_id` from the run
that produced the candidate. The workflow checks present versions
against that artifact and uploads only the missing package. If the
content differs, the tag points to another commit, or npm `latest`
conflicts, resolve the discrepancy before resuming. If published bytes
must change, cut a new version and document the partial release. Never
overwrite a published version.

Verify procedures against [Cargo](https://doc.rust-lang.org/cargo/reference/publishing.html), [crates.io authentication](https://github.com/rust-lang/crates-io-auth-action), [npm](https://docs.npmjs.com/trusted-publishers/) and [GitHub Actions](https://docs.github.com/en/actions/reference/security/secure-use) before enabling publication.
