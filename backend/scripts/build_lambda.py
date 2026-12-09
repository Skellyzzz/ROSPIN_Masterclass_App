"""Build a Lambda zip: the code plus its packages, ready to upload to AWS Lambda.

Run from the backend folder:
    .venv/Scripts/python scripts/build_lambda.py                            # the API: build/lambda.zip, arm64
    .venv/Scripts/python scripts/build_lambda.py --function google-verify   # build/google-verify.zip
    .venv/Scripts/python scripts/build_lambda.py --arch x86_64

Lambda runs Linux, so the packages are downloaded as Linux builds for Python 3.13 (the Lambda runtime), not
taken from the local .venv. Only each function's runtime packages are included (requirements-lambda.txt,
requirements-google-verify.txt), pinned to the versions in requirements.txt. Settings are not packaged: they are set as the function's environment variables.
"""
import argparse
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
BUILD = BACKEND / "build"
# Each function: (requirements file, code folder, zip name, handler).
FUNCTIONS = {
    "api": ("requirements-lambda.txt", "app", "lambda", "app.lambda_handler.handler"),
    "google-verify": ("requirements-google-verify.txt", "google_verify", "google-verify", "google_verify.verify.handler"),
}
PYTHON_VERSION = "3.13"
# Lambda's Python 3.13 runtime runs on Amazon Linux 2023 (glibc 2.34), so builds for that glibc or older work.
# pip does not infer the older ones from a newer tag: list each (packages publish different ones).
GLIBC = ["2_34", "2_28", "2_17"]
PLATFORMS = {arch: [f"manylinux_{v}_{cpu}" for v in GLIBC] + [f"manylinux2014_{cpu}"]
             for arch, cpu in {"arm64": "aarch64", "x86_64": "x86_64"}.items()}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--arch", choices=PLATFORMS, default="arm64",
                        help="must match the Lambda function's architecture (default: arm64)")
    parser.add_argument("--function", choices=FUNCTIONS, default="api", help="which function to build (default: api)")
    args = parser.parse_args()
    requirements, code, name, handler = FUNCTIONS[args.function]
    package, zip_path = BUILD / name, BUILD / f"{name}.zip"

    shutil.rmtree(package, ignore_errors=True)
    zip_path.unlink(missing_ok=True)
    package.mkdir(parents=True)

    subprocess.run(
        [sys.executable, "-m", "pip", "install", "--quiet", "--disable-pip-version-check",
         "--target", str(package),
         *[arg for tag in PLATFORMS[args.arch] for arg in ("--platform", tag)],
         "--implementation", "cp", "--python-version", PYTHON_VERSION, "--only-binary=:all:",
         "-r", str(BACKEND / requirements), "-c", str(BACKEND / "requirements.txt")],
        check=True,
    )
    shutil.copytree(BACKEND / code, package / code, ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "local.py"))

    # Forward slashes in the zip (Lambda is Linux); skip pip's caches.
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
        for path in sorted(package.rglob("*")):
            if path.is_file() and "__pycache__" not in path.parts:
                z.write(path, path.relative_to(package).as_posix())

    print(f"{zip_path} ({zip_path.stat().st_size / 1e6:.1f} MB, {args.arch}); handler: {handler}")


if __name__ == "__main__":
    main()
