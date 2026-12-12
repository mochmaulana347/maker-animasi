use base64::{engine::general_purpose::STANDARD, Engine};
use std::fs;
use std::path::PathBuf;
use std::process::Command;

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

#[tauri::command]
fn encode_mp4(folder: String, fps: u32, audio_wav: Option<String>) -> Result<String, String> {
    let dir = PathBuf::from(&folder);
    let nama = dir
        .file_name()
        .map(|n| n.to_string_lossy().replace(".render-", ""))
        .unwrap_or_else(|| "video".into());
    let induk = dir.parent().map(|p| p.to_path_buf()).unwrap_or_else(|| PathBuf::from("."));
    let hasil = induk.join(format!("{nama}.mp4"));

    let mut cmd = Command::new("ffmpeg");
    cmd.args(["-y", "-framerate", &fps.to_string()])
        .arg("-i")
        .arg(dir.join("frame-%06d.jpg"));
    let audio_path = dir.join("musik.wav");
    if let Some(wav) = audio_wav {
        let bytes = STANDARD.decode(wav).map_err(|e| format!("Data audio rusak: {e}"))?;
        fs::write(&audio_path, bytes).map_err(|e| format!("Tidak bisa menulis audio: {e}"))?;
        cmd.arg("-i").arg(&audio_path);
    }
    cmd.args([
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "medium",
        "-movflags", "+faststart",
    ]);
    if audio_path.exists() {
        cmd.args(["-c:a", "aac", "-b:a", "160k", "-shortest"]);
    }
    cmd.arg(&hasil);

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let out = cmd.output().map_err(|_| {
        "ffmpeg tidak ditemukan. Pasang ffmpeg (winget install Gyan.FFmpeg) lalu buka lagi Maker, \
         atau pakai Mode Cepat."
            .to_string()
    })?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        let ekor: String = err.chars().rev().take(600).collect::<String>().chars().rev().collect();
        return Err(format!("ffmpeg gagal: {ekor}"));
    }
    let _ = fs::remove_dir_all(&dir);
    Ok(hasil.to_string_lossy().into_owned())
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
