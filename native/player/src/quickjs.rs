//! QuickJS makes small programs. It interprets the scripts and starts at once.
use crate::{host::Host, Scripts, FRAME, INSPECT, MEMORY, START};
use rquickjs::{
    function::{Func, Rest},
    CatchResultExt, CaughtError, Context, Ctx, Exception, Function, Runtime, TypedArray,
};
use std::{cell::Cell, rc::Rc, time::Instant};

pub struct QuickJs {
    context: Context,
    host: Rc<Host>,
    deadline: Rc<Cell<Instant>>,
    collect_at: usize,
    collect_count: usize,
}

fn install<'js>(ctx: &Ctx<'js>, host: &Rc<Host>) -> rquickjs::Result<()> {
    let global = ctx.globals();
    let shared = host.clone();
    global.set(
        "__resize",
        Func::from(move |ctx: Ctx<'js>, id: u32, w: u32, h: u32| {
            shared
                .surfaces
                .borrow_mut()
                .resize(id, w, h)
                .map_err(|s| Exception::throw_range(&ctx, &s))
        }),
    )?;
    let shared = host.clone();
    global.set(
        "__remove",
        Func::from(move |id: u32| shared.surfaces.borrow_mut().remove(id)),
    )?;
    let shared = host.clone();
    global.set(
        "__fill",
        Func::from(
            move |id: u32, x: i32, y: i32, w: i32, h: i32, rgba: u32, mode: u32| {
                shared
                    .surfaces
                    .borrow_mut()
                    .fill(id, x, y, w, h, rgba, mode)
            },
        ),
    )?;
    let shared = host.clone();
    global.set(
        "__blit",
        Func::from(move |dst: u32, src: u32, args: Rest<i32>| {
            if let Ok(args) = args.0.try_into() {
                shared.blit(dst, src, args);
            }
        }),
    )?;
    let shared = host.clone();
    global.set(
        "__read",
        Func::from(
            move |ctx: Ctx<'js>, id: u32, x: i32, y: i32, w: u32, h: u32| {
                let bytes = shared.surfaces.borrow().read_pixels(id, x, y, w, h);
                TypedArray::new(ctx, bytes)
            },
        ),
    )?;
    let shared = host.clone();
    global.set(
        "__write",
        Func::from(
            move |id: u32, x: i32, y: i32, w: u32, h: u32, data: TypedArray<'js, u8>| {
                // SAFETY: the view is live on this thread, with no re-entry into JS
                // or retention of the borrowed bytes during the synchronous copy.
                if let Some(bytes) = unsafe { data.as_bytes() } {
                    shared
                        .surfaces
                        .borrow_mut()
                        .write_pixels(id, x, y, w, h, bytes);
                }
            },
        ),
    )?;
    let shared = host.clone();
    global.set(
        "__hermaticAudio",
        Func::from(move |json: String| shared.play(&json)),
    )?;
    global.set("__traverse", Func::from(hermatic_traverse::step))?;
    let shared = host.clone();
    global.set("__now", Func::from(move || shared.now()))?;
    let shared = host.clone();
    global.set("__get", Func::from(move |key: String| shared.get(&key)))?;
    let shared = host.clone();
    global.set(
        "__set",
        Func::from(move |ctx: Ctx<'js>, key: String, value: Option<String>| {
            shared
                .set(key, value)
                .map_err(|s| Exception::throw_message(&ctx, s))
        }),
    )?;
    Ok(())
}

/// Says what went wrong. QuickJS throws null when no memory is left for an error.
fn explain(error: CaughtError) -> String {
    match error {
        CaughtError::Value(value) if value.is_null() => "Error: out of memory".into(),
        error => error.to_string(),
    }
}

/// Runs promises and finalizers. What they throw ends the game as well.
fn run_jobs(ctx: &Ctx) -> Result<(), String> {
    ctx.drain_jobs().map_err(|error| {
        let error = error.into_value(ctx).map(|error| ctx.throw(error));
        explain(CaughtError::from_error(ctx, error.unwrap_or_else(|e| e)))
    })
}

impl Scripts for QuickJs {
    fn open(source: &str, host: Rc<Host>) -> Result<Self, String> {
        let runtime = Runtime::new().map_err(|e| e.to_string())?;
        runtime.set_memory_limit(MEMORY);
        runtime.set_max_stack_size(1024 * 1024);
        let deadline = Rc::new(Cell::new(Instant::now() + START));
        let limit = deadline.clone();
        runtime.set_interrupt_handler(Some(Box::new(move || Instant::now() > limit.get())));
        let context = Context::full(&runtime).map_err(|e| e.to_string())?;
        context.with(|ctx| {
            install(&ctx, &host).catch(&ctx).map_err(explain)?;
            ctx.eval::<(), _>(source).catch(&ctx).map_err(explain)
        })?;
        Ok(Self {
            context,
            host,
            deadline,
            collect_at: 12 << 20,
            collect_count: 1024,
        })
    }

    fn frame(&mut self, elapsed: f64, keys: u32) -> Result<u32, String> {
        self.deadline.set(Instant::now() + FRAME);
        self.context.with(|ctx| {
            let draw: Function = ctx.globals().get("__frame").catch(&ctx).map_err(explain)?;
            let id = draw.call((elapsed, keys)).catch(&ctx).map_err(explain)?;
            // Surface storage is outside the JavaScript heap. Do not wait for
            // heap pressure before collecting cyclic canvas/context pairs.
            let held = || {
                let surfaces = self.host.surfaces.borrow();
                (surfaces.bytes(), surfaces.count())
            };
            let (bytes, count) = held();
            if bytes >= self.collect_at || count >= self.collect_count {
                ctx.run_gc();
                run_jobs(&ctx)?;
                let (bytes, count) = held();
                self.collect_at = bytes + (12 << 20);
                self.collect_count = count + 1024;
            }
            run_jobs(&ctx)?;
            Ok(id)
        })
    }

    fn inspect(&mut self) -> Result<String, String> {
        self.context
            .with(|ctx| ctx.eval(INSPECT).catch(&ctx).map_err(explain))
    }
}
