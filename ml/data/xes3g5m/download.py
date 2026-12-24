"""Downloads the XES3G5M dataset from its authors' link and keeps the three files we need.

    uv run python data/xes3g5m/download.py

The archive has 373 MB; the files kept have 181 MB. Git ignores them.
"""

import hashlib
import tarfile
import urllib.request
from pathlib import Path

# The Google Drive link in https://github.com/ai4ed/XES3G5M. `confirm` skips the page that says
# the file is too large for a virus scan.
URL = (
    "https://drive.usercontent.google.com/download"
    "?id=1eFiIYyh5O2V90RA0brammGH6EpHvPDQe&export=download&confirm=t"
)
SHA256 = "62d145bd995248f78726a0b6ab69612cf418e3118d0fe01bfe6f4c61b5072f73"
FILES = (
    "question_level/train_valid_sequences_quelevel.csv",
    "question_level/test_quelevel.csv",
    "metadata/questions.json",
)
HERE = Path(__file__).parent


def main() -> None:
    archive = HERE / "XES3G5M.tar.gz"
    urllib.request.urlretrieve(URL, archive)
    with archive.open("rb") as file:
        found = hashlib.file_digest(file, "sha256").hexdigest()
    if found != SHA256:
        raise SystemExit(f"{archive} has SHA-256 {found}, expected {SHA256}.")
    with tarfile.open(archive) as tar:
        for name in FILES:
            member = tar.getmember(f"XES3G5M/{name}")
            member.name = Path(name).name
            tar.extract(member, HERE, filter="data")
    archive.unlink()
    print(f"{len(FILES)} files in {HERE}")


if __name__ == "__main__":
    main()
