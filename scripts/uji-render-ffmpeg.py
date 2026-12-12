#!/usr/bin/env python3
"""Uji render Mode Kualitas dengan ffmpeg bawaan (minimal, LGPL).

Membuat frame BMP bergerak + WAV nada, meng-encode persis seperti
encode_mp4 di Rust (h264_mf, nv12, pc_vbr, AAC, faststart), lalu
memverifikasi MP4 hasil: ada trek video (avc1) dan audio (mp4a),
durasi masuk akal, ukuran tidak kosong.

Pakai: python scripts/uji-render-ffmpeg.py [path/ffmpeg.exe] [folder-kerja]
Di CI Windows ini membuktikan installer membawa ffmpeg yang benar-benar
bisa render MP4 ber-audio tanpa winget/install apa pun.
"""
import math
import os
import struct
import subprocess
import sys
import wave

FFMPEG = sys.argv[1] if len(sys.argv) > 1 else "ffmpeg"
KERJA = sys.argv[2] if len(sys.argv) > 2 else "uji-render-ffmpeg"
FPS, DETIK, W, H = 24, 2, 360, 640


def tulis_bmp(path, geser):
    # BMP 24-bit sederhana: gradasi + kotak bergerak.
    baris = (W * 3 + 3) & ~3
    data = bytearray()
    for y in range(H - 1, -1, -1):
        row = bytearray()
        for x in range(W):
            kotak = abs(x - (60 + geser * 8)) < 50 and abs(y - 320) < 50
            r, g, b = (240, 180, 60) if kotak else (x * 255 // W, 90, y * 255 // H)
            row += bytes((b, g, r))
        row += b"\x00" * (baris - W * 3)
        data += row
    header = b"BM" + struct.pack("<IHHI", 54 + len(data), 0, 0, 54)
    header += struct.pack("<IiiHHIIiiII", 40, W, H, 1, 24, 0, len(data), 2835, 2835, 0, 0)
    with open(path, "wb") as f:
        f.write(header + data)


def main():
    os.makedirs(KERJA, exist_ok=True)
    for i in range(FPS * DETIK):
        tulis_bmp(os.path.join(KERJA, f"frame-{i:06d}.bmp"), i)
    with wave.open(os.path.join(KERJA, "musik.wav"), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(44100)
        frames = b"".join(
            struct.pack("<hh", int(9000 * math.sin(2 * math.pi * 440 * t / 44100)),
                        int(9000 * math.sin(2 * math.pi * 554 * t / 44100)))
            for t in range(44100 * DETIK))
        w.writeframes(frames)

    hasil = os.path.join(KERJA, "hasil.mp4")
    bitrate = max(2_000_000, min(20_000_000, W * H * FPS // 7))
    cmd = [FFMPEG, "-y", "-framerate", str(FPS),
           "-i", os.path.join(KERJA, "frame-%06d.bmp"),
           "-i", os.path.join(KERJA, "musik.wav"),
           "-c:v", "h264_mf", "-pix_fmt", "nv12",
           "-rate_control", "pc_vbr", "-b:v", str(bitrate),
           "-maxrate", str(bitrate * 3 // 2), "-bufsize", str(bitrate * 2),
           "-movflags", "+faststart",
           "-c:a", "aac", "-b:a", "160k", "-shortest", hasil]
    print("Jalankan:", " ".join(cmd))
    p = subprocess.run(cmd, capture_output=True, text=True)
    print(p.stderr[-2000:])
    assert p.returncode == 0, f"ffmpeg keluar dengan kode {p.returncode}"
    ukuran = os.path.getsize(hasil)
    assert ukuran > 20_000, f"MP4 terlalu kecil: {ukuran} byte"
    isi = open(hasil, "rb").read()
    for tanda in (b"ftyp", b"moov", b"avc1", b"mp4a"):
        assert tanda in isi, f"MP4 tidak mengandung {tanda!r}"
    # mvhd: timescale + duration -> durasi detik
    i = isi.index(b"mvhd")
    versi = isi[i + 4]
    if versi == 0:
        skala, durasi = struct.unpack(">II", isi[i + 16:i + 24])
    else:
        skala, durasi = struct.unpack(">IQ", isi[i + 24:i + 36])
    detik = durasi / skala
    assert 1.5 < detik < 2.6, f"durasi MP4 aneh: {detik:.2f} detik"
    print(f"LULUS: {hasil} {ukuran} byte, durasi {detik:.2f} detik, video avc1 + audio mp4a")


if __name__ == "__main__":
    main()
