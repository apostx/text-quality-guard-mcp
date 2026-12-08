#!/usr/bin/env python3
"""Builds data/en-word-frequency.tsv from the wordfreq package.

The output is a plain-text list of English word forms with their Zipf
frequency (log10 of occurrences per billion words), most frequent first.

Usage (in an isolated virtual environment):
    pip install wordfreq==3.1.1
    python scripts/build-wordlist.py data/en-word-frequency.tsv

The data produced is derived from wordfreq (https://github.com/rspeer/wordfreq)
and is licensed under CC BY-SA 4.0; see data/README.md.
"""
import re
import sys

from wordfreq import top_n_list, zipf_frequency

MIN_ZIPF = 2.0
WORD_RE = re.compile(r"^[a-z]+(?:'(?!s$)[a-z]+)?$")


def main(out_path: str) -> None:
    words = top_n_list("en", 200000, wordlist="large")
    rows = []
    for word in words:
        if not WORD_RE.match(word):
            continue
        zipf = zipf_frequency(word, "en", wordlist="large")
        if zipf < MIN_ZIPF:
            break
        rows.append((word, zipf))
    with open(out_path, "w", encoding="utf-8", newline="\n") as handle:
        handle.write("# word\tzipf (derived from wordfreq 3.1.1, CC BY-SA 4.0, see data/README.md)\n")
        for word, zipf in rows:
            handle.write(f"{word}\t{zipf:.2f}\n")
    print(f"wrote {len(rows)} words to {out_path}")


if __name__ == "__main__":
    main(sys.argv[1])
