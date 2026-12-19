"""Scan jobs for the Mutopia Project MIDI files listed in mutopia.json.

Each entry names the LilyPond source it was generated from, its licence as
that source's header states it (only CC0-1.0 pieces are listed, so they can
share the CC0 data file), and the composer's dates.
"""

import json
import os

import rules


def jobs(folder, listing):
    if not os.path.isdir(folder) or not os.path.exists(listing):
        return []
    out = []
    with open(listing, encoding="utf-8") as f:
        items = json.load(f)
    for item in items:
        path = os.path.join(folder, item["midi"])
        if not os.path.exists(path) or item["licence"] != "CC0-1.0":
            continue
        out.append(
            (
                path,
                {
                    "corpus": "mutopia",
                    "corpusName": "Mutopia Project",
                    "file": item["source"],
                    "composer": item["composer"],
                    "born": item["born"],
                    "died": item["died"],
                    "work": item["work"],
                    "publicDomain": f"composer died {item['died']}",
                    "licence": item["licence"],
                    "period": {
                        "name": "Baroque",
                        "evidence": rules.PERIOD_EVIDENCE["Baroque"],
                    },
                },
            )
        )
    return out
