#!/usr/bin/env bash
# Bangun ffmpeg.exe Windows MINIMAL untuk dibundel ke installer Maker.
#
# Kenapa bukan build siap pakai (BtbN/Gyan)? Build LGPL siap pakai
# avcodec-nya saja ~94 MB dan tidak punya libx264 (GPL). Build minimal ini
# hanya berisi yang benar-benar dipakai render Mode Kualitas:
#   masuk : frame JPEG (image2/mjpeg) + WAV PCM 16-bit
#   keluar: MP4 H.264 (encoder Media Foundation bawaan Windows) + AAC
# Hasilnya beberapa MB, lisensi LGPL-2.1+ (tanpa komponen GPL/nonfree),
# dan user tidak perlu winget/install apa pun — ffmpeg ikut terpasang
# bersama Maker (auto-install lewat installer).
#
# Pakai: bash scripts/build-ffmpeg-minimal.sh [folder-tujuan]
# Butuh: gcc-mingw-w64-x86-64, nasm, curl, tar, xz (di CI ubuntu-latest).
set -euo pipefail

VERSI="${FFMPEG_VERSI:-7.1.1}"
mkdir -p "${1:-src-tauri/resources/ffmpeg}"
DEST="$(cd "${1:-src-tauri/resources/ffmpeg}" && pwd)"
KERJA="$(mktemp -d)"
trap 'rm -rf "$KERJA"' EXIT

echo "== Unduh sumber FFmpeg $VERSI"
curl -fsSL "https://ffmpeg.org/releases/ffmpeg-${VERSI}.tar.xz" -o "$KERJA/ffmpeg.tar.xz"
SHA256="${FFMPEG_SHA256:-733984395e0dbbe5c046abda2dc49a5544e7e0e1e2366bba849222ae9e3a03b1}"
echo "${SHA256}  $KERJA/ffmpeg.tar.xz" | sha256sum -c -
tar --no-same-owner -xf "$KERJA/ffmpeg.tar.xz" -C "$KERJA"
cd "$KERJA/ffmpeg-${VERSI}"

echo "== Configure minimal LGPL (cross-compile mingw-w64)"
# Tanpa nasm configure menolak; CI memasang nasm, lokal boleh tanpa asm.
ASM=()
command -v nasm >/dev/null 2>&1 || ASM=(--disable-x86asm)
./configure "${ASM[@]}" \
  --prefix="$KERJA/out" \
  --target-os=mingw32 --arch=x86_64 \
  --cross-prefix=x86_64-w64-mingw32- --enable-cross-compile \
  --disable-everything --disable-autodetect \
  --disable-doc --disable-debug --disable-network \
  --enable-small --enable-static --disable-shared \
  --enable-ffmpeg --disable-ffplay --disable-ffprobe \
  --enable-mediafoundation \
  --enable-protocol=file,pipe \
  --enable-demuxer=image2,wav \
  --enable-decoder=mjpeg,bmp,pcm_s16le,pcm_s24le,pcm_f32le \
  --enable-parser=mjpeg \
  --enable-encoder=h264_mf,aac \
  --enable-muxer=mp4,null \
  --enable-filter=scale,format,fps,aresample,aformat,anull,null \
  --enable-swscale --enable-swresample \
  --extra-ldflags="-static" \
  --extra-cflags="-Os"

echo "== Compile"
make -j"$(nproc)" ffmpeg.exe

cp ffmpeg.exe "$DEST/ffmpeg.exe"
cp LICENSE.md "$DEST/LICENSE-ffmpeg.md"
cp COPYING.LGPLv2.1 "$DEST/COPYING.LGPLv2.1.txt"
cat > "$DEST/NOTICE-ffmpeg.txt" <<EOF
FFmpeg $VERSI — build minimal untuk Maker Animasi Kampung
Lisensi: GNU Lesser General Public License v2.1 or later (LGPL-2.1+).
Lihat LICENSE-ffmpeg.md dan COPYING.LGPLv2.1.txt di folder ini.

Build ini dikompilasi dari sumber resmi https://ffmpeg.org/releases/ffmpeg-${VERSI}.tar.xz
tanpa komponen GPL dan tanpa komponen nonfree. Encoder H.264 memakai
Media Foundation bawaan Windows (h264_mf); tidak ada libx264 di dalamnya.

Konfigurasi persisnya ada di scripts/build-ffmpeg-minimal.sh pada repo
Maker Animasi Kampung. Kode sumber FFmpeg tersedia di https://ffmpeg.org/download.html
EOF
x86_64-w64-mingw32-strip "$DEST/ffmpeg.exe" || true
ls -la "$DEST"
echo "Selesai: $DEST/ffmpeg.exe"
