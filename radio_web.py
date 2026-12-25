"""Optional loopback player for stations whose streams or titles fail in a browser."""
import json
import mimetypes
import re
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import ProxyHandler, Request, build_opener

ROOT = Path(__file__).resolve().parent
ADDRESS = ("127.0.0.1", 18724)
HOST = "%s:%d" % ADDRESS
HOME = "http://" + HOST
FILES = {
    "index.html", "radio.css", "radio.js", "metadata.js", "stations.js",
    "assets/icons.js", "assets/flower.svg", "assets/stations.png", "assets/sunset.png",
    "assets/hls.light.min.js", "assets/tianlai.svg", "assets/missioncontrol.svg",
    "assets/illstreet.svg", "assets/citypoppers.svg", "scene.css", "scene.js",
    "assets/long-hair.png", "assets/coast.png", "assets/study.png"
}
stations = json.loads((ROOT / "stations.js").read_text("utf-8").split("=", 1)[1].strip().rstrip(";"))
STREAMS = {s["id"]: s for s in stations if s.get("interval")}
for station in stations:
    if station["id"] == "jpop":
        STREAMS["jpop"] = dict(station, url=station["backup"])
titles = {}
last_access = time.monotonic()


def connect(station):
    req = Request(station["url"], headers={
        "Icy-MetaData": "1", "User-Agent": "StudyDJ/1.0 (Windows; Internet Radio Player)"
    })
    for direct in [station.get("direct", False), not station.get("direct", False)]:
        opener = build_opener(ProxyHandler({})) if direct else build_opener()
        try:
            return opener.open(req, timeout=8)
        except OSError:
            continue
    raise OSError("No available route")


def read_exact(source, count):
    data = source.read(count)
    if len(data) != count:
        raise EOFError
    return data


def relay(source, target, info):
    """Strip ICY tags before forwarding compressed audio. Keep the original encoding."""
    interval = int(source.headers.get("icy-metaint", 0))
    if interval < 0 or interval > 1024 * 1024:
        raise ValueError
    while True:
        target.write(read_exact(source, interval or 8192))
        if interval:
            length = read_exact(source, 1)[0] * 16
            if length:
                tag = read_exact(source, length)
                match = re.search(rb"StreamTitle='(.*?)';", tag)
                if match and match[1].strip():
                    try:
                        info["title"] = match[1].decode("utf-8")
                    except UnicodeDecodeError:
                        info["title"] = match[1].decode("latin1")


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, content, mime):
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Frame-Options", "DENY")
        if content is not None:
            self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        if content is not None:
            self.wfile.write(content)

    def do_GET(self):
        global last_access
        if (self.headers.get("Host") != HOST or self.headers.get("Origin", HOME) != HOME
                or self.headers.get("Sec-Fetch-Site", "none") not in ("same-origin", "none")):
            return self.send_error(403)
        path = self.path.split("?", 1)[0].removeprefix("/") or "index.html"
        last_access = time.monotonic()
        if path in FILES:
            mime = "text/javascript" if path.endswith(".js") else mimetypes.guess_type(path)[0]
            return self.reply((ROOT / path).read_bytes(), mime or "application/octet-stream")
        if path == "ping":
            return self.reply(b"StudyDJ/1", "text/plain")
        action, _, sid = path.partition("/")
        if sid not in STREAMS or action not in ("stream", "title"):
            return self.send_error(404)
        if action == "title":
            return self.reply(json.dumps(titles.get(sid, {})).encode(), "application/json")
        try:
            source = connect(STREAMS[sid])
        except OSError:
            return self.send_error(502)
        with source:
            info = titles[sid] = {"title": ""}
            try:
                self.reply(None, source.headers.get("Content-Type", "audio/mpeg"))
                relay(source, self.wfile, info)
            except (OSError, ValueError, EOFError):
                pass
            finally:
                if titles.get(sid) is info:
                    titles.pop(sid, None)


def main():
    try:
        server = ThreadingHTTPServer(ADDRESS, Handler)
    except OSError:
        with build_opener(ProxyHandler({})).open(HOME + "/ping", timeout=2) as check:
            if check.read(16) != b"StudyDJ/1":
                raise OSError("Port 18724 is in use")
        webbrowser.open(HOME)
        return
    with server:
        server.timeout = 3
        webbrowser.open(HOME)
        while time.monotonic() - last_access < 150:
            server.handle_request()


if __name__ == "__main__":
    main()
