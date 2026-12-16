use hermatic_raster::Surfaces;
use rquickjs::{
    function::{Func, Rest},
    Ctx, Exception, Result, TypedArray,
};
use std::{cell::RefCell, rc::Rc};

pub type Pool = Rc<RefCell<Surfaces>>;

pub fn install<'js>(ctx: &Ctx<'js>, pool: &Pool) -> Result<()> {
    let global = ctx.globals();
    let surfaces = pool.clone();
    global.set(
        "__resize",
        Func::from(move |ctx: Ctx<'js>, id: u32, w: u32, h: u32| {
            surfaces
                .borrow_mut()
                .resize(id, w, h)
                .map_err(|s| Exception::throw_range(&ctx, &s))
        }),
    )?;
    let surfaces = pool.clone();
    global.set(
        "__remove",
        Func::from(move |id: u32| surfaces.borrow_mut().remove(id)),
    )?;
    let surfaces = pool.clone();
    global.set(
        "__fill",
        Func::from(
            move |id: u32, x: i32, y: i32, w: i32, h: i32, rgba: u32, mode: u32| {
                surfaces.borrow_mut().fill(id, x, y, w, h, rgba, mode)
            },
        ),
    )?;
    let surfaces = pool.clone();
    global.set(
        "__blit",
        Func::from(move |dst: u32, src: u32, args: Rest<i32>| {
            if let &[sx, sy, sw, sh, dx, dy, dw, dh, alpha, mode, x, y, w, h] = args.0.as_slice() {
                surfaces.borrow_mut().blit(
                    dst,
                    src,
                    sx,
                    sy,
                    sw,
                    sh,
                    dx,
                    dy,
                    dw,
                    dh,
                    alpha as u8,
                    mode as u32,
                    [x, y, w, h],
                );
            }
        }),
    )?;
    let surfaces = pool.clone();
    global.set(
        "__read",
        Func::from(
            move |ctx: Ctx<'js>, id: u32, x: i32, y: i32, w: u32, h: u32| {
                let bytes = surfaces.borrow().read_pixels(id, x, y, w, h);
                TypedArray::new(ctx, bytes)
            },
        ),
    )?;
    let surfaces = pool.clone();
    global.set(
        "__write",
        Func::from(
            move |id: u32, x: i32, y: i32, w: u32, h: u32, data: TypedArray<'js, u8>| {
                // SAFETY: the view is live on this thread, with no re-entry into JS
                // or retention of the borrowed bytes during the synchronous copy.
                if let Some(bytes) = unsafe { data.as_bytes() } {
                    surfaces.borrow_mut().write_pixels(id, x, y, w, h, bytes);
                }
            },
        ),
    )?;
    Ok(())
}
