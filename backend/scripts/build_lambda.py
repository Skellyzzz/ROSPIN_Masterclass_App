"""Build build/lambda.zip: the API code plus its packages, ready to upload to AWS Lambda.

Run from the backend folder:
    .venv/Scripts/python scripts/build_lambda.py            # arm64 (default)
    .venv/Scripts/python scripts/build_lambda.py --arch x86_64

Lambda runs Linux, so the packages are downloaded as Linux builds for Python 3.13 (the Lambda runtime), not
taken from the local .venv. Only the runtime packages in requirements-lambda.txt are included, pinned to the
versions in requirements.txt. Settings are not packaged: they are set as the function's environment variables.
"""
import argparse
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
BUILD = BACKEND / "build"
PACKAGE = BUILD / "lambda"
ZIP = BUILD / "lambda.zip"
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
    args = parser.parse_args()

    shutil.rmtree(BUILD, ignore_errors=True)
    PACKAGE.mkdir(parents=True)

    subprocess.run(
        [sys.executable, "-m", "pip", "install", "--quiet", "--disable-pip-version-check",
         "--target", str(PACKAGE),
         *[arg for tag in PLATFORMS[args.arch] for arg in ("--platform", tag)],
         "--implementation", "cp", "--python-version", PYTHON_VERSION, "--only-binary=:all:",
         "-r", str(BACKEND / "requirements-lambda.txt"), "-c", str(BACKEND / "requirements.txt")],
        check=True,
    )
    shutil.copytree(BACKEND / "app", PACKAGE / "app", ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))

    # Forward slashes in the zip (Lambda is Linux); skip pip's caches.
    with zipfile.ZipFile(ZIP, "w", zipfile.ZIP_DEFLATED) as z:
        for path in sorted(PACKAGE.rglob("*")):
            if path.is_file() and "__pycache__" not in path.parts:
                z.write(path, path.relative_to(PACKAGE).as_posix())

    print(f"{ZIP} ({ZIP.stat().st_size / 1e6:.1f} MB, {args.arch}); handler: app.lambda_handler.handler")


if __name__ == "__main__":
    main()
