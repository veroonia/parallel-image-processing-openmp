"""Serve the local browser UI and run the C++ processor on uploaded images."""

import argparse
import base64
import csv
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from threading import Timer


UI = Path(__file__).resolve().parent
SAMPLE = UI.parent / "images" / "input" / "img1.png"
MAX_UPLOAD = 12 * 1024 * 1024
MAX_IMAGE_PIXELS = 32_000_000
ASSETS = {
    "/": (UI / "index.html", "text/html; charset=utf-8"),
    "/style.css": (UI / "style.css", "text/css; charset=utf-8"),
    "/app.js": (UI / "app.js", "text/javascript; charset=utf-8"),
    "/sample.png": (SAMPLE, "image/png"),
}
MILESTONES = {
    "Processing Gaussian": ("load", "gaussian"),
    "Verified Gaussian": ("gaussian", None),
    "Processing Sobel": (None, "sobel"),
    "Verified Sobel": ("sobel", "verify"),
    "Benchmark results saved to images/output/benchmark_results.csv": ("verify", "results"),
}


def processor_environment(processor):
    environment = os.environ.copy()
    environment["OPENCV_IO_MAX_IMAGE_PIXELS"] = str(MAX_IMAGE_PIXELS)
    cache = processor.parent / "CMakeCache.txt"
    if os.name == "nt" and cache.is_file():
        for line in cache.read_text(encoding="utf-8").splitlines():
            if line.startswith("CMAKE_CXX_COMPILER:"):
                compiler_bin = Path(line.partition("=")[2]).parent
                if (compiler_bin / "libgomp-1.dll").is_file():
                    environment["PATH"] = os.pathsep.join(
                        [str(compiler_bin), environment.get("PATH", "")]
                    )
                break
    return environment


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        asset = ASSETS.get(self.path)
        if asset is None:
            self.send_error(404)
            return
        path, content_type = asset
        body = path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path != "/process":
            self.send_error(404)
            return
        if self.headers.get("Content-Type") != "application/octet-stream":
            self.send_error(415)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.send_error(400)
            return
        if not 0 < length <= MAX_UPLOAD:
            self.send_error(413, "Choose an image up to 12 MB")
            return

        self.connection.settimeout(30)
        try:
            upload = self.rfile.read(length)
        except TimeoutError:
            self.send_error(408)
            return
        if len(upload) != length:
            self.send_error(400, "Incomplete image upload")
            return

        self.send_response(200)
        self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.process_image(upload)
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            return
        except (OSError, ValueError, csv.Error) as error:
            self.emit(error=f"Could not complete processing. {error}")

    def emit(self, **event):
        self.wfile.write((json.dumps(event) + "\n").encode("utf-8"))
        self.wfile.flush()

    def process_image(self, upload):
        self.emit(active="load")
        with TemporaryDirectory(prefix="image-workbench-") as directory:
            root = Path(directory)
            input_path = root / "images" / "input" / "img1.png"
            output = root / "images" / "output"
            input_path.parent.mkdir(parents=True)
            output.mkdir()
            input_path.write_bytes(upload)

            with subprocess.Popen(
                [str(self.server.processor)],
                cwd=root,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                encoding="utf-8",
                errors="replace",
                env=processor_environment(self.server.processor),
            ) as process:
                deadline = Timer(60, process.kill)
                deadline.start()
                log = []
                try:
                    for line in process.stdout:
                        line = line.strip()
                        log.append(line)
                        if line in MILESTONES:
                            done, active = MILESTONES[line]
                            self.emit(done=done, active=active)
                    status = process.wait()
                except OSError:
                    process.kill()
                    raise
                finally:
                    deadline.cancel()

            if status:
                if os.name == "nt" and status & 0xFFFFFFFF == 0xC0000135:
                    self.emit(
                        error="Windows could not find a DLL required by the processor. "
                        "Start the server from the shell used to build it, with its runtime on PATH."
                    )
                    return
                if any("CV_IO_MAX_IMAGE_PIXELS" in line for line in log):
                    self.emit(
                        error=f"This image exceeds {MAX_IMAGE_PIXELS // 1_000_000} megapixels. "
                        "Choose a smaller image or resize it before uploading."
                    )
                    return
                detail = next(
                    (line for line in reversed(log) if line.startswith(
                        ("Failed to", "Processing failed:", "Sequential and parallel")
                    )),
                    "The processor stopped before producing results.",
                )
                self.emit(error=detail)
                return

            csv_text = (output / "benchmark_results.csv").read_text(encoding="utf-8")
            images = {}
            for filter_name in ("gaussian", "sobel"):
                for mode in ("sequential", "parallel"):
                    key = f"{filter_name}_{mode}"
                    images[key] = base64.b64encode((output / f"{key}.png").read_bytes()).decode("ascii")
            self.emit(
                done="results",
                images=images,
                rows=list(csv.DictReader(csv_text.splitlines())),
                csv=csv_text,
            )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--processor", required=True, type=Path, help="Path to image_processor")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    processor = args.processor.resolve()
    if not processor.is_file():
        parser.error(f"Build image_processor first. File missing: {processor}")

    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        server.processor = processor
        print(f"Open http://127.0.0.1:{args.port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
