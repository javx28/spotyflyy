//! Streaming local de video por rangos de bytes (`surcomedia://`) y exportación a MP4 con FFmpeg.

use crate::model::Track;
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::Path;
use std::process::{Command, Stdio};
use tauri::http::{header, Response, StatusCode};

/// Sirve un archivo de video local con soporte de `206 Partial Content` para reproducción fluida en WebKitGTK.
pub fn serve_video_request(path: &Path, range_header: Option<&str>) -> Response<Vec<u8>> {
    let Ok(mut file) = File::open(path) else {
        return Response::builder()
            .status(StatusCode::NOT_FOUND)
            .body(Vec::new())
            .unwrap();
    };

    let total_len = file.metadata().map(|m| m.len()).unwrap_or(0);
    let mime = match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("webm") => "video/webm",
        Some("mov") => "video/quicktime",
        Some("mkv") => "video/x-matroska",
        _ => "video/mp4",
    };

    // Lectura parcial por rangos (máximo 2 MiB por solicitud cuando el rango es abierto).
    if let Some(range) = range_header {
        if let Some(spec) = range.strip_prefix("bytes=") {
            let mut parts = spec.split('-');
            let start = parts.next().and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
            let req_end = parts.next().and_then(|s| s.parse::<u64>().ok());
            if start < total_len {
                let default_end = (start + 2 * 1024 * 1024 - 1).min(total_len - 1);
                let end = req_end.unwrap_or(default_end).min(total_len - 1);
                let chunk_len = (end - start + 1) as usize;

                if file.seek(SeekFrom::Start(start)).is_ok() {
                    let mut buf = vec![0u8; chunk_len];
                    if file.read_exact(&mut buf).is_ok() {
                        return Response::builder()
                            .status(StatusCode::PARTIAL_CONTENT)
                            .header(header::CONTENT_TYPE, mime)
                            .header(header::ACCEPT_RANGES, "bytes")
                            .header(header::CONTENT_LENGTH, chunk_len.to_string())
                            .header(
                                header::CONTENT_RANGE,
                                format!("bytes {start}-{end}/{total_len}"),
                            )
                            .body(buf)
                            .unwrap();
                    }
                }
            }
        }
    }

    let mut all = Vec::new();
    let _ = file.read_to_end(&mut all);
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, mime)
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_LENGTH, all.len().to_string())
        .body(all)
        .unwrap()
}

/// Exporta una canción a `.mp4` usando su video asociado (en bucle) o generando un video con su disco de vinilo girando.
pub fn export_track_to_mp4(
    track: &Track,
    disc_png_base64: Option<&str>,
    dominant_color: [u8; 3],
    output_path: &Path,
) -> Result<(), String> {
    let pid = std::process::id();
    let tmp_dir = std::env::temp_dir();

    // 1. Preparar entrada de audio (archivo real o WAV sintetizado para pistas demo).
    let tmp_wav = tmp_dir.join(format!("surco_export_audio_{pid}.wav"));
    let audio_path = if let Some(real) = &track.path {
        if !real.is_file() {
            return Err("No se encontró el archivo de audio original en disco.".to_string());
        }
        real.clone()
    } else {
        write_demo_wav(
            track.demo_seed.unwrap_or(101),
            track.duration_secs.max(12.0).min(300.0),
            &tmp_wav,
        )?;
        tmp_wav.clone()
    };

    // 2. Caso A: pista con video local asociado -> combinar en bucle con audio y H.264/MPEG4.
    if let Some(video_path) = &track.video_path {
        if video_path.is_file() {
            let res = run_ffmpeg_video_mux(video_path, &audio_path, output_path);
            let _ = std::fs::remove_file(&tmp_wav);
            return res;
        }
    }

    // 3. Caso B: generar video 720×720 con el disco de vinilo girando sobre color ambiental.
    let tmp_disc = tmp_dir.join(format!("surco_export_disc_{pid}.png"));
    let has_disc_png = if let Some(raw_b64) = disc_png_base64 {
        let clean = raw_b64
            .split_once(',')
            .map(|(_, b)| b)
            .unwrap_or(raw_b64);
        match BASE64.decode(clean) {
            Ok(bytes) => std::fs::write(&tmp_disc, bytes).is_ok(),
            Err(_) => false,
        }
    } else {
        false
    };

    if !has_disc_png {
        create_fallback_disc_png(&tmp_disc, dominant_color)?;
    }

    let bg_hex = format!(
        "0x{:02x}{:02x}{:02x}",
        (dominant_color[0] as u16 / 3).min(70),
        (dominant_color[1] as u16 / 3).min(70),
        (dominant_color[2] as u16 / 3).min(70),
    );

    let res = run_ffmpeg_vinyl_render(&tmp_disc, &audio_path, &bg_hex, output_path);
    let _ = std::fs::remove_file(&tmp_wav);
    let _ = std::fs::remove_file(&tmp_disc);
    res
}

fn run_ffmpeg_video_mux(
    video_path: &Path,
    audio_path: &Path,
    output_path: &Path,
) -> Result<(), String> {
    let run = |vcodec: &[&str]| -> Result<(), String> {
        let out = Command::new("ffmpeg")
            .args(["-y", "-stream_loop", "-1", "-i"])
            .arg(video_path)
            .arg("-i")
            .arg(audio_path)
            .args([
                "-map",
                "0:v:0",
                "-map",
                "1:a:0",
                "-vf",
                "scale=trunc(iw/2)*2:trunc(ih/2)*2",
            ])
            .args(vcodec)
            .args([
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "256k",
                "-shortest",
                "-movflags",
                "+faststart",
            ])
            .arg(output_path)
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .output()
            .map_err(|e| format!("No se pudo ejecutar ffmpeg: {e}"))?;

        if out.status.success() {
            Ok(())
        } else {
            Err(String::from_utf8_lossy(&out.stderr).to_string())
        }
    };

    run(&["-c:v", "libopenh264", "-b:v", "4M"])
        .or_else(|_| run(&["-c:v", "mpeg4", "-q:v", "3"]))
}

fn run_ffmpeg_vinyl_render(
    disc_png: &Path,
    audio_path: &Path,
    bg_hex: &str,
    output_path: &Path,
) -> Result<(), String> {
    let vf = format!(
        "scale=540:540,format=rgba,rotate=t*1.35:ow=720:oh=720:c={bg_hex},format=yuv420p"
    );

    let run = |vcodec: &[&str]| -> Result<(), String> {
        let out = Command::new("ffmpeg")
            .args(["-y", "-loop", "1", "-framerate", "30", "-i"])
            .arg(disc_png)
            .arg("-i")
            .arg(audio_path)
            .args(["-vf", &vf, "-map", "0:v:0", "-map", "1:a:0"])
            .args(vcodec)
            .args([
                "-c:a",
                "aac",
                "-b:a",
                "256k",
                "-shortest",
                "-movflags",
                "+faststart",
            ])
            .arg(output_path)
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .output()
            .map_err(|e| format!("No se pudo ejecutar ffmpeg: {e}"))?;

        if out.status.success() {
            Ok(())
        } else {
            Err(String::from_utf8_lossy(&out.stderr).to_string())
        }
    };

    run(&["-c:v", "libopenh264", "-b:v", "3M"])
        .or_else(|_| run(&["-c:v", "mpeg4", "-q:v", "3"]))
}

fn create_fallback_disc_png(out_path: &Path, color: [u8; 3]) -> Result<(), String> {
    let size = 512u32;
    let half = size as f32 / 2.0;
    let mut img = image::RgbaImage::new(size, size);
    for (x, y, px) in img.enumerate_pixels_mut() {
        let dx = (x as f32 + 0.5 - half) / half;
        let dy = (y as f32 + 0.5 - half) / half;
        let r = (dx * dx + dy * dy).sqrt();
        if r >= 0.98 || r < 0.045 {
            *px = image::Rgba([0, 0, 0, 0]);
        } else if r < 0.34 {
            *px = image::Rgba([color[0], color[1], color[2], 255]);
        } else {
            let g = ((r * 180.0).sin() * 10.0) as i16;
            let v = (24 + g).clamp(10, 46) as u8;
            *px = image::Rgba([v, v, v + 2, 255]);
        }
    }
    img.save(out_path)
        .map_err(|e| format!("Error al crear PNG del vinilo: {e}"))
}

/// Genera un WAV estéreo con el mismo sintetizador analógico lo-fi para exportar pistas demo a MP4.
fn write_demo_wav(seed: u32, duration_secs: f64, out_path: &Path) -> Result<(), String> {
    let sample_rate = 44_100u32;
    let total_frames = (duration_secs * sample_rate as f64) as u32;
    let data_bytes = total_frames * 4; // 2 canales * 16-bit

    let mut file =
        File::create(out_path).map_err(|e| format!("No se pudo crear WAV temporal: {e}"))?;

    // Cabecera RIFF/WAV estándar
    file.write_all(b"RIFF").map_err(|e| e.to_string())?;
    file.write_all(&(36 + data_bytes).to_le_bytes())
        .map_err(|e| e.to_string())?;
    file.write_all(b"WAVEfmt ").map_err(|e| e.to_string())?;
    file.write_all(&16u32.to_le_bytes())
        .map_err(|e| e.to_string())?;
    file.write_all(&1u16.to_le_bytes())
        .map_err(|e| e.to_string())?; // PCM
    file.write_all(&2u16.to_le_bytes())
        .map_err(|e| e.to_string())?; // Estéreo
    file.write_all(&sample_rate.to_le_bytes())
        .map_err(|e| e.to_string())?;
    file.write_all(&(sample_rate * 4).to_le_bytes())
        .map_err(|e| e.to_string())?;
    file.write_all(&4u16.to_le_bytes())
        .map_err(|e| e.to_string())?;
    file.write_all(&16u16.to_le_bytes())
        .map_err(|e| e.to_string())?;
    file.write_all(b"data").map_err(|e| e.to_string())?;
    file.write_all(&data_bytes.to_le_bytes())
        .map_err(|e| e.to_string())?;

    const PROGRESSIONS: &[[f32; 4]] = &[
        [220.00, 261.63, 329.63, 392.00],
        [174.61, 220.00, 261.63, 329.63],
        [196.00, 246.94, 293.66, 349.23],
        [164.81, 196.00, 246.94, 293.66],
    ];
    let base_shift = match seed % 4 {
        0 => 1.0,
        1 => 1.12246,
        2 => 0.89090,
        _ => 1.05946,
    };

    let sr = sample_rate as f32;
    let mut pcm = Vec::with_capacity(16384);
    for i in 0..total_frames {
        let t = i as f32 / sr;
        let bar = ((t / 3.5) as usize + seed as usize) % PROGRESSIONS.len();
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

        pcm.extend_from_slice(&((l * 32767.0) as i16).to_le_bytes());
        pcm.extend_from_slice(&((r * 32767.0) as i16).to_le_bytes());
        if pcm.len() >= 16384 {
            file.write_all(&pcm).map_err(|e| e.to_string())?;
            pcm.clear();
        }
    }
    if !pcm.is_empty() {
        file.write_all(&pcm).map_err(|e| e.to_string())?;
    }
    Ok(())
}
