"""Run the Google verifier on this computer, for local development (the API itself can reach Google, but
this keeps the same flow as on AWS). Reads GOOGLE_CLIENT_ID, GOOGLE_ASSERTION_SECRET and CORS_ORIGINS
from backend/.env.

From the backend folder:  .venv\\Scripts\\python.exe -m google_verify.local   (http://localhost:8001)
"""
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

import os  # noqa: E402

from google_verify.verify import handler  # noqa: E402

PORT = 8001
ALLOWED = set(json.loads(os.environ.get("CORS_ORIGINS", "[]")))


class Handler(BaseHTTPRequestHandler):
    def cors(self) -> None:
        origin = self.headers.get("Origin", "")
        if origin in ALLOWED:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Methods", "POST")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def do_OPTIONS(self) -> None:  # noqa: N802 (name set by BaseHTTPRequestHandler)
        self.send_response(204)
        self.cors()
        self.end_headers()

    def do_POST(self) -> None:  # noqa: N802
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode("utf-8", "replace")
        result = handler({"requestContext": {"http": {"method": "POST"}}, "body": body})
        self.send_response(result["statusCode"])
        self.cors()
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(result["body"].encode())


if __name__ == "__main__":
    print(f"Google verifier on http://localhost:{PORT}")
    ThreadingHTTPServer(("localhost", PORT), Handler).serve_forever()
