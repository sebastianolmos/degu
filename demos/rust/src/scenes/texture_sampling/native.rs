use std::{io, sync::mpsc, thread};

use degu_gfx::{
    TextureAddress, TextureColorSpace, TextureFilter, TextureImage, TextureLoad, TextureSampling,
    View, ViewError,
};
use winit::{
    event_loop::EventLoopProxy,
    keyboard::{Key, NamedKey},
};

use super::{Chart, TextureDemo, fit_square};
use crate::native::{NativeEntry, NativeLesson, Redraw};

pub(crate) const ENTRY: NativeEntry = NativeEntry {
    key: "texture-sampling",
    title: "DEGU 014 | Texture sampling",
    size: [640, 640],
    mount: |view| Ok(Box::new(NativeTexture::new(view)?)),
};

type DecodeResult = Result<TextureImage, ViewError>;

fn decode_on_worker(
    chart: Chart,
    wake: impl FnOnce() + Send + 'static,
) -> io::Result<mpsc::Receiver<DecodeResult>> {
    let (sender, receiver) = mpsc::channel();
    thread::Builder::new()
        .name("texture-chart".into())
        .spawn(move || {
            if sender.send(chart.decode()).is_ok() {
                wake();
            }
        })?;
    Ok(receiver)
}

enum LoadStatus {
    Loading,
    Ready,
    Failed,
}

struct NativeTexture {
    lesson: TextureDemo,
    wake: Option<EventLoopProxy<()>>,
    pending: Option<(TextureLoad, mpsc::Receiver<DecodeResult>)>,
    started: bool,
    requested: Chart,
    displayed: Option<Chart>,
    status: LoadStatus,
    title_changed: bool,
    uv_tenths: u8,
    sampling: TextureSampling,
    color_space: TextureColorSpace,
}

impl NativeTexture {
    fn new(view: &mut View) -> Result<Self, ViewError> {
        Ok(Self {
            lesson: TextureDemo::new(view)?,
            wake: None,
            pending: None,
            started: false,
            requested: Chart::Png,
            displayed: None,
            status: LoadStatus::Loading,
            title_changed: false,
            uv_tenths: 10,
            sampling: TextureSampling::default(),
            color_space: TextureColorSpace::default(),
        })
    }

    fn request(&mut self, view: &mut View, chart: Chart) {
        self.started = true;
        self.requested = chart;
        self.pending = None;
        let load = self.lesson.begin_load(view);
        let proxy = self.wake.as_ref().expect("native lesson started").clone();
        match decode_on_worker(chart, move || {
            let _ = proxy.send_event(());
        }) {
            Ok(receiver) => {
                self.pending = Some((load, receiver));
                self.status = LoadStatus::Loading;
            }
            Err(error) => self.load_failed(error),
        }
    }

    fn load_failed(&mut self, error: impl std::fmt::Display) {
        eprintln!("Could not load {}. {error}", chart_name(self.requested));
        self.status = LoadStatus::Failed;
        self.title_changed = true;
    }

    fn finish_pending(&mut self, view: &mut View) {
        let Some((_, receiver)) = &self.pending else {
            return;
        };
        let result = match receiver.try_recv() {
            Ok(result) => result,
            Err(mpsc::TryRecvError::Empty) => return,
            Err(mpsc::TryRecvError::Disconnected) => Err(ViewError::InvalidTexture(
                "decoder stopped before returning the chart".into(),
            )),
        };
        let (load, _) = self.pending.take().expect("received the pending load");
        match view.finish_texture_load(load, result) {
            Ok(true) => {
                self.displayed = Some(self.requested);
                self.status = LoadStatus::Ready;
            }
            Ok(false) => return,
            Err(error) => self.load_failed(error),
        }
        self.title_changed = true;
    }

    fn apply_settings(&self, view: &mut View) -> Result<(), ViewError> {
        view.set_texture_uv_scale([f32::from(self.uv_tenths) / 10.0; 2])?;
        view.set_texture_sampling(self.sampling);
        view.set_texture_color_space(self.color_space);
        Ok(())
    }

    fn title(&self) -> String {
        let requested = chart_name(self.requested);
        let showing = self.displayed.map(chart_name).unwrap_or("placeholder");
        let state = match self.status {
            LoadStatus::Loading => format!("Loading {requested}, showing {showing}"),
            LoadStatus::Ready => format!("Showing {showing}"),
            LoadStatus::Failed => format!("Could not load {requested}, showing {showing}"),
        };
        let TextureSampling { address, filter } = self.sampling;
        let interpretation = match self.color_space {
            TextureColorSpace::Srgb => "Color (sRGB)",
            TextureColorSpace::Linear => "Linear data",
        };
        let uv = f32::from(self.uv_tenths) / 10.0;
        format!("DEGU 014 | UV {uv:.1} | {address:?} | {filter:?} | {interpretation} | {state}")
    }
}

fn chart_name(chart: Chart) -> &'static str {
    match chart {
        Chart::Png => "PNG",
        Chart::Jpeg => "JPEG",
    }
}

impl NativeLesson for NativeTexture {
    fn start(&mut self, _: &mut View, wake: EventLoopProxy<()>) {
        self.wake = Some(wake);
    }

    fn initial_title(&self) -> Option<String> {
        Some(self.title())
    }

    fn frame_title(&mut self) -> Option<String> {
        std::mem::take(&mut self.title_changed).then(|| self.title())
    }

    fn prepare_frame(&mut self, view: &mut View, _: [u32; 2], _: f32) -> Result<(), ViewError> {
        if self.started {
            self.finish_pending(view);
        } else {
            self.request(view, Chart::Png);
        }
        let size = view.drawable_size();
        fit_square(view, size)
    }

    fn key_pressed(
        &mut self,
        key: Key<&str>,
        view: &mut View,
    ) -> Result<Option<Redraw>, ViewError> {
        match key {
            Key::Named(NamedKey::ArrowLeft) => self.uv_tenths = self.uv_tenths.saturating_sub(1),
            Key::Named(NamedKey::ArrowRight) => self.uv_tenths = (self.uv_tenths + 1).min(20),
            Key::Character("a" | "A") => {
                self.sampling.address = match self.sampling.address {
                    TextureAddress::Clamp => TextureAddress::Repeat,
                    TextureAddress::Repeat => TextureAddress::Clamp,
                };
            }
            Key::Character("f" | "F") => {
                self.sampling.filter = match self.sampling.filter {
                    TextureFilter::Nearest => TextureFilter::Linear,
                    TextureFilter::Linear => TextureFilter::Nearest,
                };
            }
            Key::Character("c" | "C") => {
                self.color_space = match self.color_space {
                    TextureColorSpace::Srgb => TextureColorSpace::Linear,
                    TextureColorSpace::Linear => TextureColorSpace::Srgb,
                };
            }
            Key::Character("i" | "I") => self.request(
                view,
                match self.requested {
                    Chart::Png => Chart::Jpeg,
                    Chart::Jpeg => Chart::Png,
                },
            ),
            Key::Character("r" | "R") => {
                self.uv_tenths = 10;
                self.sampling = TextureSampling::default();
                self.color_space = TextureColorSpace::default();
                self.request(view, Chart::Png);
            }
            _ => return Ok(None),
        }
        self.apply_settings(view)?;
        Ok(Some(Redraw::Title(self.title())))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn texture_worker_wakes_the_host_after_each_bundled_chart_is_ready() {
        for chart in [Chart::Png, Chart::Jpeg] {
            let (wake, notified) = mpsc::channel();
            let result = decode_on_worker(chart, move || wake.send(()).unwrap()).unwrap();
            notified.recv_timeout(Duration::from_secs(5)).unwrap();
            let image = result.try_recv().unwrap().unwrap();
            assert_eq!(image.size(), [32, 32]);
            assert_eq!(image.rgba()[(3 * 32 + 3) * 4 + 3], 255);
        }
    }
}
