# /// script
# requires-python = ">=3.10"
# dependencies = ["openpyxl==3.1.5"]
# ///
"""Run 'uv run scripts/build_names.py' to regenerate static/names.json.

Finnish first names, DVV 2026-08-04 (CC BY 4.0, https://creativecommons.org/licenses/by/4.0/).
US national SSA baby names, 1880–2025 (https://www.ssa.gov/oact/babynames/limits.html),
from the Meplar CSV mirror. Aggregate published counts by spelling, then filter and group.
"""

import csv
import gzip
import hashlib
import io
import json
import subprocess
from collections import Counter, defaultdict
from pathlib import Path

import openpyxl


def download(url, digest):
    data = subprocess.check_output(["curl", "-fsSL", "--max-time", "60", url])
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Source changed. Verify the edition and attribution for {url}")
    return io.BytesIO(data)


def finnish():
    book = openpyxl.load_workbook(download(
        "https://avoindata.suomi.fi/data/fi/dataset/none/resource/08c89936-a230-42e9-a9fc-288632e234f5/"
        "download/etunimitilasto-2026-08-04-dvv.xlsx",
        "52f2ae71ca63592e0df0a0a5831c1cb69af7eb85a5e32545d673894490ee2e84",
    ), read_only=True, data_only=True)
    # 'ens' contains first names only, excluding additional given names.
    return {sex: Counter(dict(book[sheet].iter_rows(min_row=2, values_only=True)))
            for sex, sheet in (("F", "Naiset ens"), ("M", "Miehet ens"))}


def american():
    source = download(
        "https://meplar.com/downloads/us-baby-names/v1/ssa_baby_names_1880_2025.csv.gz",
        "c2c593a9b83752eb762938247f3ef204ed8009972e44e487cff6bb21607a7409",
    )
    counts = {"F": Counter(), "M": Counter()}
    with gzip.open(source, "rt", encoding="utf-8") as stream:
        rows = csv.reader(stream)
        next(rows)
        for year, sex, name, count, *_ in rows:
            counts[sex][name] += int(count)
    return counts


def rare_names(counts):
    groups = {key: defaultdict(list) for key in ("girl", "boy", "neutral")}
    placeholders = {"etunimetön", "noname", "nonamegiven", "infantmale", "infantfemale",
                    "childnotnamed", "unknown", "unnamed", "baby", "babygirl", "babyboy"}
    for name, total in sorted((counts["F"] + counts["M"]).items()):
        if len(name) < 2 or "." in name or name.casefold() in placeholders:
            continue
        # Count across both lists to exclude names common in the other group.
        if name in counts["F"] and name in counts["M"]:
            group = "neutral"
        else:
            group = "girl" if name in counts["F"] else "boy"
        if total <= (40 if group == "neutral" else 20):
            groups[group][total].append(name)
    for group, buckets in groups.items():
        if min(buckets) != (10 if group == "neutral" else 5):
            raise ValueError(f"Unexpected publication threshold in {group}")
    return groups


if __name__ == "__main__":
    data = {"fi": rare_names(finnish()), "us": rare_names(american())}
    path = Path(__file__).resolve().parents[1] / "static" / "names.json"
    path.write_text(json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n",
                    encoding="utf-8")
