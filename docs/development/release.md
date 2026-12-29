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
| Planned release.yml | Protected version tag and explicit approval. Verify versions, isolated artifacts, publication and registry installs. |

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

When the Wasm build inputs change, review
[`THIRD-PARTY-NOTICES.txt`](../../packages/core/THIRD-PARTY-NOTICES.txt)
against `cargo tree --locked -p degu-web --target wasm32-unknown-unknown --edges normal`,
the embedded assets, and the Rust toolchain licenses. The npm tarball
includes the notice file alongside the DEGU license.

**Later releases.** Prefer Trusted Publishing via OIDC separately for each registry. Verify supported runner, CLI, repository, workflow and environment. Use the tested npm tarball and verify Cargo contents from the same clean commit. Record checksums and provenance. Install exact versions from both registries before announcing.

**Partial failure.** Stop the announcement. Inspect both registries. Retry only the missing artifact from the same candidate. If bytes must change, cut a new version and document the partial release. Never overwrite a published version.

Verify procedures against [Cargo](https://doc.rust-lang.org/cargo/reference/publishing.html), [crates.io authentication](https://github.com/rust-lang/crates-io-auth-action), [npm](https://docs.npmjs.com/trusted-publishers/) and [GitHub Actions](https://docs.github.com/en/actions/reference/security/secure-use) before enabling publication.
