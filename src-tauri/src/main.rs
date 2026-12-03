//! Binario principal de escritorio para Surco.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    surco_lib::run();
}
