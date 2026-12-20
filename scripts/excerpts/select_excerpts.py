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


def round_robin(groups, quota, take):
    """Calls take(item) on items from `groups` (answer -> items, each list
    already in preference order), one answer at a time in turn, until `quota`
    items have been taken or none are left. take() returns whether it took
    the item."""
    queues = {a: list(v) for a, v in groups.items()}
    taken = 0
    while taken < quota and any(queues.values()):
        for answer in sorted(queues):
            queue = queues[answer]
            while queue:
                if take(queue.pop(0)):
                    taken += 1
                    break
            if taken >= quota:
                break
    return taken


class Selector:
    def __init__(self, quotas, test_pieces=None, rich=0):
        self.quotas = quotas
        self.test_pieces = test_pieces or {}
        self.rich = rich
        self.candidates = []

    def offer(self, ex):
        self.candidates.append(ex)

    def choose_all(self, excerpts):
        self.candidates = sorted(excerpts, key=lambda ex: ex["id"])
        return self.chosen()

    def whole_pieces(self, picked):
        """For each use in test_pieces, pieces that give both an excerpt
        answering it and a partner and a clap-back extract: the pair is
        taken, round-robin across the use's answers and then across
        composers, one use per piece."""
        by_file = defaultdict(list)
        for ex in self.candidates:
            by_file[ex["provenance"]["file"]].append(ex)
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
        used_files = set()
        per_composer = Counter()
        for use, (quota, partners) in self.test_pieces.items():
            groups = defaultdict(list)
            for f, items in sorted(by_file.items()):
                if not claps[f]:
                    continue
                for ex in items:
                    facts = ex["facts"]
                    if (
                        facts.get("metre") in rules.TEST_METRES
                        and rules.SURE[use](facts)
                        and any(rules.SURE[p](facts) for p in partners)
                    ):
                        groups[str(fact_key(ex, use))].append(ex)
            for answer in groups:
                groups[answer].sort(
                    key=lambda ex: (per_composer[ex["composer"]], ex["id"])
                )

            def take(ex):
                f = ex["provenance"]["file"]
                if f in used_files:
                    return False
                own = [c for c in claps[f] if c["id"] == ex["id"]]
                clap = own[0] if own else claps[f][0]
                used_files.add(f)
                per_composer[ex["composer"]] += 1
                picked[ex["id"]] = ex
                picked[clap["id"]] = clap
                return True

            round_robin(groups, quota, take)

    def rich_excerpts(self, picked):
        """Excerpts answering at least rules.RICH_FEATURES features surely,
        one per piece, round-robin across composers."""
        groups = defaultdict(list)
        for ex in sorted(
            self.candidates, key=lambda ex: (-len(rules.sure_features(ex)), ex["id"])
        ):
            if len(rules.sure_features(ex)) >= rules.RICH_FEATURES:
                groups[ex["composer"]].append(ex)
        files = set()

        def take(ex):
            if ex["provenance"]["file"] in files:
                return False
            files.add(ex["provenance"]["file"])
            picked[ex["id"]] = ex
            return True

        round_robin(groups, self.rich, take)

    def chosen(self):
        """Whole test pieces and rich excerpts first, then, for each use,
        excerpts round-robin across answers and then across composers, at most
        rules.PER_PIECE from one piece, until the quota is met. An excerpt
        chosen for one use keeps its other facts."""
        picked = {}
        self.whole_pieces(picked)
        self.rich_excerpts(picked)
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
