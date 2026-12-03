# Mapa de código — Surco

Surco es un reproductor de música 100 % local para escritorio construido con **Tauri v2**, **Rust** y **React + TypeScript + Tailwind CSS v4**. Reutiliza el motor de audio (`symphonia` con salida dinámica PulseAudio/PipeWire), lectura de metadatos (`lofty`) y estado persistido en `~/.local/share/surco-local/state.json`. Incluye diseño fluido adaptado a `1200×730` y pantallas grandes, portadas editables por álbum/playlist, **Aleatorio Temático** local, **8 estilos de vinilo** (incluyendo Splatter, Mármol, Oro, Holográfico y funda lateral), **8 paletas con transparencia/opacidad ajustable** y reproducción de **video local / Canvas + exportación a MP4 con FFmpeg**.

## Cómo ejecutar

- **Desarrollo completo (Vite + Tauri):**
  ```bash
  cd /home/jav/Proyectos/surco
  npm run dev   # y en otra terminal: cd src-tauri && cargo run
  ```
- **Compilar frontend de producción (`dist/`):**
  ```bash
  cd /home/jav/Proyectos/surco && npm run build
  ```
- **Compilar y ejecutar tests del backend Rust/Tauri (con frontend embebido standalone):**
  ```bash
  cd /home/jav/Proyectos/surco/src-tauri && cargo test && cargo build --features custom-protocol
  ./target/debug/surco
  ```

## Índice de archivos

### Diseño
| Archivo | Qué hace | Depende de |
|---|---|---|
| `src/styles/index.css` | Fuentes locales Red Hat, variables CSS dinámicas, ecualizador, barras simétricas y sliders | `public/fonts/*.otf` |
| `src/components/AmbientBackdrop.tsx` | Fondo ambiental reactivo con opacidad real ajustable y transparencia de ventana | `types/surco.ts`, `utils/format.ts` |

### Interfaz
| Archivo | Qué hace | Depende de |
|---|---|---|
| `src/App.tsx` | Coordina estado global, variables CSS, barra colapsable, vista inmersiva, portadas y atajos | `api/surcoBridge.ts`, componentes |
| `src/components/TopBar.tsx` | Barra superior minimalista con buscador píldora y 4 botones-icono (Vinilo, Estilo, Compacto, Inmersivo) | `types/surco.ts` |
| `src/components/CompactPlayer.tsx` | Reproductor compacto audiófilo (380×640) con Portada/Disco/Letra/Video, specs Hi-Res y siempre encima | `VinylTurntable.tsx`, `utils/lyrics.ts` |
| `src/components/LeftSidebar.tsx` | Panel «Tu biblioteca» 100 % local colapsable en iconos/carátulas, filtros y menú `+` | `types/surco.ts` |
| `src/components/MainContent.tsx` | Hero con portada editable, botón Play, vista inmersiva rápida, Aleatorio 3 estados y tabla limpia sin `#` | `utils/format.ts` |
| `src/components/VinylTurntable.tsx` | Tocadiscos Canvas HiDPI responsivo (`ResizeObserver`), 8 materiales, funda lateral y captura PNG | `types/surco.ts`, `utils/format.ts` |
| `src/components/RightPanel.tsx` | Panel derecho limpio: nombre del álbum, menú `⋯`, Portada/Disco/Letra, Vinilo y Paletas | `VinylTurntable.tsx`, `utils/format.ts` |
| `src/components/PlayerBar.tsx` | Barra inferior con acceso directo inmersivo en portada/título, Aleatorio/Repetir, transporte y accesos | `utils/format.ts` |
| `src/components/ModalsAndToast.tsx` | Modal de playlists, Vista Inmersiva con «Siguiente ↓» + vista previa inferior + rueda/teclas y toast | `VinylTurntable.tsx`, `utils/lyrics.ts` |

### Lógica / funciones
| Archivo | Qué hace | Depende de |
|---|---|---|
| `src/api/surcoBridge.ts` | Puente unificado Tauri IPC / eventos, URLs `surcomedia://` y modo respaldo web | `@tauri-apps/api`, `utils/format.ts` |
| `src/utils/format.ts` | Formateo de tiempos, conversiones RGB/Hex, agrupación de álbumes y carátulas procedurales | `types/surco.ts` |
| `src/utils/lyrics.ts` | Parser de letras sincronizadas `.lrc` y formateador técnico (`kHz`, `bit`, `kbps`, `HQ`/`Hi-Res`) | `types/surco.ts` |
| `src-tauri/src/audio.rs` | Hilo de audio asíncrono con `symphonia`, sintetizador demo y salida PulseAudio/`pw-cat` | `model.rs` |
| `src-tauri/src/library.rs` | Escaneo de audio y video (`lofty`/`ffprobe`), caché de portadas personalizadas y biblioteca demo | `model.rs` |
| `src-tauri/src/video.rs` | Protocolo HTTP `surcomedia://` por rangos de bytes y exportación a `.mp4` (`libopenh264`/`mpeg4`) | `model.rs` |
| `src-tauri/src/state.rs` | Estado compartido, algoritmo `pick_thematic_next` de Aleatorio Temático y ticker de eventos | `audio.rs`, `library.rs`, `presets.rs` |
| `src-tauri/src/commands.rs` | Comandos `#[tauri::command]` (reproducción, portadas, temática, video, exportación, vinilo, estilo) | `state.rs`, `library.rs`, `video.rs` |

### Datos
| Archivo | Qué hace | Depende de |
|---|---|---|
| `src/types/surco.ts` | Definiciones TypeScript espejo de los structs y enums Rust | — |
| `src-tauri/src/model.rs` | Structs retrocompatibles de pistas (`genre`, `mood`, `video_path`), vinilos, estilo y persistencia JSON | `serde`, `dirs` |
| `src-tauri/src/presets.rs` | 8 paletas visuales integradas (Spotify, Cristal, Vino, Ciber Cian, Ámbar, Amatista, Hielo, OLED) | `model.rs` |

### Configuración y arranque
| Archivo | Qué hace | Depende de |
|---|---|---|
| `.gitignore`, `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx` | Exclusiones Git y configuración frontend Vite + React + TypeScript + Tailwind v4 | Node.js / npm |
| `src-tauri/Cargo.toml`, `src-tauri/build.rs`, `src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json` | Ventana `1200×730` centrada y transparente, drag & drop y feature `custom-protocol` | Rust / Cargo |
| `src-tauri/src/lib.rs`, `src-tauri/src/main.rs` | Arranque Tauri v2, registro de esquema `surcomedia`, comandos y 6 pruebas unitarias | `commands.rs`, `state.rs`, `video.rs` |
| `src-tauri/.cargo/config.toml`, `src-tauri/.pkg-shims/` | Shim local de `pkg-config` hacia librerías WebKitGTK/JSC/libsoup del sistema | `/usr/lib64` |
