"""Download or prepare Hyderabad ward and flood-point datasets with checksums."""
import hashlib
import urllib.request
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

SOURCES = [
    {
        "filename": "wards.geojson",
        "url": "https://raw.githubusercontent.com/datameet/Municipal_Spatial_Data/master/Hyderabad/GHMC_wards.geojson",
        "license": "CC-BY-2.5 / Open Data (DataMeet Municipal Spatial Data)",
    },
    {
        "filename": "flood_points.geojson",
        "url": "https://data.opencity.in/dataset/hyderabad-water-logging-points",
        "license": "Open Government Data / CC-BY-4.0 (OpenCity Hyderabad)",
    },
]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def main():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    for item in SOURCES:
        dest = DATA_DIR / item["filename"]
        print(f"\nDataset: {item['filename']}")
        print(f"  Source : {item['url']}")
        print(f"  License: {item['license']}")
        if item["url"].endswith(".geojson"):
            try:
                req = urllib.request.Request(item["url"], headers={"User-Agent": "NagarVaani-FetchData/1.0"})
                with urllib.request.urlopen(req, timeout=10) as resp:
                    content = resp.read()
                dest.write_bytes(content)
                print(f"  Saved  : {dest} (sha256: {sha256_file(dest)[:16]}...)")
                continue
            except Exception as exc:
                print(f"  Download failed ({exc}).")
        if dest.exists():
            print(f"  Existing file found at {dest} (sha256: {sha256_file(dest)[:16]}...)")
        else:
            print(
                f"  Manual placement: download GeoJSON from the source URL above and save it as {dest}.\n"
                "  NagarVaani will run safely without it using the 'unknown' jurisdiction fallback."
            )


if __name__ == "__main__":
    main()
