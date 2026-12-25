//! Cristal real en Linux: pide al escritorio que difumine lo que hay detrás de la ventana.
//! Se nota al activar «Ventana transparente» en el estilo.
//!
//! Usa el protocolo Wayland `ext-background-effect-v1` (niri y otros). Si el escritorio no lo
//! admite no pasa nada: la interfaz se queda con su fondo opaco y se lee igual.

use gtk::glib::translate::ToGlibPtr;
use gtk::prelude::*;
use wayland_backend::client::{Backend, ObjectId};
use wayland_client::{
    delegate_noop,
    globals::{registry_queue_init, GlobalListContents},
    protocol::{
        wl_compositor::WlCompositor, wl_region::WlRegion, wl_registry, wl_surface::WlSurface,
    },
    Connection, Dispatch, Proxy, QueueHandle, WEnum,
};
use wayland_protocols::ext::background_effect::v1::client::{
    ext_background_effect_manager_v1::{self as manager_v1, ExtBackgroundEffectManagerV1},
    ext_background_effect_surface_v1::ExtBackgroundEffectSurfaceV1,
};

#[derive(Default)]
struct State {
    can_blur: bool,
}

impl Dispatch<wl_registry::WlRegistry, GlobalListContents> for State {
    fn event(
        _: &mut Self,
        _: &wl_registry::WlRegistry,
        _: wl_registry::Event,
        _: &GlobalListContents,
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
    }
}

impl Dispatch<ExtBackgroundEffectManagerV1, ()> for State {
    fn event(
        state: &mut Self,
        _: &ExtBackgroundEffectManagerV1,
        event: manager_v1::Event,
        _: &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        if let manager_v1::Event::Capabilities {
            flags: WEnum::Value(flags),
        } = event
        {
            state.can_blur = flags.contains(manager_v1::Capability::Blur);
        }
    }
}

delegate_noop!(State: ignore WlCompositor);
delegate_noop!(State: ignore WlRegion);
delegate_noop!(State: ignore ExtBackgroundEffectSurfaceV1);

fn request_blur(window: &gtk::ApplicationWindow) -> Result<(), Box<dyn std::error::Error>> {
    let gdk_window = window.window().ok_or("la ventana aún no existe")?;
    let display = gdk_window.display();
    if display.type_().name() != "GdkWaylandDisplay" {
        return Ok(()); // X11
    }

    // SAFETY: el tipo comprobado arriba garantiza que ambos objetos GDK son de Wayland, y GDK
    // mantiene vivos la conexión y la superficie mientras la ventana está mostrada.
    let (display_ptr, surface_ptr) = unsafe {
        let display: *mut gtk::gdk::ffi::GdkDisplay = display.to_glib_none().0;
        let surface: *mut gtk::gdk::ffi::GdkWindow = gdk_window.to_glib_none().0;
        (
            gdk_wayland_sys::gdk_wayland_display_get_wl_display(display.cast()),
            gdk_wayland_sys::gdk_wayland_window_get_wl_surface(surface.cast()),
        )
    };
    if display_ptr.is_null() || surface_ptr.is_null() {
        return Ok(());
    }

    let conn = Connection::from_backend(unsafe { Backend::from_foreign_display(display_ptr.cast()) });
    let surface_id = unsafe { ObjectId::from_ptr(WlSurface::interface(), surface_ptr.cast())? };
    let surface = WlSurface::from_id(&conn, surface_id)?;

    let (globals, mut queue) = registry_queue_init::<State>(&conn)?;
    let qh = queue.handle();
    let Ok(manager) = globals.bind::<ExtBackgroundEffectManagerV1, _, _>(&qh, 1..=1, ()) else {
        return Ok(());
    };
    let compositor: WlCompositor = globals.bind(&qh, 1..=4, ())?;

    let mut state = State::default();
    queue.roundtrip(&mut state)?;
    if state.can_blur {
        // La región se recorta a la ventana, así que sirve para cualquier tamaño.
        let region = compositor.create_region(&qh, ());
        region.add(0, 0, i32::MAX, i32::MAX);
        manager
            .get_background_effect(&surface, &qh, ())
            .set_blur_region(Some(&region));
        region.destroy();
        conn.flush()?;
        window.queue_draw();
    }
    // El efecto debe durar tanto como la ventana: no se cierra la cola que lo sostiene.
    std::mem::forget((globals, queue, conn));
    Ok(())
}

pub fn enable(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    let gtk_window = window.gtk_window()?;
    let apply = |window: &gtk::ApplicationWindow| {
        if let Err(err) = request_blur(window) {
            eprintln!("Sin difuminado de fondo: {err}");
        }
    };
    if gtk_window.is_mapped() {
        apply(&gtk_window);
    }
    gtk_window.connect_map(apply);
    Ok(())
}
