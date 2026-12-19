# DEGU icons

[degu.svg](../../../assets/branding/degu.svg) and
[degu-transparente.svg](../../../assets/branding/degu-transparente.svg) are the editable
originals. The white silhouette appears in the repository README and
the standalone and isolated browser headings. It keeps its white fill
when the page background changes. The gallery headings use the transparent
silhouette so the dark page shows through the sand tile.

The [SVG favicon](../../rust/web/degu-favicon.svg), its
[ICO fallback](../../rust/web/degu.ico), and the desktop exports use the
transparent silhouette over a charcoal tile. That backdrop preserves the
same contrast at small sizes on light and dark browser chrome and desktops.
For the library website, copy the two favicon files next to its HTML.

```html
<link rel="icon" href="./degu.ico" sizes="any">
<link rel="icon" href="./degu-favicon.svg" type="image/svg+xml">
```

## Desktop

Windows Cargo builds embed the icon in both native demo executables.
Both runners also supply the RGBA icon to winit on Windows and X11.

On Linux, install `degu-favicon.svg` from `demos/rust/web` as
`~/.local/share/icons/hicolor/scalable/apps/degu.svg`. Copy the matching
`.desktop` file from this directory to `~/.local/share/applications/`.
The executable must be on the desktop session's `PATH`. The installed
desktop file can also use an absolute executable path in `Exec`.
Its ID matches the window's application ID on Wayland.

On macOS, Finder and the Dock read the icon from the app bundle. Build
and assemble the bundle from the repository root.

```sh
cargo build --locked -p degu-demos --release
mkdir -p target/DEGU.app/Contents/MacOS target/DEGU.app/Contents/Resources
cp target/release/degu-demos target/DEGU.app/Contents/MacOS/
cp demos/shared/branding/Info.plist target/DEGU.app/Contents/
cp demos/shared/branding/degu.icns target/DEGU.app/Contents/Resources/
open target/DEGU.app
```

For the isolated Rust consumer, use its own executable and set the
executable name and a distinct bundle identifier in its copy of the plist.

## Verify the icon

Check the gallery index and both lesson clients, including the icon in the
browser tab. Check the standalone and isolated page headings and tabs.
On Windows, build with `cargo build --locked -p degu-demos` and check the
file icon in Explorer. Launch the app and check its window and task switcher.

## Regenerate the exports

After editing either original, run the export script from a Windows
Developer PowerShell with the SDK resource compiler on `PATH`.

```powershell
powershell -NoProfile -STA -File demos/shared/branding/regenerate.ps1
```

The script copies the white SVG for the standalone browser page and
generates the dark-backed SVG and native exports. MSVC builds link the
checked-in resource. MinGW builds convert it to a COFF object using
`windres`. Set `WINDRES` to override the tool path.
