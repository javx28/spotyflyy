//! Motor de audio asíncrono 100% local basado en Symphonia y salida PulseAudio/PipeWire dinámica.

use crate::model::Track;
use std::ffi::{c_char, c_int, c_void, CString};
use std::fs::File;
use std::io::Write;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{DecoderOptions, CODEC_TYPE_NULL};
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::{FormatOptions, SeekMode, SeekTo};
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;
use symphonia::core::units::Time;

/// Comandos enviados desde la interfaz/estado al hilo dedicado de audio.
enum AudioCmd {
    PlayFile { path: PathBuf, duration_hint: f64 },
    PlayDemo { seed: u32, duration: f64 },
    Pause,
    Resume,
    Stop,
    Seek(f64),
    SetVolume(f32),
    SetMuted(bool),
    Shutdown,
}

/// Estado atómico compartido entre el hilo de decodificación/salida y los comandos Tauri.
struct SharedAudioState {
    playing: AtomicBool,
    finished: AtomicBool,
    position_ms: AtomicU64,
    duration_ms: AtomicU64,
    error_flag: AtomicBool,
    failed: AtomicBool,
}

/// Motor de audio asíncrono 100% local (Symphonia + PulseAudio/PipeWire dinámico).
pub struct AudioEngine {
    tx: Sender<AudioCmd>,
    shared: Arc<SharedAudioState>,
}

impl AudioEngine {
    /// Inicia el hilo del motor de audio. Si `silent` es true (p. ej. modo prueba),
    /// no emite sonido por altavoces pero mantiene el reloj de reproducción en marcha.
    pub fn new(silent: bool) -> Self {
        let (tx, rx) = mpsc::channel();
        let shared = Arc::new(SharedAudioState {
            playing: AtomicBool::new(false),
            finished: AtomicBool::new(false),
            position_ms: AtomicU64::new(0),
            duration_ms: AtomicU64::new(0),
            error_flag: AtomicBool::new(false),
            failed: AtomicBool::new(false),
        });
        let shared_clone = Arc::clone(&shared);
        thread::Builder::new()
            .name("surco-audio".to_string())
            .spawn(move || audio_worker(rx, shared_clone, silent))
            .expect("No se pudo iniciar el hilo de audio");

        Self { tx, shared }
    }

    /// Inicia la reproducción de una pista local o demo.
    pub fn play_track(&self, track: &Track) {
        self.shared.finished.store(false, Ordering::SeqCst);
        self.shared.error_flag.store(false, Ordering::SeqCst);
        self.shared.position_ms.store(0, Ordering::SeqCst);
        self.shared.duration_ms.store(
            (track.duration_secs.max(0.0) * 1000.0) as u64,
            Ordering::SeqCst,
        );

        if let Some(path) = &track.path {
            let _ = self.tx.send(AudioCmd::PlayFile {
                path: path.clone(),
                duration_hint: track.duration_secs,
            });
        } else {
            let _ = self.tx.send(AudioCmd::PlayDemo {
                seed: track.demo_seed.unwrap_or(101),
                duration: track.duration_secs.max(30.0),
            });
        }
        // Se da por hecho ya: si el archivo no abre, el hilo de audio lo desmiente.
        self.shared.playing.store(true, Ordering::SeqCst);
    }

    pub fn pause(&self) {
        self.shared.playing.store(false, Ordering::SeqCst);
        let _ = self.tx.send(AudioCmd::Pause);
    }

    pub fn resume(&self) {
        self.shared.playing.store(true, Ordering::SeqCst);
        let _ = self.tx.send(AudioCmd::Resume);
    }

    pub fn stop(&self) {
        self.shared.playing.store(false, Ordering::SeqCst);
        self.shared.position_ms.store(0, Ordering::SeqCst);
        // Sin duración no hay nada que reanudar: el siguiente «reproducir» vuelve a abrir la canción.
        self.shared.duration_ms.store(0, Ordering::SeqCst);
        let _ = self.tx.send(AudioCmd::Stop);
    }

    pub fn seek(&self, seconds: f64) {
        let secs = seconds.max(0.0);
        self.shared
            .position_ms
            .store((secs * 1000.0) as u64, Ordering::SeqCst);
        let _ = self.tx.send(AudioCmd::Seek(secs));
    }

    pub fn set_volume(&self, volume: f32) {
        let _ = self.tx.send(AudioCmd::SetVolume(volume.clamp(0.0, 1.0)));
    }

    pub fn set_muted(&self, muted: bool) {
        let _ = self.tx.send(AudioCmd::SetMuted(muted));
    }

    pub fn is_playing(&self) -> bool {
        self.shared.playing.load(Ordering::Relaxed)
    }

    pub fn position_secs(&self) -> f64 {
        self.shared.position_ms.load(Ordering::Relaxed) as f64 / 1000.0
    }

    pub fn duration_secs(&self) -> f64 {
        self.shared.duration_ms.load(Ordering::Relaxed) as f64 / 1000.0
    }

    pub fn has_error(&self) -> bool {
        self.shared.error_flag.load(Ordering::Relaxed)
    }

    /// Devuelve true una sola vez cuando una canción no se pudo abrir.
    pub fn take_failed(&self) -> bool {
        self.shared.failed.swap(false, Ordering::SeqCst)
    }

    /// Devuelve true una sola vez cuando la pista actual terminó de reproducirse.
    pub fn take_finished(&self) -> bool {
        self.shared.finished.swap(false, Ordering::SeqCst)
    }
}

impl Drop for AudioEngine {
    fn drop(&mut self) {
        let _ = self.tx.send(AudioCmd::Shutdown);
    }
}

/// Fuente activa de muestras PCM en el hilo de audio.
enum ActiveSource {
    None,
    File(Box<FileDecoder>),
    Demo(DemoSynth),
}

struct FileDecoder {
    format: Box<dyn symphonia::core::formats::FormatReader>,
    decoder: Box<dyn symphonia::core::codecs::Decoder>,
    track_id: u32,
    sample_rate: u32,
    channels: usize,
    duration_secs: f64,
    played_frames: u64,
    sample_buf: Option<SampleBuffer<f32>>,
}

impl FileDecoder {
    /// Abre y prepara el decodificador Symphonia para un archivo de audio local.
    fn open(path: &PathBuf, duration_hint: f64) -> Result<Self, String> {
        let file = File::open(path).map_err(|e| format!("No se pudo abrir archivo: {e}"))?;
        let mss = MediaSourceStream::new(Box::new(file), Default::default());

        let mut hint = Hint::new();
        if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
            hint.with_extension(ext);
        }

        let probed = symphonia::default::get_probe()
            .format(
                &hint,
                mss,
                &FormatOptions::default(),
                &MetadataOptions::default(),
            )
            .map_err(|e| format!("Formato no soportado: {e}"))?;

        let format = probed.format;
        let track = format
            .tracks()
            .iter()
            .find(|t| t.codec_params.codec != CODEC_TYPE_NULL)
            .ok_or_else(|| "No se encontró pista de audio".to_string())?;

        let track_id = track.id;
        let params = track.codec_params.clone();
        let sample_rate = params.sample_rate.unwrap_or(44_100);
        let channels = params.channels.map(|c| c.count()).unwrap_or(2).clamp(1, 2);

        let duration_secs = if let Some(n_frames) = params.n_frames {
            n_frames as f64 / sample_rate as f64
        } else {
            duration_hint.max(1.0)
        };

        let decoder = symphonia::default::get_codecs()
            .make(&params, &DecoderOptions::default())
            .map_err(|e| format!("Códec no soportado: {e}"))?;

        Ok(Self {
            format,
            decoder,
            track_id,
            sample_rate,
            channels,
            duration_secs,
            played_frames: 0,
            sample_buf: None,
        })
    }

    fn seek(&mut self, seconds: f64) {
        let clamped = seconds.clamp(0.0, self.duration_secs.max(0.0));
        let secs = clamped.trunc() as u64;
        let frac = clamped.fract();
        let _ = self.format.seek(
            SeekMode::Coarse,
            SeekTo::Time {
                time: Time::new(secs, frac),
                track_id: Some(self.track_id),
            },
        );
        self.decoder.reset();
        self.played_frames = (clamped * self.sample_rate as f64) as u64;
    }

    /// Decodifica el siguiente paquete a muestras f32 estéreo intercaladas.
    fn next_stereo_chunk(&mut self) -> Option<Vec<f32>> {
        loop {
            let packet = match self.format.next_packet() {
                Ok(p) => p,
                Err(SymphoniaError::IoError(_)) => return None,
                Err(SymphoniaError::ResetRequired) => {
                    self.decoder.reset();
                    continue;
                }
                Err(_) => return None,
            };

            if packet.track_id() != self.track_id {
                continue;
            }

            let decoded = match self.decoder.decode(&packet) {
                Ok(d) => d,
                Err(SymphoniaError::DecodeError(_)) => continue,
                Err(_) => return None,
            };

            let spec = *decoded.spec();
            let ch = spec.channels.count().max(1);
            let frames = decoded.frames();
            self.channels = ch;
            self.sample_rate = spec.rate;

            let buf = self.sample_buf.get_or_insert_with(|| {
                SampleBuffer::<f32>::new(decoded.capacity() as u64, spec)
            });
            if buf.capacity() < frames * ch {
                *buf = SampleBuffer::<f32>::new(decoded.capacity() as u64, spec);
            }
            buf.copy_interleaved_ref(decoded);
            let samples = buf.samples();

            self.played_frames += frames as u64;

            let mut stereo = Vec::with_capacity(frames * 2);
            if ch == 1 {
                for &s in samples {
                    stereo.push(s);
                    stereo.push(s);
                }
            } else {
                for frame in samples.chunks_exact(ch) {
                    stereo.push(frame[0]);
                    stereo.push(frame[1]);
                }
            }
            return Some(stereo);
        }
    }

    fn position_secs(&self) -> f64 {
        self.played_frames as f64 / self.sample_rate.max(1) as f64
    }
}

/// Sintetizador cálido analógico para pistas de demostración antes de importar música local.
struct DemoSynth {
    seed: u32,
    sample_rate: u32,
    duration_secs: f64,
    played_frames: u64,
}

impl DemoSynth {
    fn new(seed: u32, duration_secs: f64) -> Self {
        Self {
            seed,
            sample_rate: 44_100,
            duration_secs,
            played_frames: 0,
        }
    }

    fn seek(&mut self, seconds: f64) {
        let clamped = seconds.clamp(0.0, self.duration_secs);
        self.played_frames = (clamped * self.sample_rate as f64) as u64;
    }

    fn next_stereo_chunk(&mut self) -> Option<Vec<f32>> {
        let total_frames = (self.duration_secs * self.sample_rate as f64) as u64;
        if self.played_frames >= total_frames {
            return None;
        }
        let chunk_frames = 1024usize.min((total_frames - self.played_frames) as usize);
        let mut out = Vec::with_capacity(chunk_frames * 2);

        // Acordes suaves tipo piano eléctrico lo-fi dependientes de la semilla.
        const PROGRESSIONS: &[[f32; 4]] = &[
            [220.00, 261.63, 329.63, 392.00], // Am7
            [174.61, 220.00, 261.63, 329.63], // Fmaj7
            [196.00, 246.94, 293.66, 349.23], // G7
            [164.81, 196.00, 246.94, 293.66], // Em7
        ];

        let base_shift = match self.seed % 4 {
            0 => 1.0,
            1 => 1.12246,
            2 => 0.89090,
            _ => 1.05946,
        };

        let sr = self.sample_rate as f32;
        for i in 0..chunk_frames {
            let t = (self.played_frames + i as u64) as f32 / sr;
            let bar = ((t / 3.5) as usize + self.seed as usize) % PROGRESSIONS.len();
            let chord = PROGRESSIONS[bar];
            let beat_phase = (t % 3.5) / 3.5;
            let env = (beat_phase * 8.0).min(1.0) * (1.0 - beat_phase * 0.45);

            let mut left = 0.0f32;
            let mut right = 0.0f32;
            for (idx, &freq) in chord.iter().enumerate() {
                let f = freq * base_shift;
                let phase = std::f32::consts::TAU * f * t;
                let tone = phase.sin() * 0.7 + (phase * 2.0).sin() * 0.12;
                let pan = (idx as f32 / 3.0) * 0.5 + 0.25;
                left += tone * (1.0 - pan);
                right += tone * pan;
            }

            let bass = (std::f32::consts::TAU * chord[0] * 0.5 * base_shift * t).sin() * 0.22;
            let l = ((left * 0.16 + bass * 0.2) * env).clamp(-0.6, 0.6);
            let r = ((right * 0.16 + bass * 0.2) * env).clamp(-0.6, 0.6);
            out.push(l);
            out.push(r);
        }

        self.played_frames += chunk_frames as u64;
        Some(out)
    }

    fn position_secs(&self) -> f64 {
        self.played_frames as f64 / self.sample_rate as f64
    }
}

/// Salida de audio dinámica: intenta libpulse-simple, luego pw-cat y finalmente reloj silencioso.
enum AudioSink {
    Pulse(PulseSink),
    PwCat(PwCatSink),
    Silent,
}

impl AudioSink {
    fn open(sample_rate: u32, silent: bool) -> Self {
        if silent {
            return AudioSink::Silent;
        }
        if let Some(pulse) = PulseSink::open(sample_rate) {
            return AudioSink::Pulse(pulse);
        }
        if let Some(pw) = PwCatSink::open(sample_rate) {
            return AudioSink::PwCat(pw);
        }
        AudioSink::Silent
    }

    fn write_stereo(&mut self, samples: &[f32], sample_rate: u32) {
        match self {
            AudioSink::Pulse(p) => p.write(samples),
            AudioSink::PwCat(p) => p.write(samples),
            AudioSink::Silent => {
                let frames = samples.len() / 2;
                let dur_ms = (frames as f64 / sample_rate.max(1) as f64 * 1000.0) as u64;
                if dur_ms > 0 {
                    thread::sleep(Duration::from_millis(dur_ms.min(50)));
                }
            }
        }
    }

    fn flush(&mut self) {
        if let AudioSink::Pulse(p) = self {
            p.flush();
        }
    }

    /// Deja sonar lo que queda en la cola del sistema antes de dar la canción por terminada.
    fn drain(&mut self) {
        if let AudioSink::Pulse(p) = self {
            p.drain();
        }
    }
}

#[repr(C)]
struct PaSampleSpec {
    format: c_int,
    rate: u32,
    channels: u8,
}

type PaSimpleNewFn = unsafe extern "C" fn(
    server: *const c_char,
    name: *const c_char,
    dir: c_int,
    dev: *const c_char,
    stream_name: *const c_char,
    ss: *const PaSampleSpec,
    map: *const c_void,
    attr: *const c_void,
    error: *mut c_int,
) -> *mut c_void;
type PaSimpleWriteFn = unsafe extern "C" fn(
    s: *mut c_void,
    data: *const c_void,
    bytes: usize,
    error: *mut c_int,
) -> c_int;
type PaSimpleFlushFn = unsafe extern "C" fn(s: *mut c_void, error: *mut c_int) -> c_int;
type PaSimpleFreeFn = unsafe extern "C" fn(s: *mut c_void);

/// Conexión directa a `libpulse-simple.so.0` cargada dinámicamente en tiempo de ejecución.
struct PulseSink {
    _lib: libloading::Library,
    handle: *mut c_void,
    write_fn: PaSimpleWriteFn,
    flush_fn: PaSimpleFlushFn,
    drain_fn: PaSimpleFlushFn,
    free_fn: PaSimpleFreeFn,
}

unsafe impl Send for PulseSink {}

impl PulseSink {
    fn open(sample_rate: u32) -> Option<Self> {
        unsafe {
            let lib = libloading::Library::new("libpulse-simple.so.0").ok()?;
            let new_fn: PaSimpleNewFn = *lib.get::<PaSimpleNewFn>(b"pa_simple_new\0").ok()?;
            let write_fn: PaSimpleWriteFn =
                *lib.get::<PaSimpleWriteFn>(b"pa_simple_write\0").ok()?;
            let flush_fn: PaSimpleFlushFn =
                *lib.get::<PaSimpleFlushFn>(b"pa_simple_flush\0").ok()?;
            let drain_fn: PaSimpleFlushFn =
                *lib.get::<PaSimpleFlushFn>(b"pa_simple_drain\0").ok()?;
            let free_fn: PaSimpleFreeFn = *lib.get::<PaSimpleFreeFn>(b"pa_simple_free\0").ok()?;

            let app_name = CString::new("Surco").ok()?;
            let stream_name = CString::new("Reproducción Local").ok()?;
            let spec = PaSampleSpec {
                format: 5, // PA_SAMPLE_FLOAT32LE
                rate: sample_rate,
                channels: 2,
            };
            let mut err: c_int = 0;
            let handle = new_fn(
                std::ptr::null(),
                app_name.as_ptr(),
                1, // PA_STREAM_PLAYBACK
                std::ptr::null(),
                stream_name.as_ptr(),
                &spec,
                std::ptr::null(),
                std::ptr::null(),
                &mut err,
            );
            if handle.is_null() {
                return None;
            }
            Some(Self {
                _lib: lib,
                handle,
                write_fn,
                flush_fn,
                drain_fn,
                free_fn,
            })
        }
    }

    fn write(&mut self, samples: &[f32]) {
        if samples.is_empty() {
            return;
        }
        unsafe {
            let mut err: c_int = 0;
            let bytes = std::mem::size_of_val(samples);
            (self.write_fn)(
                self.handle,
                samples.as_ptr() as *const c_void,
                bytes,
                &mut err,
            );
        }
    }

    fn flush(&mut self) {
        unsafe {
            let mut err: c_int = 0;
            (self.flush_fn)(self.handle, &mut err);
        }
    }

    fn drain(&mut self) {
        unsafe {
            let mut err: c_int = 0;
            (self.drain_fn)(self.handle, &mut err);
        }
    }
}

impl Drop for PulseSink {
    fn drop(&mut self) {
        unsafe {
            (self.free_fn)(self.handle);
        }
    }
}

/// Respaldo ligero mediante `pw-cat` si PulseAudio simple no está disponible.
struct PwCatSink {
    child: Child,
}

impl PwCatSink {
    fn open(sample_rate: u32) -> Option<Self> {
        let child = Command::new("pw-cat")
            .args([
                "--playback",
                "--raw",
                "--format",
                "f32",
                "--channels",
                "2",
                "--rate",
                &sample_rate.to_string(),
                "-",
            ])
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .ok()?;
        Some(Self { child })
    }

    fn write(&mut self, samples: &[f32]) {
        if let Some(stdin) = self.child.stdin.as_mut() {
            let bytes = unsafe {
                std::slice::from_raw_parts(
                    samples.as_ptr() as *const u8,
                    std::mem::size_of_val(samples),
                )
            };
            let _ = stdin.write_all(bytes);
        }
    }
}

impl Drop for PwCatSink {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// Bucle principal del hilo de audio que decodifica, aplica ganancia y escribe PCM.
fn audio_worker(rx: Receiver<AudioCmd>, shared: Arc<SharedAudioState>, silent: bool) {
    let mut source = ActiveSource::None;
    let mut sink: Option<(u32, AudioSink)> = None;
    let mut playing = false;
    let mut volume = 0.80f32;
    let mut muted = false;
    let mut last_silent_tick = Instant::now();

    loop {
        let handle_cmd = |cmd: AudioCmd,
                          source: &mut ActiveSource,
                          sink: &mut Option<(u32, AudioSink)>,
                          playing: &mut bool,
                          volume: &mut f32,
                          muted: &mut bool|
         -> bool {
            match cmd {
                AudioCmd::PlayFile {
                    path,
                    duration_hint,
                } => match FileDecoder::open(&path, duration_hint) {
                    Ok(dec) => {
                        let sr = dec.sample_rate;
                        shared
                            .duration_ms
                            .store((dec.duration_secs * 1000.0) as u64, Ordering::SeqCst);
                        shared.position_ms.store(0, Ordering::SeqCst);
                        shared.error_flag.store(false, Ordering::SeqCst);
                        *source = ActiveSource::File(Box::new(dec));
                        if sink.as_ref().map(|(r, _)| *r) != Some(sr) {
                            *sink = Some((sr, AudioSink::open(sr, silent)));
                        } else if let Some((_, s)) = sink.as_mut() {
                            s.flush();
                        }
                        *playing = true;
                        shared.playing.store(true, Ordering::SeqCst);
                    }
                    Err(_) => {
                        shared.error_flag.store(true, Ordering::SeqCst);
                        *source = ActiveSource::None;
                        *playing = false;
                        shared.playing.store(false, Ordering::SeqCst);
                        shared.failed.store(true, Ordering::SeqCst);
                    }
                },
                AudioCmd::PlayDemo { seed, duration } => {
                    let demo = DemoSynth::new(seed, duration);
                    let sr = demo.sample_rate;
                    shared
                        .duration_ms
                        .store((duration * 1000.0) as u64, Ordering::SeqCst);
                    shared.position_ms.store(0, Ordering::SeqCst);
                    shared.error_flag.store(false, Ordering::SeqCst);
                    *source = ActiveSource::Demo(demo);
                    if sink.as_ref().map(|(r, _)| *r) != Some(sr) {
                        *sink = Some((sr, AudioSink::open(sr, silent)));
                    } else if let Some((_, s)) = sink.as_mut() {
                        s.flush();
                    }
                    *playing = true;
                    shared.playing.store(true, Ordering::SeqCst);
                }
                AudioCmd::Pause => {
                    *playing = false;
                    shared.playing.store(false, Ordering::SeqCst);
                    if let Some((_, s)) = sink.as_mut() {
                        s.flush();
                    }
                }
                AudioCmd::Resume => {
                    *playing = !matches!(source, ActiveSource::None);
                    shared.playing.store(*playing, Ordering::SeqCst);
                }
                AudioCmd::Stop => {
                    *playing = false;
                    *source = ActiveSource::None;
                    shared.playing.store(false, Ordering::SeqCst);
                    shared.position_ms.store(0, Ordering::SeqCst);
                    if let Some((_, s)) = sink.as_mut() {
                        s.flush();
                    }
                }
                AudioCmd::Seek(secs) => {
                    match source {
                        ActiveSource::File(f) => f.seek(secs),
                        ActiveSource::Demo(d) => d.seek(secs),
                        ActiveSource::None => {}
                    }
                    shared
                        .position_ms
                        .store((secs.max(0.0) * 1000.0) as u64, Ordering::SeqCst);
                    if let Some((_, s)) = sink.as_mut() {
                        s.flush();
                    }
                }
                AudioCmd::SetVolume(v) => *volume = v,
                AudioCmd::SetMuted(m) => *muted = m,
                AudioCmd::Shutdown => return false,
            }
            true
        };

        if !playing {
            match rx.recv_timeout(Duration::from_millis(50)) {
                Ok(cmd) => {
                    if !handle_cmd(
                        cmd,
                        &mut source,
                        &mut sink,
                        &mut playing,
                        &mut volume,
                        &mut muted,
                    ) {
                        break;
                    }
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
            last_silent_tick = Instant::now();
            continue;
        }

        while let Ok(cmd) = rx.try_recv() {
            if !handle_cmd(
                cmd,
                &mut source,
                &mut sink,
                &mut playing,
                &mut volume,
                &mut muted,
            ) {
                return;
            }
        }
        if !playing {
            continue;
        }

        if silent {
            let now = Instant::now();
            let dt = now.duration_since(last_silent_tick).as_secs_f64();
            last_silent_tick = now;
            let cur_ms = shared.position_ms.load(Ordering::Relaxed);
            let dur_ms = shared.duration_ms.load(Ordering::Relaxed).max(1000);
            let next_ms = cur_ms + (dt * 1000.0) as u64;
            if next_ms >= dur_ms {
                shared.position_ms.store(0, Ordering::SeqCst);
                shared.finished.store(true, Ordering::SeqCst);
            } else {
                shared.position_ms.store(next_ms, Ordering::SeqCst);
            }
            thread::sleep(Duration::from_millis(16));
            continue;
        }

        let (chunk_opt, sr, pos) = match &mut source {
            ActiveSource::File(f) => {
                let c = f.next_stereo_chunk();
                (c, f.sample_rate, f.position_secs())
            }
            ActiveSource::Demo(d) => {
                let c = d.next_stereo_chunk();
                (c, d.sample_rate, d.position_secs())
            }
            ActiveSource::None => {
                playing = false;
                shared.playing.store(false, Ordering::SeqCst);
                continue;
            }
        };

        match chunk_opt {
            Some(mut samples) => {
                shared
                    .position_ms
                    .store((pos * 1000.0) as u64, Ordering::Relaxed);
                let gain = if muted { 0.0 } else { volume * volume };
                for s in &mut samples {
                    *s *= gain;
                }
                if sink.as_ref().map(|(r, _)| *r) != Some(sr) {
                    sink = Some((sr, AudioSink::open(sr, silent)));
                }
                if let Some((_, s)) = sink.as_mut() {
                    s.write_stereo(&samples, sr);
                }
            }
            None => {
                if let Some((_, s)) = sink.as_mut() {
                    s.drain();
                }
                playing = false;
                shared.playing.store(false, Ordering::SeqCst);
                shared.finished.store(true, Ordering::SeqCst);
                source = ActiveSource::None;
            }
        }
    }
}
