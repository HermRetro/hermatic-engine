//! V8 compiles the scripts. The program is large, and heavy scripts run many times faster.
use crate::{host::Host, Scripts, FRAME, INSPECT, MEMORY, START};
use std::{
    alloc::{alloc_zeroed, dealloc, Layout},
    cell::RefCell,
    ffi::{c_char, c_void},
    process,
    ptr::null_mut,
    rc::{Rc, Weak},
    sync::{
        atomic::{AtomicUsize, Ordering},
        Arc, Condvar, Mutex, Once,
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};
use v8::{
    fast_api::{CFunction, CFunctionInfo, FastApiCallbackOptions, Int64Representation, Type},
    FunctionCallbackArguments as Args, Global, IsolateHandle, Local, PinScope, ReturnValue, Value,
};

/// V8 runs its own work in small tasks between frames. The rest waits for the next frame.
const TASKS: Duration = Duration::from_millis(1);
/// How much V8 may leave uncollected before the player makes it stop for that.
const LAG_BYTES: usize = 96 << 20;
const LAG_COUNT: usize = 4096;

pub struct V8 {
    // These go in this order. The watching thread and V8 point to `stop`, the host functions to `host`.
    watch: Watch,
    isolate: v8::OwnedIsolate,
    stop: Box<Stop>,
    host: Rc<Host>,
    collect_at: usize,
    collect_count: usize,
}

/// What stops the scripts, and why it did. V8 itself only says that somebody has.
struct Stop {
    isolate: v8::UnsafeRawIsolatePtr,
    scripts: IsolateHandle,
    context: Global<v8::Context>,
    reason: RefCell<Option<String>>,
}

impl Stop {
    fn stop(&self, reason: String) {
        self.reason.borrow_mut().get_or_insert(reason);
        self.scripts.terminate_execution();
    }
}

const FULL: &str = "Error: out of memory";

// V8 would end the process here. Stop the scripts instead, with a little room to do so once.
unsafe extern "C" fn heap_full(stop: *mut c_void, limit: usize, initial: usize) -> usize {
    // SAFETY: the player keeps this for as long as the isolate.
    let stop = unsafe { &*stop.cast::<Stop>() };
    // SAFETY: V8 calls this on the thread of the scripts.
    let used = unsafe { v8::Isolate::from_raw_isolate_ptr(stop.isolate) }
        .get_heap_statistics()
        .used_heap_size();
    // V8 also asks when the allocator has refused an array buffer. The script gets an error it can catch.
    if used < MEMORY / 2 || limit > initial {
        return limit;
    }
    stop.stop(FULL.into());
    limit + MEMORY / 4
}

thread_local! {
    /// The handler below hears nothing about the player.
    static PLAYING: RefCell<Weak<Host>> = RefCell::default();
}

// One piece can be too large even for that room, and V8 cannot go on then. Write the saves
// and end like `main` does with an error, instead of crashing.
unsafe extern "C" fn no_memory(_place: *const c_char, _details: &v8::OomDetails) {
    if let Some(host) = PLAYING.with_borrow(Weak::upgrade) {
        host.close();
    }
    eprintln!("Error: {FULL:?}");
    process::exit(1);
}

// Nobody waits for microtasks and finalizers, so what they throw arrives here.
unsafe extern "C" fn job_failed(message: Local<v8::Message>, error: Local<Value>) {
    // SAFETY: V8 calls this with a context entered.
    v8::callback_scope!(unsafe let scope, message);
    v8::tc_scope!(let scope, scope);
    let stack = error.try_cast::<v8::Object>().ok();
    let stack = stack.and_then(|error| error.get(scope, text(scope, "stack").into()));
    let report = describe(scope, error, stack, Some(message));
    if let Some(Address(stop)) = scope.get_slot::<Address>() {
        // SAFETY: the player keeps this for as long as the isolate.
        let stop = unsafe { &*stop.cast::<Stop>() };
        stop.reason.borrow_mut().get_or_insert(report);
    }
}

/// The stack of an error begins with its message. Syntax errors and thrown values
/// that are no errors know no place themselves.
fn describe(
    scope: &PinScope,
    error: Local<Value>,
    stack: Option<Local<Value>>,
    message: Option<Local<v8::Message>>,
) -> String {
    let stack = stack.filter(|stack| stack.is_string());
    let report = stack.or_else(|| Some(error.to_detail_string(scope)?.into()));
    let mut report = report.map_or(String::new(), |report| report.to_rust_string_lossy(scope));
    if !report.contains("\n    at ") {
        if let Some(message) = message {
            let line = message.get_line_number(scope).unwrap_or(0);
            let column = message.get_start_column() + 1;
            report += &format!("\n    at {NAME}:{line}:{column}");
        }
    }
    report
}

// Runs between two steps of the script that takes too long, so it can still say where that is.
unsafe extern "C" fn too_long(isolate: v8::UnsafeRawIsolatePtr, stop: *mut c_void) {
    // SAFETY: V8 calls this on the thread of the scripts with its own isolate,
    // and the player keeps the rest for as long.
    let (mut isolate, stop) = unsafe {
        (
            v8::Isolate::from_raw_isolate_ptr(isolate),
            &*stop.cast::<Stop>(),
        )
    };
    v8::scope_with_context!(let scope, &mut isolate, &stop.context);
    let mut reason = String::from("Error: interrupted");
    let trace = v8::StackTrace::current_stack_trace(scope, 10);
    for frame in trace
        .iter()
        .flat_map(|trace| (0..trace.get_frame_count()).filter_map(|i| trace.get_frame(scope, i)))
    {
        let (line, column) = (frame.get_line_number(), frame.get_column());
        let name = frame.get_function_name(scope);
        let name = name.map_or("<anonymous>".into(), |name| {
            name.to_rust_string_lossy(scope)
        });
        reason += &format!("\n    at {name} ({NAME}:{line}:{column})");
    }
    stop.stop(reason);
}

/// Array buffers lie outside V8's heap, so their allocator keeps count itself.
static BUFFERS: v8::RustAllocatorVtable<AtomicUsize> = v8::RustAllocatorVtable {
    allocate,
    allocate_uninitialized: allocate,
    free,
    drop: forget,
    max_allocation_size: None,
};

fn layout(length: usize) -> Option<Layout> {
    Layout::from_size_align(length.max(1), 16).ok()
}

unsafe extern "C" fn allocate(used: &AtomicUsize, length: usize) -> *mut c_void {
    let Some(layout) = layout(length) else {
        return null_mut();
    };
    if used.fetch_add(length, Ordering::Relaxed) + length > MEMORY {
        used.fetch_sub(length, Ordering::Relaxed);
        return null_mut();
    }
    // SAFETY: the layout is never empty.
    unsafe { alloc_zeroed(layout) }.cast()
}

unsafe extern "C" fn free(used: &AtomicUsize, data: *mut c_void, length: usize) {
    if let Some(layout) = layout(length) {
        used.fetch_sub(length, Ordering::Relaxed);
        // SAFETY: V8 returns the length it asked for.
        unsafe { dealloc(data.cast(), layout) };
    }
}

unsafe extern "C" fn forget(used: *const AtomicUsize) {
    // SAFETY: the allocator took this pointer from a box.
    drop(unsafe { Box::from_raw(used.cast_mut()) });
}

/// Where `Stop` lies. The watching thread never looks there. It hands this back to the thread of the scripts.
struct Address(*mut c_void);
unsafe impl Send for Address {}

/// Only another thread can stop a script. This one sleeps until a call takes too long.
struct Watch {
    shared: Arc<(Mutex<Turn>, Condvar)>,
    thread: Option<JoinHandle<()>>,
}

#[derive(Default)]
struct Turn {
    deadline: Option<Instant>,
    closing: bool,
}

impl Watch {
    fn new(stop: &Stop) -> std::io::Result<Self> {
        let scripts = stop.scripts.clone();
        let stop = Address((&raw const *stop).cast_mut().cast());
        let shared = Arc::new((Mutex::new(Turn::default()), Condvar::new()));
        let watched = shared.clone();
        let thread = thread::Builder::new()
            .name("hermatic-watch".into())
            .spawn(move || {
                let stop = stop;
                let (lock, changed) = &*watched;
                let mut turn = lock.lock().unwrap();
                while !turn.closing {
                    let now = Instant::now();
                    turn = match turn.deadline {
                        None => changed.wait(turn).unwrap(),
                        Some(end) if end > now => changed.wait_timeout(turn, end - now).unwrap().0,
                        Some(_) => {
                            scripts.request_interrupt(too_long, stop.0);
                            turn.deadline = None;
                            turn
                        }
                    };
                }
            })?;
        Ok(Self {
            shared,
            thread: Some(thread),
        })
    }

    fn change(&self, change: impl FnOnce(&mut Turn)) {
        let (lock, changed) = &*self.shared;
        change(&mut lock.lock().unwrap_or_else(|e| e.into_inner()));
        changed.notify_one();
    }

    fn start(&self, time: Duration) {
        self.change(|turn| turn.deadline = Some(Instant::now() + time));
    }

    fn stop(&self) {
        self.change(|turn| turn.deadline = None);
    }
}

impl Drop for Watch {
    fn drop(&mut self) {
        self.change(|turn| turn.closing = true);
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

fn host<'a>(data: Local<'a, Value>) -> &'a Host {
    // SAFETY: every host function carries this pointer, and the player keeps
    // the host until its isolate is gone.
    unsafe { &*data.cast::<v8::External>().value().cast::<Host>() }
}

/// Numbers saturate like they do on the other player. Everything else counts as zero.
fn number(scope: &PinScope, args: &Args, i: i32) -> f64 {
    args.get(i).number_value(scope).unwrap_or(0.0)
}

fn text<'s>(scope: &PinScope<'s, '_>, text: &str) -> Local<'s, v8::String> {
    v8::String::new(scope, text).unwrap_or_else(|| v8::String::empty(scope))
}

type Error = for<'s> fn(&PinScope<'s, '_>, Local<v8::String>) -> Local<'s, Value>;

fn throw(scope: &PinScope, error: Error, message: &str) {
    let message = text(scope, message);
    let error = error(scope, message);
    scope.throw_exception(error);
}

/// Surfaces hold most of the memory of a canvas. V8 has to know what it gets back for collecting one.
fn weigh(scope: &mut PinScope, host: &Host, change: impl FnOnce(&Host)) {
    let before = host.surfaces.borrow().bytes() as i64;
    change(host);
    let after = host.surfaces.borrow().bytes() as i64;
    if before != after {
        scope.adjust_amount_of_external_allocated_memory(after - before);
    }
}

fn resize(scope: &mut PinScope, args: Args, _: ReturnValue<Value>) {
    let [id, w, h] = [0, 1, 2].map(|i| number(scope, &args, i) as u32);
    let mut result = Ok(());
    weigh(scope, host(args.data()), |host| {
        result = host.surfaces.borrow_mut().resize(id, w, h);
    });
    if let Err(message) = result {
        throw(scope, v8::Exception::range_error, &message);
    }
}

fn remove(scope: &mut PinScope, args: Args, _: ReturnValue<Value>) {
    let id = number(scope, &args, 0) as u32;
    weigh(scope, host(args.data()), |host| {
        host.surfaces.borrow_mut().remove(id);
    });
}

fn fill(scope: &mut PinScope, args: Args, _: ReturnValue<Value>) {
    let [x, y, w, h] = [1, 2, 3, 4].map(|i| number(scope, &args, i) as i32);
    let [id, rgba, mode] = [0, 5, 6].map(|i| number(scope, &args, i) as u32);
    host(args.data())
        .surfaces
        .borrow_mut()
        .fill(id, x, y, w, h, rgba, mode);
}

fn blit(scope: &mut PinScope, args: Args, _: ReturnValue<Value>) {
    let [dst, src] = [0, 1].map(|i| number(scope, &args, i) as u32);
    let rest = std::array::from_fn(|i| number(scope, &args, i as i32 + 2) as i32);
    host(args.data()).blit(dst, src, rest);
}

// A frame fills and blits thousands of times. Compiled scripts call these two directly. On a Mac with an
// Apple processor V8 passes at most eight values this way and calls `blit` above instead.
#[allow(clippy::too_many_arguments)]
extern "C" fn fill_directly(
    _this: Local<Value>,
    id: u32,
    x: i32,
    y: i32,
    w: i32,
    h: i32,
    rgba: u32,
    mode: u32,
    options: &FastApiCallbackOptions,
) {
    host(options.data)
        .surfaces
        .borrow_mut()
        .fill(id, x, y, w, h, rgba, mode);
}

// A scaled image can reach far outside the canvas. Doubles saturate where integers would wrap.
#[allow(clippy::too_many_arguments)]
extern "C" fn blit_directly(
    _this: Local<Value>,
    dst: u32,
    src: u32,
    sx: f64,
    sy: f64,
    sw: f64,
    sh: f64,
    dx: f64,
    dy: f64,
    dw: f64,
    dh: f64,
    alpha: i32,
    mode: i32,
    x: i32,
    y: i32,
    w: i32,
    h: i32,
    options: &FastApiCallbackOptions,
) {
    let [sx, sy, sw, sh, dx, dy, dw, dh] = [sx, sy, sw, sh, dx, dy, dw, dh].map(|n| n as i32);
    host(options.data).blit(
        dst,
        src,
        [sx, sy, sw, sh, dx, dy, dw, dh, alpha, mode, x, y, w, h],
    );
}

const THIS: v8::fast_api::CTypeInfo = Type::V8Value.as_info();
const INT: v8::fast_api::CTypeInfo = Type::Int32.as_info();
const UINT: v8::fast_api::CTypeInfo = Type::Uint32.as_info();
const DOUBLE: v8::fast_api::CTypeInfo = Type::Float64.as_info();
const OPTIONS: v8::fast_api::CTypeInfo = Type::CallbackOptions.as_info();

const FILL: CFunction = CFunction::new(
    fill_directly as _,
    &CFunctionInfo::new(
        Type::Void.as_info(),
        &[THIS, UINT, INT, INT, INT, INT, UINT, UINT, OPTIONS],
        Int64Representation::Number,
    ),
);

const BLIT: CFunction = CFunction::new(
    blit_directly as _,
    &CFunctionInfo::new(
        Type::Void.as_info(),
        &[
            THIS, UINT, UINT, DOUBLE, DOUBLE, DOUBLE, DOUBLE, DOUBLE, DOUBLE, DOUBLE, DOUBLE, INT,
            INT, INT, INT, INT, INT, OPTIONS,
        ],
        Int64Representation::Number,
    ),
);

fn read(scope: &mut PinScope, args: Args, mut result: ReturnValue<Value>) {
    let [x, y] = [1, 2].map(|i| number(scope, &args, i) as i32);
    let [id, w, h] = [0, 3, 4].map(|i| number(scope, &args, i) as u32);
    let bytes = host(args.data())
        .surfaces
        .borrow()
        .read_pixels(id, x, y, w, h);
    let length = bytes.len();
    let Some(buffer) = v8::ArrayBuffer::maybe_new(scope, length) else {
        return throw(scope, v8::Exception::range_error, "Out of memory");
    };
    if let Some(data) = buffer.data() {
        // SAFETY: the buffer is new, has this length and nobody else has seen it.
        unsafe { data.cast::<u8>().as_ptr().copy_from(bytes.as_ptr(), length) };
    }
    if let Some(view) = v8::Uint8Array::new(scope, buffer, 0, length) {
        result.set(view.into());
    }
}

fn write(scope: &mut PinScope, args: Args, _: ReturnValue<Value>) {
    let [x, y] = [1, 2].map(|i| number(scope, &args, i) as i32);
    let [id, w, h] = [0, 3, 4].map(|i| number(scope, &args, i) as u32);
    let Ok(view) = args.get(5).try_cast::<v8::Uint8Array>() else {
        return throw(
            scope,
            v8::Exception::type_error,
            "Expected pixels in a Uint8Array",
        );
    };
    let mut small = [0; v8::TYPED_ARRAY_MAX_SIZE_IN_HEAP];
    let bytes = view.get_contents(&mut small);
    host(args.data())
        .surfaces
        .borrow_mut()
        .write_pixels(id, x, y, w, h, bytes);
}

fn play(scope: &mut PinScope, args: Args, _: ReturnValue<Value>) {
    host(args.data()).play(&args.get(0).to_rust_string_lossy(scope));
}

fn traverse(scope: &mut PinScope, args: Args, mut result: ReturnValue<Value>) {
    let mode = number(scope, &args, 0) as u32;
    let [state, input] = [1, 2].map(|i| {
        let Ok(list) = args.get(i).try_cast::<v8::Array>() else {
            return Vec::new();
        };
        (0..list.length())
            .filter_map(|i| list.get_index(scope, i)?.number_value(scope))
            .collect()
    });
    let state: Vec<Local<Value>> = hermatic_traverse::step(mode, state, input)
        .into_iter()
        .map(|n| v8::Number::new(scope, n).into())
        .collect();
    result.set(v8::Array::new_with_elements(scope, &state).into());
}

fn queue(scope: &mut PinScope, args: Args, _: ReturnValue<Value>) {
    match args.get(0).try_cast::<v8::Function>() {
        Ok(job) => scope.enqueue_microtask(job),
        Err(_) => throw(scope, v8::Exception::type_error, "Expected a function"),
    }
}

fn now(_: &mut PinScope, args: Args, mut result: ReturnValue<Value>) {
    result.set_double(host(args.data()).now());
}

fn get(scope: &mut PinScope, args: Args, mut result: ReturnValue<Value>) {
    if let Some(value) = host(args.data()).get(&args.get(0).to_rust_string_lossy(scope)) {
        result.set(text(scope, &value).into());
    }
}

fn set(scope: &mut PinScope, args: Args, _: ReturnValue<Value>) {
    let key = args.get(0).to_rust_string_lossy(scope);
    let value = args.get(1);
    let value = (!value.is_null_or_undefined()).then(|| value.to_rust_string_lossy(scope));
    if let Err(message) = host(args.data()).set(key, value) {
        throw(scope, v8::Exception::error, message);
    }
}

fn install(scope: &PinScope, host: &Rc<Host>) {
    let global = scope.get_current_context().global(scope);
    let data: Local<Value> = v8::External::new(scope, Rc::as_ptr(host).cast_mut().cast()).into();
    macro_rules! bind {
        ($name:literal, $function:ident $(, $direct:expr)?) => {
            let function = v8::FunctionTemplate::builder($function)
                .data(data)
                .build_fast(scope, const { &[$($direct)?] });
            if let Some(function) = function.get_function(scope) {
                global.set(scope, text(scope, $name).into(), function.into());
            }
        };
    }
    bind!("__resize", resize);
    bind!("__remove", remove);
    bind!("__fill", fill, FILL);
    bind!("__blit", blit, BLIT);
    bind!("__read", read);
    bind!("__write", write);
    bind!("__hermaticAudio", play);
    bind!("__traverse", traverse);
    bind!("__now", now);
    bind!("__get", get);
    bind!("__set", set);
    bind!("queueMicrotask", queue);
    // WebAssembly would keep its memory where no limit reaches it. The other player has none either.
    global.delete(scope, text(scope, "WebAssembly").into());
}

impl V8 {
    /// Runs a script or calls one of its functions and says what went wrong.
    fn call<T>(
        &mut self,
        call: impl for<'s, 'i> FnOnce(&PinScope<'s, 'i>) -> Option<T>,
    ) -> Result<T, String> {
        v8::scope_with_context!(let scope, &mut self.isolate, &self.stop.context);
        v8::tc_scope!(let scope, scope);
        if let Some(result) = call(scope) {
            return Ok(result);
        }
        if let Some(reason) = self.stop.reason.take() {
            return Err(reason);
        }
        let Some(error) = scope.exception() else {
            return Err("Error: the game has no __frame function".into());
        };
        Err(describe(scope, error, scope.stack_trace(), scope.message()))
    }

    fn held(&self) -> (usize, usize) {
        let surfaces = self.host.surfaces.borrow();
        (surfaces.bytes(), surfaces.count())
    }

    /// Finalizers run here. They give the surfaces of collected canvases back.
    fn run_tasks(&mut self) {
        let platform = v8::V8::get_current_platform();
        let start = Instant::now();
        while start.elapsed() < TASKS
            && v8::Platform::pump_message_loop(&platform, &self.isolate, false)
        {}
        self.isolate.perform_microtask_checkpoint();
    }
}

/// What errors call the game's script.
const NAME: &str = "game";

impl Scripts for V8 {
    fn open(source: &str, host: Rc<Host>) -> Result<Self, String> {
        static ONCE: Once = Once::new();
        ONCE.call_once(|| {
            v8::V8::initialize_platform(v8::new_default_platform(0, false).make_shared());
            v8::V8::initialize();
        });
        let used = Box::into_raw(Box::new(AtomicUsize::new(0)));
        // SAFETY: the pointer comes from a box, which the allocator's drop takes back.
        let buffers = unsafe { v8::new_rust_allocator(used, &BUFFERS) };
        let mut isolate = v8::Isolate::new(
            v8::CreateParams::default()
                .heap_limits(0, MEMORY)
                .array_buffer_allocator(buffers),
        );
        // Promises run after the frame, never in the middle of one.
        isolate.set_microtasks_policy(v8::MicrotasksPolicy::Explicit);
        let context = {
            v8::scope!(let scope, &mut isolate);
            let context = v8::Context::new(scope, Default::default());
            install(&v8::ContextScope::new(scope, context), &host);
            Global::new(scope, context)
        };
        let stop = Box::new(Stop {
            // SAFETY: only used while V8 itself calls the player.
            isolate: unsafe { isolate.as_raw_isolate_ptr() },
            scripts: isolate.thread_safe_handle(),
            context,
            reason: RefCell::default(),
        });
        let watch = Watch::new(&stop).map_err(|e| e.to_string())?;
        let address = (&raw const *stop).cast_mut().cast();
        isolate.add_near_heap_limit_callback(heap_full, address);
        PLAYING.set(Rc::downgrade(&host));
        isolate.set_oom_error_handler(no_memory);
        isolate.set_slot(Address(address));
        isolate.add_message_listener(job_failed);
        let mut player = Self {
            watch,
            isolate,
            stop,
            host,
            collect_at: LAG_BYTES,
            collect_count: LAG_COUNT,
        };
        player.watch.start(START);
        player.call(|scope| {
            let name = text(scope, NAME).into();
            let origin =
                v8::ScriptOrigin::new(scope, name, 0, 0, false, 0, None, false, false, false, None);
            let source = v8::String::new(scope, source)?;
            v8::Script::compile(scope, source, Some(&origin))?.run(scope)?;
            Some(())
        })?;
        player.watch.stop();
        Ok(player)
    }

    fn frame(&mut self, elapsed: f64, keys: u32) -> Result<u32, String> {
        self.watch.start(FRAME);
        let id = self.call(|scope| {
            let global = scope.get_current_context().global(scope);
            let draw = global.get(scope, text(scope, "__frame").into())?;
            let draw = draw.try_cast::<v8::Function>().ok()?;
            let elapsed = v8::Number::new(scope, elapsed).into();
            let keys = v8::Integer::new_from_unsigned(scope, keys).into();
            draw.call(scope, global.into(), &[elapsed, keys])?
                .uint32_value(scope)
        })?;
        self.run_tasks();
        // V8 collects canvases on its own. Only step in when it falls far behind.
        let (bytes, count) = self.held();
        if bytes >= self.collect_at || count >= self.collect_count {
            self.isolate
                .memory_pressure_notification(v8::MemoryPressureLevel::Critical);
            self.run_tasks();
            let (bytes, count) = self.held();
            self.collect_at = bytes + LAG_BYTES;
            self.collect_count = count + LAG_COUNT;
        }
        self.watch.stop();
        self.stop.reason.take().map_or(Ok(id), Err)
    }

    fn inspect(&mut self) -> Result<String, String> {
        self.watch.start(FRAME);
        let state = self.call(|scope| {
            let source = v8::String::new(scope, INSPECT)?;
            let state = v8::Script::compile(scope, source, None)?.run(scope)?;
            Some(state.to_rust_string_lossy(scope))
        });
        self.watch.stop();
        state
    }
}
