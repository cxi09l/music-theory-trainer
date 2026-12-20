"""Choose a varied set of excerpts from the candidates the builder offers."""

from collections import Counter, defaultdict
from itertools import combinations

import rules


def fact_key(ex, use):
    """The answer an excerpt gives for a use, so the pool can be balanced
    across answers (as many 3/4 as 2/4 excerpts, and so on)."""
    v = ex["facts"][use]
    if isinstance(v, dict) and v.get("change") == "sudden":
        return "sudden " + v["to"]
    if isinstance(v, dict):
        return (
            v.get("type")
            or v.get("word")
            or v.get("name")
            or v.get("relation")
            or v.get("form")
            or v.get("change")
            or v.get("level")
            or v.get("metre")
        )
    return v


def file_of(ex):
    return ex["provenance"]["file"]


def round_robin(groups, quota, take, key):
    """Offers items from `groups` (answer -> items) to take(), one answer at a
    time in turn, until `quota` have been taken or none are left. Each queue
    is re-sorted by `key` before it is drawn from, since take() changes the
    counts the key reads. take() returns whether it took the item."""
    queues = {a: list(v) for a, v in groups.items()}
    taken = 0
    while taken < quota and any(queues.values()):
        for answer in sorted(queues):
            queue = queues[answer]
            queue.sort(key=key)
            while queue:
                if take(queue.pop(0)):
                    taken += 1
                    break
            if taken >= quota:
                break


class Selector:
    def __init__(self, quotas, pair_pieces=0, rich=0):
        self.quotas = quotas
        self.pair_pieces = pair_pieces
        self.rich = rich
        self.candidates = []

    def choose_all(self, excerpts):
        self.candidates = sorted(excerpts, key=lambda ex: ex["id"])
        return self.chosen()

    def whole_pieces(self, picked):
        """For each pair of rules.PAIR_FEATURES, up to `pair_pieces` scores,
        each giving an excerpt that answers both features and a clap-back
        extract. Balanced across the pair's answers and then across
        composers; a score serves a pair once."""
        by_file = defaultdict(list)
        for ex in self.candidates:
            by_file[file_of(ex)].append(ex)
        claps = {
            f: [
                ex
                for ex in items
                if "clap" in ex["facts"]
                and ex["facts"]["clap"]["metre"] in rules.TEST_METRES
                and rules.clappable(ex["facts"]["clap"])
            ]
            for f, items in by_file.items()
        }
        per_composer = Counter()
        for pair in combinations(rules.PAIR_FEATURES, 2):
            self.pair_of(pair, by_file, claps, per_composer, picked)

    def pair_of(self, pair, by_file, claps, per_composer, picked):
        a, b = pair
        used_files = set()

        def take(ex):
            f = file_of(ex)
            if f in used_files:
                return False
            clap = next((c for c in claps[f] if c is ex), claps[f][0])
            used_files.add(f)
            per_composer[ex["composer"]] += 1
            picked[ex["id"]] = ex
            picked[clap["id"]] = clap
            return True

        groups = defaultdict(list)
        for f, items in by_file.items():
            if not claps[f]:
                continue
            for ex in items:
                facts = ex["facts"]
                if (
                    facts.get("metre") in rules.TEST_METRES
                    and rules.SURE[a](facts)
                    and rules.SURE[b](facts)
                ):
                    groups[f"{fact_key(ex, a)} {fact_key(ex, b)}"].append(ex)
        round_robin(
            groups,
            self.pair_pieces,
            take,
            key=lambda ex: (per_composer[ex["composer"]], ex["id"]),
        )

    def rich_excerpts(self, picked):
        """Up to `rich` excerpts answering at least rules.RICH_FEATURES
        features surely, one per score, round-robin across composers and the
        richest first."""
        width = {}
        groups = defaultdict(list)
        for ex in self.candidates:
            n = len(rules.sure_features(ex))
            if n >= rules.RICH_FEATURES:
                width[ex["id"]] = n
                groups[ex["composer"]].append(ex)
        files = set()

        def take(ex):
            if file_of(ex) in files:
                return False
            files.add(file_of(ex))
            picked[ex["id"]] = ex
            return True

        round_robin(
            groups, self.rich, take, key=lambda ex: (-width[ex["id"]], ex["id"])
        )

    def fill(self, use, quota, picked):
        """Up to `quota` excerpts for `use`, round-robin across answers and
        then across composers, at most rules.PER_PIECE from one piece."""
        by_answer = defaultdict(list)
        for ex in self.candidates:
            if use in ex["facts"]:
                by_answer[str(fact_key(ex, use))].append(ex)
        per_piece = Counter()
        per_composer = Counter()
        seen_ids = set()

        def take(ex):
            if per_piece[file_of(ex)] >= rules.PER_PIECE or ex["id"] in seen_ids:
                return False
            seen_ids.add(ex["id"])
            picked[ex["id"]] = ex
            per_piece[file_of(ex)] += 1
            per_composer[ex["composer"]] += 1
            return True

        round_robin(
            by_answer,
            quota,
            take,
            key=lambda ex: (per_composer[ex["composer"]], per_piece[file_of(ex)]),
        )

    def chosen(self):
        """Whole test pieces and rich excerpts first, then each use's quota.
        An excerpt chosen for one use keeps its other facts."""
        picked = {}
        self.whole_pieces(picked)
        self.rich_excerpts(picked)
        for use, quota in self.quotas.items():
            self.fill(use, quota, picked)
        return sorted(picked.values(), key=lambda ex: ex["id"])
