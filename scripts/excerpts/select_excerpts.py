"""Choose a varied set of excerpts from the candidates the builder offers."""

from collections import Counter, defaultdict

import rules


def fact_key(ex, use):
    """The answer an excerpt gives for a use, so the pool can be balanced
    across answers (as many 3/4 as 2/4 excerpts, and so on)."""
    v = ex["facts"][use]
    if isinstance(v, dict):
        return (
            v.get("type")
            or v.get("word")
            or v.get("name")
            or v.get("relation")
            or v.get("change")
            or v.get("level")
            or v.get("metre")
        )
    return v


class Selector:
    def __init__(self, quotas):
        self.quotas = quotas
        self.candidates = []

    def offer(self, ex):
        self.candidates.append(ex)

    def choose_all(self, excerpts):
        self.candidates = list(excerpts)
        return self.chosen()

    def chosen(self):
        """For each use, take excerpts round-robin across answers and then
        across composers, at most rules.PER_PIECE from one piece, until the
        quota is met. An excerpt chosen for one use keeps its other facts."""
        picked = {}
        for use, quota in self.quotas.items():
            pool = [ex for ex in self.candidates if use in ex["facts"]]
            by_answer = defaultdict(list)
            for ex in pool:
                by_answer[str(fact_key(ex, use))].append(ex)
            per_piece = Counter()
            per_composer = Counter()
            taken = 0
            queues = {a: list(v) for a, v in by_answer.items()}
            seen_ids = set()
            while taken < quota and any(queues.values()):
                for answer in sorted(queues):
                    queue = queues[answer]
                    queue.sort(
                        key=lambda ex: (
                            per_composer[ex["composer"]],
                            per_piece[ex["provenance"]["file"]],
                        )
                    )
                    while queue:
                        ex = queue.pop(0)
                        if (
                            per_piece[ex["provenance"]["file"]] >= rules.PER_PIECE
                            or ex["id"] in seen_ids
                        ):
                            continue
                        seen_ids.add(ex["id"])
                        picked[ex["id"]] = ex
                        per_piece[ex["provenance"]["file"]] += 1
                        per_composer[ex["composer"]] += 1
                        taken += 1
                        break
                    if taken >= quota:
                        break
        return sorted(picked.values(), key=lambda ex: ex["id"])
