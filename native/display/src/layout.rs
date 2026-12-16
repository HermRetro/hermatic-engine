use crate::Size;

#[derive(Clone, Copy)]
pub(crate) enum Scale {
    Integer,
    Fit,
}

impl Scale {
    // Stay on physical pixel boundaries. A smaller window must still show
    // the entire frame, even if that requires a fractional downscale.
    pub fn viewport(self, target: Size, source: Size) -> Size {
        let ratio = (target.width as f64 / source.width as f64)
            .min(target.height as f64 / source.height as f64);
        let scale = match self {
            Self::Integer if ratio >= 1. => ratio.floor(),
            _ => ratio,
        };
        Size::new(
            ((scale * source.width as f64).round() as u32).max(1),
            ((scale * source.height as f64).round() as u32).max(1),
        )
    }

    // Aim for a similar apparent size across displays. Leave room for window
    // decorations and desktop controls when starting on smaller monitors.
    pub fn initial(self, source: Size, screen: Size, dpi: f64) -> Size {
        let base = if source.width <= 640 && source.height <= 360 {
            2.
        } else {
            1.
        };
        let scale = (base * dpi).round().max(1.);
        let bounds = Size::new(
            (source.width as f64 * scale).min(screen.width as f64 * 0.9) as u32,
            (source.height as f64 * scale).min(screen.height as f64 * 0.9) as u32,
        );
        self.viewport(bounds, source)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn integral_upscaling_has_exact_pixel_widths_and_fits_small_displays() {
        let game = Size::new(480, 270);
        assert_eq!(
            Scale::Integer.viewport(Size::new(1920, 1200), game),
            Size::new(1920, 1080)
        );
        let wide = Size::new(1280, 432);
        assert_eq!(Scale::Integer.viewport(wide, game), game);
        assert_eq!(Scale::Fit.viewport(wide, game), Size::new(768, 432));
        for scale in [Scale::Integer, Scale::Fit] {
            assert_eq!(
                scale.viewport(Size::new(100, 200), game),
                Size::new(100, 56)
            );
            assert_eq!(scale.viewport(Size::new(1, 1), game), Size::new(1, 1));
        }
    }

    #[test]
    fn launch_size_adapts_to_dpi_and_monitor_bounds() {
        let game = Size::new(480, 270);
        let monitor = Size::new(2560, 1600);
        assert_eq!(
            Scale::Integer.initial(game, monitor, 2.),
            Size::new(1920, 1080)
        );
        assert_eq!(
            Scale::Integer.initial(game, monitor, 1.5),
            Size::new(1440, 810)
        );
        assert_eq!(
            Scale::Integer.initial(game, Size::new(1366, 768), 2.),
            Size::new(960, 540)
        );
        assert_eq!(
            Scale::Integer.initial(game, Size::new(400, 300), 1.),
            Size::new(360, 203)
        );
    }
}
