//! One interpreter per game. No browser, Node.js, module loader or arbitrary file access.
use crate::{graphics, storage::Storage, Game};
use hermatic_audio::Audio;
use rquickjs::{function::Func, CatchResultExt, Context, Ctx, Exception, Function, Runtime};
use std::{
    cell::{Cell, RefCell},
    rc::Rc,
    time::{Duration, Instant},
};

pub struct Player {
    context: Context,
    deadline: Rc<Cell<Instant>>,
    collect_at: Cell<usize>,
    collect_count: Cell<usize>,
    capture: bool,
    surfaces: graphics::Pool,
}

fn install<'js>(
    ctx: &Ctx<'js>,
    pool: &graphics::Pool,
    store: Storage,
    silent: bool,
) -> rquickjs::Result<()> {
    graphics::install(ctx, pool)?;
    let global = ctx.globals();
    let audio = RefCell::new(Audio::new());
    global.set(
        "__hermaticAudio",
        Func::from(move |json: String| {
            if !silent {
                audio.borrow_mut().play(&json);
            }
        }),
    )?;
    global.set("__traverse", Func::from(hermatic_traverse::step))?;
    let start = Instant::now();
    global.set(
        "__now",
        Func::from(move || start.elapsed().as_secs_f64() * 1000.0),
    )?;
    let store = Rc::new(RefCell::new(store));
    let reader = store.clone();
    global.set(
        "__get",
        Func::from(move |key: String| reader.borrow().get(&key)),
    )?;
    global.set(
        "__set",
        Func::from(move |ctx: Ctx<'js>, key: String, value: Option<String>| {
            store
                .borrow_mut()
                .set(key, value)
                .map_err(|_| Exception::throw_message(&ctx, "Failed to write game save"))
        }),
    )?;
    Ok(())
}

impl Player {
    pub fn open(game: &Game, headless: bool) -> Result<Self, String> {
        let runtime = Runtime::new().map_err(|e| e.to_string())?;
        runtime.set_memory_limit(128 * 1024 * 1024);
        runtime.set_max_stack_size(1024 * 1024);
        let deadline = Rc::new(Cell::new(Instant::now() + Duration::from_secs(15)));
        let limit = deadline.clone();
        runtime.set_interrupt_handler(Some(Box::new(move || Instant::now() > limit.get())));
        let context = Context::full(&runtime).map_err(|e| e.to_string())?;
        let surfaces = graphics::Pool::default();
        let store = if headless {
            Storage::default()
        } else {
            Storage::open(&game.id)
        };
        context.with(|ctx| {
            install(&ctx, &surfaces, store, headless)
                .catch(&ctx)
                .map_err(|e| e.to_string())?;
            ctx.eval::<(), _>(game.source.as_bytes())
                .catch(&ctx)
                .map_err(|e| e.to_string())
        })?;
        Ok(Self {
            context,
            surfaces,
            deadline,
            collect_at: Cell::new(12 << 20),
            collect_count: Cell::new(1024),
            capture: headless,
        })
    }

    pub fn frame(&self, dt: f64, keys: u32, buffer: &mut [u8]) -> Result<(), String> {
        self.deadline.set(Instant::now() + Duration::from_secs(5));
        let id: u32 = self.context.with(|ctx| {
            let draw: Function = ctx
                .globals()
                .get("__frame")
                .catch(&ctx)
                .map_err(|e| e.to_string())?;
            let id = draw
                .call((dt, keys))
                .catch(&ctx)
                .map_err(|e| e.to_string())?;
            // Surface storage is outside the JavaScript heap. Do not wait for
            // heap pressure before collecting cyclic canvas/context pairs.
            if self.bytes() >= self.collect_at.get()
                || self.surfaces.borrow().count() >= self.collect_count.get()
            {
                ctx.run_gc();
                ctx.drain_jobs().map_err(|e| e.to_string())?;
                self.collect_at.set(self.bytes() + (12 << 20));
                self.collect_count
                    .set(self.surfaces.borrow().count() + 1024);
            }
            ctx.drain_jobs().map_err(|e| e.to_string())?;
            Ok::<u32, String>(id)
        })?;
        if self.capture {
            self.surfaces.borrow().output(id, buffer);
        } else {
            self.surfaces.borrow().present(id, buffer);
        }
        Ok(())
    }

    pub fn snapshot(&self) -> Result<serde_json::Value, String> {
        let state: String = self.context.with(|ctx| {
            ctx.eval("JSON.stringify(globalThis.__inspect?.() ?? {})")
                .catch(&ctx)
                .map_err(|e| e.to_string())
        })?;
        serde_json::from_str(&state).map_err(|e| e.to_string())
    }

    pub fn bytes(&self) -> usize {
        self.surfaces.borrow().bytes()
    }
}
