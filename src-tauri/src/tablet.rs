//! WebKitGTK présente le stylet comme une souris, sans pression.
//! Pendant qu'une feuille manuscrite est ouverte, on lit donc les évènements GTK
//! (protocole tablette de Wayland ou XInput2 sous X11) et on les transmet à la page.

use gtk::gdk::{self, AxisUse, InputSource};
use gtk::glib::Propagation;
use gtk::prelude::*;
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, WebviewWindow};

static ACTIVE: AtomicBool = AtomicBool::new(false);

pub fn set_active(active: bool) {
    ACTIVE.store(active, Ordering::Relaxed);
}

#[derive(Serialize, Clone)]
struct PenSample {
    phase: &'static str,
    x: f64,
    y: f64,
    pressure: f64,
    pen: bool,
    eraser: bool,
}

fn emit(window: &WebviewWindow, event: &gdk::Event, phase: &'static str) {
    if !ACTIVE.load(Ordering::Relaxed) {
        return;
    }
    let Some((x, y)) = event.coords() else { return };
    let source = event.source_device().map(|d| d.input_source());
    let pen = matches!(source, Some(InputSource::Pen | InputSource::Eraser));
    let pressure = if pen { event.axis(AxisUse::Pressure).unwrap_or(0.5).clamp(0.0, 1.0) } else { 0.5 };
    let eraser = source == Some(InputSource::Eraser);
    let _ = window.emit("pen", PenSample { phase, x, y, pressure, pen, eraser });
}

pub fn watch(window: &WebviewWindow) -> tauri::Result<()> {
    let handle = window.clone();
    window.with_webview(move |webview| {
        let view = webview.inner();
        // Sans ça GDK fusionne les mouvements et les traits deviennent anguleux.
        view.connect_draw(|view, _| {
            if let Some(window) = view.window() {
                window.set_event_compression(!ACTIVE.load(Ordering::Relaxed));
            }
            Propagation::Proceed
        });
        let down = handle.clone();
        view.connect_button_press_event(move |_, e| {
            if e.button() == 1 {
                emit(&down, e, "down");
            }
            Propagation::Proceed
        });
        let moved = handle.clone();
        view.connect_motion_notify_event(move |_, e| {
            if e.state().contains(gdk::ModifierType::BUTTON1_MASK) {
                emit(&moved, e, "move");
            }
            Propagation::Proceed
        });
        view.connect_button_release_event(move |_, e| {
            if e.button() == 1 {
                emit(&handle, e, "up");
            }
            Propagation::Proceed
        });
    })
}
