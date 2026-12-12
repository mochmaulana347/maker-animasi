use base64::{engine::general_purpose::STANDARD, Engine};
use std::fs;
use std::path::PathBuf;
use std::process::Command;
use tauri::Manager;

fn folder_default() -> PathBuf {
    if let Ok(home) = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")) {
        let videos = PathBuf::from(&home).join("Videos").join("MakerAnimasi");
        return videos;
    }
    PathBuf::from("MakerAnimasi")
}

fn bersihkan_nama(s: &str) -> String {
    let bersih: String = s
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '-' })
        .collect();
    let bersih = bersih.trim_matches('-').to_string();
    if bersih.is_empty() { "video".into() } else { bersih }
}

/// Kandidat ffmpeg, urut prioritas:
/// 1. ffmpeg bawaan yang ikut terpasang bersama Maker (auto-install lewat
///    installer — user tidak perlu winget/install apa pun),
/// 2. ffmpeg.exe di sebelah executable Maker (portable/manual),
/// 3. ffmpeg sistem dari PATH (mis. hasil winget user sendiri).
/// Mengembalikan (path, apakah_bawaan).
fn kandidat_ffmpeg(app: &tauri::AppHandle) -> Vec<(PathBuf, bool)> {
    let mut daftar: Vec<(PathBuf, bool)> = Vec::new();
    if let Ok(res) = app.path().resource_dir() {
        daftar.push((res.join("ffmpeg").join("ffmpeg.exe"), true));
        daftar.push((res.join("ffmpeg.exe"), true));
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            daftar.push((dir.join("ffmpeg").join("ffmpeg.exe"), true));
            daftar.push((dir.join("ffmpeg.exe"), true));
        }
    }
    daftar.retain(|(p, _)| p.is_file());
    daftar.push((PathBuf::from("ffmpeg"), false));
    daftar
}

/// Ukuran frame dari header JPEG (SOF0/SOF2) untuk menghitung bitrate.
fn ukuran_jpeg(path: &PathBuf) -> Option<(u32, u32)> {
    let data = fs::read(path).ok()?;
    let mut i = 2usize;
    while i + 9 < data.len() {
        if data[i] != 0xFF {
            return None;
        }
        let marker = data[i + 1];
        let len = ((data[i + 2] as usize) << 8) | data[i + 3] as usize;
        if marker == 0xC0 || marker == 0xC2 {
            let h = ((data[i + 5] as u32) << 8) | data[i + 6] as u32;
            let w = ((data[i + 7] as u32) << 8) | data[i + 8] as u32;
            return Some((w, h));
        }
        i += 2 + len;
    }
    None
}

#[tauri::command]
fn siapkan_folder_render(folder: Option<String>, judul: String) -> Result<String, String> {
    let dasar = folder
        .filter(|f| !f.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(folder_default);
    let kerja = dasar.join(format!(".render-{}", bersihkan_nama(&judul)));
    if kerja.exists() {
        let _ = fs::remove_dir_all(&kerja);
    }
    fs::create_dir_all(&kerja).map_err(|e| format!("Tidak bisa membuat folder {}: {e}", kerja.display()))?;
    Ok(kerja.to_string_lossy().into_owned())
}

#[tauri::command]
fn simpan_frame(folder: String, indeks: u32, data: String) -> Result<(), String> {
    let bytes = STANDARD.decode(data).map_err(|e| format!("Data frame rusak: {e}"))?;
    let path = PathBuf::from(&folder).join(format!("frame-{indeks:06}.jpg"));
    fs::write(&path, bytes).map_err(|e| format!("Tidak bisa menulis {}: {e}", path.display()))
}

/// Satu percobaan encode. `encoder` menentukan argumen video:
/// - libx264: kualitas CRF 18 (ffmpeg sistem hasil winget dsb.)
/// - h264_mf: encoder H.264 bawaan Windows (ffmpeg minimal bawaan Maker,
///   build LGPL tanpa libx264) — bitrate VBR dari resolusi/fps.
fn coba_encode(
    ffmpeg: &PathBuf,
    encoder: &str,
    dir: &PathBuf,
    fps: u32,
    ada_audio: bool,
    hasil: &PathBuf,
) -> Result<(), String> {
    let mut cmd = Command::new(ffmpeg);
    cmd.args(["-y", "-framerate", &fps.to_string()])
        .arg("-i")
        .arg(dir.join("frame-%06d.jpg"));
    if ada_audio {
        cmd.arg("-i").arg(dir.join("musik.wav"));
    }
    match encoder {
        "libx264" => {
            cmd.args([
                "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "medium",
            ]);
        }
        _ => {
            // h264_mf: nv12 paling kompatibel (termasuk hardware encoder).
            let (w, h) = ukuran_jpeg(&dir.join("frame-000000.jpg")).unwrap_or((1080, 1920));
            let bitrate = ((w as u64 * h as u64 * fps as u64) / 7).clamp(2_000_000, 20_000_000);
            cmd.args([
                "-c:v", "h264_mf", "-pix_fmt", "nv12",
                "-rate_control", "pc_vbr",
                "-b:v", &bitrate.to_string(),
                "-maxrate", &(bitrate * 3 / 2).to_string(),
                "-bufsize", &(bitrate * 2).to_string(),
            ]);
        }
    }
    cmd.args(["-movflags", "+faststart"]);
    if ada_audio {
        cmd.args(["-c:a", "aac", "-b:a", "160k", "-shortest"]);
    }
    cmd.arg(hasil);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let out = cmd
        .output()
        .map_err(|e| format!("tidak bisa menjalankan {}: {e}", ffmpeg.display()))?;
    if out.status.success() && hasil.is_file() {
        return Ok(());
    }
    let err = String::from_utf8_lossy(&out.stderr);
    let ekor: String = err.chars().rev().take(600).collect::<String>().chars().rev().collect();
    Err(format!("{} ({encoder}) gagal: {ekor}", ffmpeg.display()))
}

#[tauri::command]
fn encode_mp4(
    app: tauri::AppHandle,
    folder: String,
    fps: u32,
    audio_wav: Option<String>,
) -> Result<String, String> {
    let dir = PathBuf::from(&folder);
    let nama = dir
        .file_name()
        .map(|n| n.to_string_lossy().replace(".render-", ""))
        .unwrap_or_else(|| "video".into());
    let induk = dir.parent().map(|p| p.to_path_buf()).unwrap_or_else(|| PathBuf::from("."));
    let hasil = induk.join(format!("{nama}.mp4"));

    let audio_path = dir.join("musik.wav");
    if let Some(wav) = audio_wav {
        let bytes = STANDARD.decode(wav).map_err(|e| format!("Data audio rusak: {e}"))?;
        fs::write(&audio_path, bytes).map_err(|e| format!("Tidak bisa menulis audio: {e}"))?;
    }
    let ada_audio = audio_path.exists();

    // Bawaan dulu (h264_mf), lalu sistem (libx264, cadangan h264_mf).
    let mut percobaan: Vec<(PathBuf, &str)> = Vec::new();
    for (path, bawaan) in kandidat_ffmpeg(&app) {
        if bawaan {
            percobaan.push((path, "h264_mf"));
        } else {
            percobaan.push((path.clone(), "libx264"));
            percobaan.push((path, "h264_mf"));
        }
    }
    let mut kesalahan: Vec<String> = Vec::new();
    for (ffmpeg, encoder) in &percobaan {
        match coba_encode(ffmpeg, encoder, &dir, fps, ada_audio, &hasil) {
            Ok(()) => {
                let _ = fs::remove_dir_all(&dir);
                return Ok(hasil.to_string_lossy().into_owned());
            }
            Err(e) => kesalahan.push(e),
        }
    }
    Err(format!(
        "Render Kualitas gagal di semua ffmpeg yang dicoba. \
         ffmpeg bawaan Maker seharusnya ikut terpasang; coba pasang ulang Maker versi terbaru, \
         atau pakai Mode Cepat. Detail: {}",
        kesalahan.join(" | ")
    ))
}

#[tauri::command]
fn simpan_video(folder: Option<String>, nama: String, data: String) -> Result<String, String> {
    let dasar = folder
        .filter(|f| !f.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(folder_default);
    fs::create_dir_all(&dasar).map_err(|e| format!("Tidak bisa membuat folder: {e}"))?;
    let bytes = STANDARD.decode(data).map_err(|e| format!("Data video rusak: {e}"))?;
    let path = dasar.join(bersihkan_nama(nama.trim_end_matches(".mp4").trim_end_matches(".webm"))
        + if nama.ends_with(".webm") { ".webm" } else { ".mp4" });
    fs::write(&path, bytes).map_err(|e| format!("Tidak bisa menulis {}: {e}", path.display()))?;
    Ok(path.to_string_lossy().into_owned())
}

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            siapkan_folder_render,
            simpan_frame,
            encode_mp4,
            simpan_video
        ])
        .run(tauri::generate_context!())
        .expect("gagal menjalankan Maker Animasi Kampung");
}
