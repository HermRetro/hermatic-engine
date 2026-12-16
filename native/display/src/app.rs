use crate::{gpu::Gpu, input::Controls, layout::Scale, software::Software, Size, WindowRef};
use std::{
    env,
    num::NonZeroU64,
    sync::Arc,
    time::{Duration, Instant},
};
use winit::{
    application::ApplicationHandler,
    event::WindowEvent,
    event_loop::{ActiveEventLoop, ControlFlow, EventLoop},
    keyboard::{KeyCode, PhysicalKey},
    raw_window_handle::{HasDisplayHandle, RawDisplayHandle},
    window::{Fullscreen, Window, WindowId},
};

const INTERVAL: Duration = Duration::from_nanos(1_000_000_000 / 60);

#[derive(PartialEq)]
enum Mode {
    Auto,
    Gpu,
    Software,
}

enum Renderer {
    Gpu(Box<Gpu>),
    Software(Box<Software>),
}

impl Renderer {
    fn create(window: WindowRef, source: Size, mode: &Mode) -> Result<Self, String> {
        if *mode != Mode::Software {
            match Gpu::new(window.clone(), source) {
                Ok(gpu) => return Ok(Self::Gpu(Box::new(gpu))),
                Err(e) if *mode == Mode::Gpu => return Err(e),
                Err(e) => eprintln!("GPU unavailable ({e}), using software presentation"),
            }
        }
        Software::new(window).map(Box::new).map(Self::Software)
    }
}

pub fn start<F>(title: &str, source: Size, frame: F) -> Result<(), String>
where
    F: FnMut(f64, u32, &mut [u8]) -> Result<(), String>,
{
    let mode = match env::var("HERMATIC_DISPLAY").as_deref() {
        Ok("software") => Mode::Software,
        Ok("gpu") => Mode::Gpu,
        Ok("auto") | Err(env::VarError::NotPresent) => Mode::Auto,
        _ => return Err("Expected HERMATIC_DISPLAY=auto, gpu or software".into()),
    };
    let scale = match env::var("HERMATIC_SCALE").as_deref() {
        Ok("integer") | Err(env::VarError::NotPresent) => Scale::Integer,
        Ok("fit") => Scale::Fit,
        _ => return Err("Expected HERMATIC_SCALE=integer or fit".into()),
    };
    let remaining = env::var_os("HERMATIC_MAX_FRAMES")
        .map(|n| {
            n.to_string_lossy()
                .parse::<NonZeroU64>()
                .map(NonZeroU64::get)
        })
        .transpose()
        .map_err(|_| "Expected a positive HERMATIC_MAX_FRAMES")?;
    let hidden = env::var("HERMATIC_HIDDEN").as_deref() == Ok("1");
    if hidden && remaining.is_none() {
        return Err("A hidden smoke test requires HERMATIC_MAX_FRAMES".into());
    }
    let mut app = App {
        title,
        source,
        frame: Some(frame),
        hidden,
        mode,
        scale,
        remaining,
        pixels: vec![0; (source.width * source.height * 4) as usize],
        window: None,
        renderer: None,
        error: None,
        keys: if hidden {
            Controls::default()
        } else {
            Controls::connect()
        },
        focused: true,
        occluded: false,
        last: None,
        next: Instant::now(),
    };
    let events = EventLoop::new().map_err(|e| e.to_string())?;
    events.run_app(&mut app).map_err(|e| e.to_string())?;
    app.error.map_or(Ok(()), Err)
}

struct App<'a, F> {
    title: &'a str,
    source: Size,
    frame: Option<F>,
    pixels: Vec<u8>,
    mode: Mode,
    scale: Scale,
    hidden: bool,
    remaining: Option<u64>,
    window: Option<WindowRef>,
    renderer: Option<Renderer>,
    error: Option<String>,
    keys: Controls,
    focused: bool,
    occluded: bool,
    last: Option<Instant>,
    next: Instant,
}

impl<F> App<'_, F>
where
    F: FnMut(f64, u32, &mut [u8]) -> Result<(), String>,
{
    fn open(&mut self, events: &ActiveEventLoop) -> Result<(), String> {
        if self.hidden {
            let display = events.display_handle().map_err(|e| e.to_string())?;
            if matches!(display.as_raw(), RawDisplayHandle::Wayland(_)) {
                return Err("Hidden display tests require X11 on Linux".into());
            }
        }
        let monitor = events
            .primary_monitor()
            .or_else(|| events.available_monitors().next());
        let size = monitor.map_or(self.source, |m| {
            self.scale.initial(self.source, m.size(), m.scale_factor())
        });
        let attrs = Window::default_attributes()
            .with_title(self.title)
            .with_inner_size(size)
            .with_visible(!self.hidden)
            .with_active(!self.hidden);
        let window = Arc::new(events.create_window(attrs).map_err(|e| e.to_string())?);
        self.renderer = Some(Renderer::create(window.clone(), self.source, &self.mode)?);
        self.window = Some(window);
        self.focused = true;
        self.occluded = false;
        self.reset_clock();
        Ok(())
    }

    fn reset_clock(&mut self) {
        self.last = None;
        self.next = Instant::now();
    }

    fn redraw(&mut self, window: &WindowRef, events: &ActiveEventLoop) -> Result<(), String> {
        let size = window.inner_size();
        if self.occluded || size.width == 0 || size.height == 0 {
            return Ok(());
        }
        let now = Instant::now();
        // An exposed background window may need the old frame again. Avoid
        // advancing simulation or consuming buffered inputs while unfocused.
        if self.focused || self.last.is_none() {
            let dt = self
                .last
                .replace(now)
                .map_or(0., |t| now.duration_since(t).as_secs_f64().min(0.1));
            self.next = (self.next + INTERVAL).clamp(now, now + INTERVAL);
            if let Some(frame) = self.frame.as_mut() {
                frame(dt, self.keys.sample(), &mut self.pixels)?;
            }
        }

        let view = self.scale.viewport(size, self.source);
        let presented = match self.renderer.as_mut() {
            Some(Renderer::Gpu(gpu)) => match gpu.draw(window, size, view, &self.pixels) {
                Err(e) if self.mode == Mode::Auto => {
                    eprintln!("GPU presentation failed ({e}), using software presentation");
                    self.renderer = None;
                    let mut software = Software::new(window.clone())?;
                    let result = software.draw(size, self.source, view, &self.pixels)?;
                    self.renderer = Some(Renderer::Software(Box::new(software)));
                    result
                }
                other => other?,
            },
            Some(Renderer::Software(software)) => {
                software.draw(size, self.source, view, &self.pixels)?
            }
            None => return Ok(()),
        };
        if presented {
            if let Some(count) = self.remaining.as_mut() {
                *count -= 1;
                if *count == 0 {
                    events.exit();
                }
            }
        }
        Ok(())
    }

    fn fail(&mut self, events: &ActiveEventLoop, error: String) {
        self.error = Some(error);
        events.exit();
    }
}

impl<F> ApplicationHandler for App<'_, F>
where
    F: FnMut(f64, u32, &mut [u8]) -> Result<(), String>,
{
    fn exiting(&mut self, _: &ActiveEventLoop) {
        // macOS can terminate without returning from run_app. Drop the game
        // here while its save writer can still finish the last atomic rename.
        self.frame.take();
    }

    fn resumed(&mut self, events: &ActiveEventLoop) {
        if self.window.is_none() {
            if let Err(error) = self.open(events) {
                self.fail(events, error);
            }
        }
    }

    fn suspended(&mut self, _: &ActiveEventLoop) {
        self.renderer = None;
        self.window = None;
        self.keys.blur();
    }

    fn window_event(&mut self, events: &ActiveEventLoop, id: WindowId, event: WindowEvent) {
        if events.exiting() {
            return;
        }
        let Some(window) = self.window.clone().filter(|w| w.id() == id) else {
            return;
        };
        match event {
            WindowEvent::CloseRequested => events.exit(),
            WindowEvent::Resized(size) => {
                if self.focused && (size.width == 0 || size.height == 0) {
                    self.reset_clock();
                }
                window.request_redraw();
            }
            WindowEvent::Occluded(value) if !self.hidden => {
                self.occluded = value;
                if self.focused {
                    self.reset_clock();
                }
            }
            WindowEvent::Focused(value) if !self.hidden && self.focused != value => {
                self.focused = value;
                self.reset_clock();
                if !value {
                    self.keys.blur();
                }
                window.request_redraw();
            }
            WindowEvent::KeyboardInput {
                event,
                is_synthetic: false,
                ..
            } if self.focused && !event.repeat => {
                let pressed = event.state.is_pressed();
                match event.physical_key {
                    PhysicalKey::Code(KeyCode::F11) if !self.hidden && pressed => {
                        let enter = window.fullscreen().is_none();
                        window.set_fullscreen(enter.then_some(Fullscreen::Borderless(None)));
                    }
                    PhysicalKey::Code(code) => self.keys.key(code, pressed),
                    _ => (),
                }
            }
            WindowEvent::RedrawRequested => {
                if let Err(error) = self.redraw(&window, events) {
                    self.fail(events, error);
                }
            }
            _ => (),
        }
    }

    fn about_to_wait(&mut self, events: &ActiveEventLoop) {
        events.set_control_flow(ControlFlow::Wait);
        let Some(window) = &self.window else {
            return;
        };
        let size = window.inner_size();
        if !self.focused || self.occluded || size.width == 0 || size.height == 0 {
            return;
        }
        if Instant::now() >= self.next {
            window.request_redraw();
        } else {
            events.set_control_flow(ControlFlow::WaitUntil(self.next));
        }
    }
}
