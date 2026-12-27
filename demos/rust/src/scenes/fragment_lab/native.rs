use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};

use degu_gfx::{FragmentMaterialDiagnostic, FragmentMaterialResult, View, ViewError};
use winit::keyboard::{Key, NamedKey};

use crate::native::{NativeEntry, NativeLesson, Redraw};

use super::{ExampleReadout, Lesson, Scene, State, examples_readout};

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
        let examples = examples_readout();
        for line in example_menu_lines(&examples) {
            println!("{line}");
        }
        let title = title(&lesson.scene, false);
        Ok(Box::new(NativeFragmentLab {
            lesson,
            working,
            examples,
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
        // Never reuse a path within this process, even after a file was removed.
        // Parallel tests or remounts can otherwise observe a newly created empty file
        // between create_new and write_all.
        static NEXT_SEQUENCE: AtomicU64 = AtomicU64::new(1);
        let sequence = NEXT_SEQUENCE.fetch_add(1, Ordering::Relaxed);
        let directory = std::env::temp_dir();
        let process = std::process::id();
        for attempt in 0..10_000_u32 {
            let path = directory.join(format!(
                "degu-fragment-lab-{process}-{sequence}-{attempt}.wgsl"
            ));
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

    fn write(&self, source: &str) -> io::Result<()> {
        fs::write(&self.path, source.as_bytes())
    }
}

fn example_menu_lines(examples: &[ExampleReadout]) -> Vec<String> {
    let mut lines = vec![format!(
        "Examples: press 1-{} to replace the working file with a shared shader and apply it.",
        examples.len()
    )];
    for (index, example) in examples.iter().enumerate() {
        lines.push(format!(
            "  {}. {} — {}",
            index + 1,
            example.title,
            example.description
        ));
    }
    lines
}

fn example_number(text: &str) -> Option<usize> {
    match text {
        "1" => Some(0),
        "2" => Some(1),
        "3" => Some(2),
        "4" => Some(3),
        "5" => Some(4),
        "6" => Some(5),
        _ => None,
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
    examples: Vec<ExampleReadout>,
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

    fn load_example(&mut self, view: &mut View, index: usize) -> Result<(), ViewError> {
        let Some(example) = self.examples.get(index) else {
            return Ok(());
        };
        let source = example.source;
        let title = example.title.clone();
        let description = example.description.clone();
        if let Err(error) = self.working.write(source) {
            let message = error.to_string();
            eprintln!(
                "Could not write fragment lab working file {}: {message}",
                self.working.path().display()
            );
            self.file_error = Some(message);
            return Ok(());
        }
        self.file_error = None;
        println!("Loaded example {}: {title} — {description}", index + 1);
        println!("Working file updated: {}", self.working.path().display());
        let result = self.lesson.apply_source_now(view, source.to_string())?;
        match result {
            FragmentMaterialResult::Installed => {
                println!("Applied example {}: {title}.", index + 1)
            }
            FragmentMaterialResult::Superseded => println!("Fragment lab example was superseded."),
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
            Key::Character(text) => {
                if let Some(index) = example_number(text) {
                    self.load_example(view, index)?;
                } else if matches!(text, "r" | "R") {
                    self.apply_starter(view)?;
                } else {
                    return Ok(None);
                }
            }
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
    fn examples_menu_and_number_keys_map_to_the_shared_shaders() {
        let examples = examples_readout();
        let lines = example_menu_lines(&examples);
        assert_eq!(lines.len(), examples.len() + 1);
        assert!(lines[0].contains("1-6"));
        assert!(lines[0].contains("working file"));
        assert!(lines[1].contains("1. Concentric waves"));
        assert!(lines[1].contains(&examples[0].description));
        assert!(lines[6].contains("6. UV map"));
        assert!(lines[6].contains(&examples[5].description));
        for (index, expected) in (0..6).zip([Some(0), Some(1), Some(2), Some(3), Some(4), Some(5)])
        {
            let key = (b'1' + index as u8) as char;
            assert_eq!(example_number(&key.to_string()), expected);
        }
        for text in ["0", "7", "10", "r", "R", ""] {
            assert_eq!(example_number(text), None);
        }
    }

    #[test]
    fn working_file_replace_keeps_the_example_for_f5_reload() {
        let source = format!(
            "// original test source {}\n",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        );
        let working = WorkingFile::create(&source).unwrap();
        let example = &examples_readout()[0];
        working.write(example.source).unwrap();
        assert_eq!(working.read().unwrap(), example.source);
        let mut file_error = Some("stale error".into());
        assert_eq!(
            read_working_file(&working, &mut file_error).unwrap(),
            example.source
        );
        assert_eq!(file_error, None);
        cleanup(working.path());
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
