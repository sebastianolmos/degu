use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
};

use degu_gfx::{FragmentMaterialDiagnostic, FragmentMaterialResult, View, ViewError};
use winit::keyboard::{Key, NamedKey};

use crate::native::{NativeEntry, NativeLesson, Redraw};

use super::{Lesson, Scene, State};

pub(crate) const NATIVE: NativeEntry = NativeEntry {
    key: "fragment-lab",
    title: "DEGU 020 | Fragment lab",
    size: [720, 540],
    mount: |view| {
        let lesson = pollster::block_on(Lesson::new(view))?;
        let working = WorkingFile::create(super::STARTER_SOURCE).map_err(|error| {
            ViewError::Surface(format!(
                "Could not create the fragment lab working file. {error}"
            ))
        })?;
        println!("Fragment lab working file: {}", working.path().display());
        println!(
            "Edit and save that file, return to this window and press F5 to apply it. Press R to apply the built-in starter without changing the working file. Left/Right moves Split by 1 percentage point."
        );
        let title = title(&lesson.scene, false);
        Ok(Box::new(NativeFragmentLab {
            lesson,
            working,
            file_error: None,
            title,
        }))
    },
};

struct WorkingFile {
    path: PathBuf,
}

impl WorkingFile {
    fn create(source: &str) -> io::Result<Self> {
        let directory = std::env::temp_dir();
        let process = std::process::id();
        for attempt in 0..10_000_u32 {
            let path = directory.join(format!("degu-fragment-lab-{process}-{attempt}.wgsl"));
            match OpenOptions::new().write(true).create_new(true).open(&path) {
                Ok(mut file) => {
                    file.write_all(source.as_bytes())?;
                    file.flush()?;
                    return Ok(Self { path });
                }
                Err(error) if error.kind() == io::ErrorKind::AlreadyExists => continue,
                Err(error) => return Err(error),
            }
        }
        Err(io::Error::new(
            io::ErrorKind::AlreadyExists,
            "could not allocate a unique working file",
        ))
    }

    fn path(&self) -> &Path {
        &self.path
    }

    fn read(&self) -> io::Result<String> {
        fs::read_to_string(&self.path)
    }
}

fn read_working_file(working: &WorkingFile, file_error: &mut Option<String>) -> Option<String> {
    match working.read() {
        Ok(source) => {
            *file_error = None;
            Some(source)
        }
        Err(error) => {
            let message = error.to_string();
            eprintln!(
                "Could not read fragment lab working file {}: {message}",
                working.path().display()
            );
            *file_error = Some(message);
            None
        }
    }
}

fn format_diagnostic(diagnostic: &FragmentMaterialDiagnostic) -> String {
    let location = diagnostic
        .location
        .map(|location| format!(" at line {}, column {}", location.line, location.column))
        .unwrap_or_default();
    format!(
        "{} {} error{location}: {}",
        diagnostic.code.as_str(),
        diagnostic.phase.as_str(),
        diagnostic.message
    )
}

fn title(scene: &Scene, file_error: bool) -> String {
    let readout = scene.readout();
    let state = if file_error {
        "File error"
    } else {
        match readout.state {
            State::Applied => "Applied",
            State::Pending => "Compiling",
            State::Rejected => "Rejected",
        }
    };
    format!(
        "DEGU 020 | Fragment lab | Split {:.0}% | {state}",
        readout.split * 100.0
    )
}

struct NativeFragmentLab {
    lesson: Lesson,
    working: WorkingFile,
    file_error: Option<String>,
    title: String,
}

impl NativeFragmentLab {
    fn refresh_title(&mut self) {
        self.title = title(&self.lesson.scene, self.file_error.is_some());
    }

    fn reload_from_file(&mut self, view: &mut View) -> Result<(), ViewError> {
        let Some(source) = read_working_file(&self.working, &mut self.file_error) else {
            return Ok(());
        };
        let result = self.lesson.apply_source_now(view, source)?;
        match result {
            FragmentMaterialResult::Installed => println!(
                "Applied fragment lab source from {}.",
                self.working.path().display()
            ),
            FragmentMaterialResult::Superseded => println!("Fragment lab source was superseded."),
            FragmentMaterialResult::Rejected(diagnostic) => {
                eprintln!(
                    "Fragment material rejected: {}",
                    format_diagnostic(&diagnostic)
                );
            }
        }
        Ok(())
    }

    fn apply_starter(&mut self, view: &mut View) -> Result<(), ViewError> {
        let result = self.lesson.apply_starter_now(view)?;
        self.file_error = None;
        match result {
            FragmentMaterialResult::Installed => println!(
                "Applied built-in starter shader. Working file unchanged: {}",
                self.working.path().display()
            ),
            FragmentMaterialResult::Superseded => println!("Fragment lab starter was superseded."),
            FragmentMaterialResult::Rejected(diagnostic) => {
                eprintln!(
                    "Fragment material rejected: {}",
                    format_diagnostic(&diagnostic)
                );
            }
        }
        Ok(())
    }
}

impl NativeLesson for NativeFragmentLab {
    fn initial_title(&self) -> Option<String> {
        Some(self.title.clone())
    }

    fn key_pressed(
        &mut self,
        key: Key<&str>,
        view: &mut View,
    ) -> Result<Option<Redraw>, ViewError> {
        match key {
            Key::Named(NamedKey::ArrowLeft) => self.lesson.scene.nudge_split(-1),
            Key::Named(NamedKey::ArrowRight) => self.lesson.scene.nudge_split(1),
            Key::Named(NamedKey::F5) => self.reload_from_file(view)?,
            Key::Character("r" | "R") => self.apply_starter(view)?,
            _ => return Ok(None),
        }
        self.refresh_title();
        Ok(Some(Redraw::Title(self.title.clone())))
    }

    fn prepare_frame(&mut self, view: &mut View, _: [u32; 2], _: f32) -> Result<(), ViewError> {
        self.lesson.prepare(view)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use degu_gfx::{
        FragmentMaterialDiagnosticCode, FragmentMaterialLocation, FragmentMaterialPhase,
    };
    use std::time::{SystemTime, UNIX_EPOCH};

    use crate::scenes::fragment_lab::Data;

    fn cleanup(path: &Path) {
        let _ = fs::remove_file(path);
    }

    #[test]
    fn title_reports_split_and_brief_state() {
        let mut scene = Scene::new(Data::load(), super::super::STARTER_SOURCE);
        assert_eq!(
            title(&scene, false),
            "DEGU 020 | Fragment lab | Split 50% | Applied"
        );
        assert!(scene.set_split(0.33));
        assert_eq!(
            title(&scene, false),
            "DEGU 020 | Fragment lab | Split 33% | Applied"
        );
        assert_eq!(
            title(&scene, true),
            "DEGU 020 | Fragment lab | Split 33% | File error"
        );
        let request = scene.begin_apply();
        assert_eq!(
            title(&scene, false),
            "DEGU 020 | Fragment lab | Split 33% | Compiling"
        );
        scene.cancel_apply(request);
        let request = scene.begin_apply();
        scene.finish_apply(
            request,
            "broken".into(),
            &FragmentMaterialResult::Rejected(FragmentMaterialDiagnostic {
                code: FragmentMaterialDiagnosticCode::Module,
                phase: FragmentMaterialPhase::Module,
                message: "expected `;`".into(),
                location: Some(FragmentMaterialLocation { line: 8, column: 5 }),
            }),
        );
        assert_eq!(
            title(&scene, false),
            "DEGU 020 | Fragment lab | Split 33% | Rejected"
        );
    }

    #[test]
    fn diagnostic_text_includes_code_phase_message_and_optional_location() {
        let located = FragmentMaterialDiagnostic {
            code: FragmentMaterialDiagnosticCode::Module,
            phase: FragmentMaterialPhase::Module,
            message: "expected `;`".into(),
            location: Some(FragmentMaterialLocation { line: 8, column: 5 }),
        };
        let text = format_diagnostic(&located);
        assert!(text.contains("FRAGMENT_MATERIAL_MODULE_ERROR"));
        assert!(text.contains("module"));
        assert!(text.contains("line 8"));
        assert!(text.contains("column 5"));
        assert!(text.contains("expected `;`"));
        let no_location = FragmentMaterialDiagnostic {
            location: None,
            ..located
        };
        let text = format_diagnostic(&no_location);
        assert!(text.contains("FRAGMENT_MATERIAL_MODULE_ERROR"));
        assert!(text.contains("module"));
        assert!(!text.contains("line "));
        assert!(text.contains("expected `;`"));
    }

    #[test]
    fn working_file_is_unique_and_can_retry_after_a_read_error() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let source = format!("// unique test source {stamp}\n");
        let first = WorkingFile::create(&source).unwrap();
        let second = WorkingFile::create(&source).unwrap();
        assert_ne!(first.path(), second.path());
        assert_eq!(first.path().parent(), Some(std::env::temp_dir().as_path()));
        assert_eq!(first.read().unwrap(), source);

        let mut file_error = None;
        assert_eq!(read_working_file(&first, &mut file_error).unwrap(), source);
        assert_eq!(file_error, None);
        cleanup(first.path());
        assert_eq!(read_working_file(&first, &mut file_error), None);
        assert!(
            file_error
                .as_ref()
                .is_some_and(|message| !message.is_empty())
        );
        fs::write(first.path(), "// corrected source\n").unwrap();
        assert_eq!(
            read_working_file(&first, &mut file_error).unwrap(),
            "// corrected source\n"
        );
        assert_eq!(file_error, None);

        cleanup(first.path());
        cleanup(second.path());
    }
}
