use std::{env, path::PathBuf, process::Command};

pub fn link_icon(dir: &str) {
    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    let resource = PathBuf::from(env::var_os("CARGO_MANIFEST_DIR").expect("Cargo manifest path"))
        .join(dir)
        .join("degu.res");
    println!("cargo::rerun-if-changed={}", resource.display());

    let resource = if env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("gnu") {
        println!("cargo::rerun-if-env-changed=WINDRES");
        let output =
            PathBuf::from(env::var_os("OUT_DIR").expect("Cargo output path")).join("degu-icon.o");
        let windres = env::var("WINDRES").unwrap_or_else(|_| {
            if env::var("HOST") == env::var("TARGET") {
                "windres".to_owned()
            } else {
                let arch = env::var("CARGO_CFG_TARGET_ARCH").expect("Windows target architecture");
                let prefix = if arch == "x86" { "i686" } else { &arch };
                format!("{prefix}-w64-mingw32-windres")
            }
        });
        let status = Command::new(windres)
            .args(["-J", "res", "-O", "coff", "-i"])
            .arg(resource)
            .arg("-o")
            .arg(&output)
            .status()
            .expect("run MinGW windres (set WINDRES to override)");
        assert!(status.success(), "windres failed to build the DEGU icon");
        output
    } else {
        resource
    };
    println!("cargo::rustc-link-arg-bins={}", resource.display());
}
