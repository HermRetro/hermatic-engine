use crate::{Size, WindowRef};
use std::sync::{mpsc, Arc};
use wgpu::{LoadOp, StoreOp, SurfaceError, TextureFormat};

pub(crate) struct Gpu {
    surface: wgpu::Surface<'static>,
    config: wgpu::SurfaceConfiguration,
    device: wgpu::Device,
    queue: wgpu::Queue,
    frame: wgpu::Texture,
    pipeline: wgpu::RenderPipeline,
    binding: wgpu::BindGroup,
    failures: mpsc::Receiver<String>,
    recovering: bool,
}

impl Gpu {
    pub fn new(window: WindowRef, source: Size) -> Result<Self, String> {
        let instance = wgpu::Instance::default();
        let surface = instance.create_surface(window).map_err(|e| e.to_string())?;
        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::LowPower,
            compatible_surface: Some(&surface),
            ..Default::default()
        }))
        .map_err(|e| e.to_string())?;
        // Leave the swap chain unconfigured until the first nonzero resize.
        let mut config = surface
            .get_default_config(&adapter, 0, 0)
            .ok_or("The adapter cannot present to this display")?;
        config.present_mode = wgpu::PresentMode::Fifo;
        config.desired_maximum_frame_latency = 1;
        let limits = wgpu::Limits::downlevel_webgl2_defaults().using_resolution(adapter.limits());
        if source.width.max(source.height) > limits.max_texture_dimension_2d {
            return Err("The game frame exceeds the maximum texture size".into());
        }
        let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor {
            required_limits: limits,
            ..Default::default()
        }))
        .map_err(|e| e.to_string())?;

        let (error, failures) = mpsc::channel();
        let lost = error.clone();
        device.set_device_lost_callback(move |_, message| {
            let _ = lost.send(message);
        });
        device.on_uncaptured_error(Arc::new(move |e: wgpu::Error| {
            let _ = error.send(e.to_string());
        }));

        // Decode sRGB only when the swap chain performs the inverse conversion.
        let format = if config.format.is_srgb() {
            TextureFormat::Rgba8UnormSrgb
        } else {
            TextureFormat::Rgba8Unorm
        };
        let frame = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("game frame"),
            size: wgpu::Extent3d {
                width: source.width,
                height: source.height,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        let shader = device.create_shader_module(wgpu::include_wgsl!("present.wgsl"));
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("nearest pixel presentation"),
            layout: None,
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vertex"),
                compilation_options: Default::default(),
                buffers: &[],
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fragment"),
                compilation_options: Default::default(),
                targets: &[Some(config.format.into())],
            }),
            primitive: Default::default(),
            depth_stencil: None,
            multisample: Default::default(),
            multiview: None,
            cache: None,
        });
        if let Ok(error) = failures.try_recv() {
            return Err(error);
        }
        let binding = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("game frame"),
            layout: &pipeline.get_bind_group_layout(0),
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: wgpu::BindingResource::TextureView(
                    &frame.create_view(&Default::default()),
                ),
            }],
        });
        Ok(Self {
            surface,
            config,
            device,
            queue,
            frame,
            pipeline,
            binding,
            failures,
            recovering: false,
        })
    }

    pub fn draw(
        &mut self,
        window: &WindowRef,
        size: Size,
        view: Size,
        pixels: &[u8],
    ) -> Result<bool, String> {
        if let Ok(error) = self.failures.try_recv() {
            return Err(error);
        }
        if self.config.width != size.width || self.config.height != size.height {
            if size.width.max(size.height) > self.device.limits().max_texture_dimension_2d {
                return Err("The window exceeds the maximum texture size".into());
            }
            self.config.width = size.width;
            self.config.height = size.height;
            self.surface.configure(&self.device, &self.config);
        }
        let output = match self.surface.get_current_texture() {
            Ok(output) => {
                self.recovering = false;
                output
            }
            // Retry transient surface loss after reconfiguration. Permanent
            // loss must still reach software fallback rather than spin.
            Err(SurfaceError::Lost) if self.recovering => {
                return Err(SurfaceError::Lost.to_string())
            }
            Err(e @ (SurfaceError::Lost | SurfaceError::Outdated)) => {
                self.recovering |= e == SurfaceError::Lost;
                self.config.width = 0;
                return Ok(false);
            }
            Err(SurfaceError::Timeout) => return Ok(false),
            Err(e) => return Err(e.to_string()),
        };
        self.queue.write_texture(
            self.frame.as_image_copy(),
            pixels,
            wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(self.frame.width() * 4),
                rows_per_image: None,
            },
            self.frame.size(),
        );
        let target = output.texture.create_view(&Default::default());
        let mut encoder = self.device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &target,
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: LoadOp::Clear(wgpu::Color::BLACK),
                        store: StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
            pass.set_viewport(
                ((size.width - view.width) / 2) as f32,
                ((size.height - view.height) / 2) as f32,
                view.width as f32,
                view.height as f32,
                0.,
                1.,
            );
            pass.set_pipeline(&self.pipeline);
            pass.set_bind_group(0, &self.binding, &[]);
            pass.draw(0..3, 0..1);
        }
        self.queue.submit([encoder.finish()]);
        window.pre_present_notify();
        output.present();
        match self.failures.try_recv() {
            Ok(error) => Err(error),
            Err(_) => Ok(true),
        }
    }
}
