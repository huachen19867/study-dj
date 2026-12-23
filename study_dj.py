"""Windows console player. The standalone browser player uses the same stations.js.

Control via control.json in the same directory:
  {"volume": 0.55, "action": "next" | "pause" | "resume" | "stop" | "jump:<id>"}
"""
import ctypes
from ctypes import wintypes
import json
import os
from pathlib import Path
import struct
import subprocess
import shutil
from urllib.request import getproxies
import time

ROOT = Path(__file__).resolve().parent
CONTROL_FILE = ROOT / "control.json"
STATUS_FILE = ROOT / "now_playing.json"

FFMPEG = shutil.which("ffmpeg")
if not FFMPEG:
    import imageio_ffmpeg
    FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

PROXY = getproxies().get("https") or getproxies().get("http")
CHANNELS = json.loads((ROOT / "stations.js").read_text("utf-8").split("=", 1)[1].strip().rstrip(";"))

ROTATE_SECONDS = 18 * 60  # Switch genre automatically every 18 minutes

# --- Minimal Windows winmm waveOut 44.1kHz 16-bit Stereo Streaming Player ---
winmm = ctypes.windll.winmm
WAVE_MAPPER = 0xFFFFFFFF
WAVE_FORMAT_PCM = 1
WHDR_DONE = 0x00000001


class WAVEFORMATEX(ctypes.Structure):
    _fields_ = [
        ("wFormatTag", wintypes.WORD),
        ("nChannels", wintypes.WORD),
        ("nSamplesPerSec", wintypes.DWORD),
        ("nAvgBytesPerSec", wintypes.DWORD),
        ("nBlockAlign", wintypes.WORD),
        ("wBitsPerSample", wintypes.WORD),
        ("cbSize", wintypes.WORD),
    ]


class WAVEHDR(ctypes.Structure):
    _fields_ = [
        ("lpData", ctypes.c_char_p),
        ("dwBufferLength", wintypes.DWORD),
        ("dwBytesRecorded", wintypes.DWORD),
        ("dwUser", ctypes.c_void_p),
        ("dwFlags", wintypes.DWORD),
        ("dwLoops", wintypes.DWORD),
        ("lpNext", ctypes.c_void_p),
        ("reserved", ctypes.c_void_p),
    ]


class WaveOutPlayer:
    def __init__(self, rate=44100, channels=2, n_buffers=8):
        self.hwo = wintypes.HANDLE()
        wfx = WAVEFORMATEX(
            WAVE_FORMAT_PCM, channels, rate, rate * channels * 2, channels * 2, 16, 0
        )
        res = winmm.waveOutOpen(ctypes.byref(self.hwo), WAVE_MAPPER, ctypes.byref(wfx), 0, 0, 0)
        if res != 0:
            raise RuntimeError(f"waveOutOpen failed with code {res}")
        self.headers = []
        self.bufs = []
        for _ in range(n_buffers):
            self.headers.append(WAVEHDR())
            self.bufs.append(None)
        self.idx = 0
        self.paused = False

    def write(self, pcm_bytes):
        i = self.idx % len(self.headers)
        hdr = self.headers[i]
        if self.bufs[i] is not None:
            while not (hdr.dwFlags & WHDR_DONE):
                time.sleep(0.01)
            winmm.waveOutUnprepareHeader(self.hwo, ctypes.byref(hdr), ctypes.sizeof(WAVEHDR))
        buf = ctypes.create_string_buffer(pcm_bytes)
        self.bufs[i] = buf
        hdr.lpData = ctypes.cast(buf, ctypes.c_char_p)
        hdr.dwBufferLength = len(pcm_bytes)
        hdr.dwFlags = 0
        winmm.waveOutPrepareHeader(self.hwo, ctypes.byref(hdr), ctypes.sizeof(WAVEHDR))
        winmm.waveOutWrite(self.hwo, ctypes.byref(hdr), ctypes.sizeof(WAVEHDR))
        self.idx += 1

    def set_pause(self, pause):
        if pause and not self.paused:
            winmm.waveOutPause(self.hwo)
            self.paused = True
        elif not pause and self.paused:
            winmm.waveOutRestart(self.hwo)
            self.paused = False

    def reset(self):
        winmm.waveOutReset(self.hwo)
        for i, hdr in enumerate(self.headers):
            if self.bufs[i] is not None:
                winmm.waveOutUnprepareHeader(self.hwo, ctypes.byref(hdr), ctypes.sizeof(WAVEHDR))
                self.bufs[i] = None

    def close(self):
        self.reset()
        winmm.waveOutClose(self.hwo)


def scale_pcm16(data, gain):
    if gain >= 0.999:
        return data
    if gain <= 0.001:
        return b"\x00" * len(data)
    n = len(data) // 2
    samples = struct.unpack(f"<{n}h", data)
    scaled = [max(-32768, min(32767, int(s * gain))) for s in samples]
    return struct.pack(f"<{n}h", *scaled)


def read_control():
    if not CONTROL_FILE.exists():
        return {"volume": 0.55, "action": ""}
    try:
        return json.loads(CONTROL_FILE.read_text(encoding="utf-8-sig"))
    except Exception:
        return {"volume": 0.55, "action": ""}


def clear_action(ctrl):
    if ctrl.get("action"):
        ctrl["action"] = ""
        CONTROL_FILE.write_text(json.dumps(ctrl, ensure_ascii=False, indent=2), encoding="utf-8")


def write_status(ch, idx, state, vol):
    STATUS_FILE.write_text(
        json.dumps(
            {
                "channel_id": ch["id"],
                "channel_name": ch["name"],
                "url": ch["url"],
                "index": idx,
                "state": state,
                "volume": vol,
                "updated_at": time.strftime("%Y-%m-%d %H:%M:%S"),
                "pid": os.getpid(),
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )


def open_ffmpeg_stream(channel):
    env = os.environ.copy()
    if channel.get("direct"):
        for key in ("http_proxy", "https_proxy", "all_proxy"):
            env.pop(key, None)
            env.pop(key.upper(), None)
    elif PROXY:
        env.update(http_proxy=PROXY, https_proxy=PROXY)
    cmd = [
        FFMPEG,
        "-hide_banner",
        "-loglevel", "error",
        "-reconnect", "1",
        "-reconnect_streamed", "1",
        "-reconnect_delay_max", "5",
        "-user_agent", "StudyDJ/1.0 (Windows; Internet Radio Player)",
        "-rw_timeout", "12000000",
        "-i", channel["url"],
        "-f", "s16le",
        "-ac", "2",
        "-ar", "44100",
        "pipe:1",
    ]
    return subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env)


def main():
    if not CONTROL_FILE.exists():
        CONTROL_FILE.write_text(json.dumps({"volume": 0.55, "action": ""}, indent=2), encoding="utf-8")

    player = WaveOutPlayer(44100, 2, n_buffers=8)
    idx = 0
    chunk_size = 44100 * 2 * 2 // 10  # 0.1s per chunk = 17640 bytes
    try:
        while True:
            ch = CHANNELS[idx % len(CHANNELS)]
            ctrl = read_control()
            vol = float(ctrl.get("volume", 0.55))
            write_status(ch, idx, "connecting", vol)
            print(f"[DJ] Now playing: {ch['name']}", flush=True)

            proc = open_ffmpeg_stream(ch)
            started = time.time()
            fade_chunks = 0
            switch_reason = "rotate"

            try:
                while True:
                    ctrl = read_control()
                    vol = float(ctrl.get("volume", 0.55))
                    act = str(ctrl.get("action", "")).strip()

                    if act == "stop":
                        clear_action(ctrl)
                        write_status(ch, idx, "stopped", vol)
                        return
                    if act == "pause":
                        clear_action(ctrl)
                        player.set_pause(True)
                        write_status(ch, idx, "paused", vol)
                        time.sleep(0.25)
                        continue
                    elif act == "resume":
                        player.set_pause(False)
                        clear_action(ctrl)
                        write_status(ch, idx, "playing", vol)
                    elif act == "next":
                        clear_action(ctrl)
                        idx = (idx + 1) % len(CHANNELS)
                        switch_reason = "next"
                        break
                    elif act.startswith("jump:"):
                        target = act.split(":", 1)[1].strip()
                        clear_action(ctrl)
                        for j, c in enumerate(CHANNELS):
                            if c["id"] == target:
                                idx = j
                                switch_reason = "jump"
                                break
                        if switch_reason == "jump":
                            break

                    if player.paused:
                        time.sleep(0.25)
                        continue

                    data = proc.stdout.read(chunk_size)
                    if not data or len(data) < 4:
                        print(f"[DJ] Stream ended/dropped on {ch['id']}, moving to next...", flush=True)
                        idx = (idx + 1) % len(CHANNELS)
                        switch_reason = "drop"
                        break

                    # Smooth 1.2s fade-in on channel switch
                    fade_chunks += 1
                    fade_gain = min(1.0, fade_chunks / 12.0)
                    player.write(scale_pcm16(data, vol * fade_gain))
                    if fade_chunks == 1:
                        write_status(ch, idx, "playing", vol)

                    if time.time() - started >= ROTATE_SECONDS:
                        idx = (idx + 1) % len(CHANNELS)
                        switch_reason = "rotate"
                        break
            finally:
                try:
                    proc.terminate()
                    proc.wait(timeout=2)
                except Exception:
                    try:
                        proc.kill()
                    except Exception:
                        pass
                if switch_reason != "rotate":
                    player.reset()
                    player.set_pause(False)
    finally:
        player.close()


if __name__ == "__main__":
    main()
