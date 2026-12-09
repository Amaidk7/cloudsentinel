from cloudsentinel.worker.queue import DEAD, DELAYED, PROCESSING, QUEUE, ScanQueue


class FakeRedis:
    """Just enough Redis to test queue behaviour."""

    def __init__(self):
        self.lists, self.zsets = {}, {}

    def lpush(self, key, v):
        self.lists.setdefault(key, []).insert(0, v)

    def blmove(self, first_list, second_list, timeout, src="LEFT", dest="RIGHT"):
        # same signature as redis-py; we only need src=RIGHT (oldest) -> dest=LEFT
        assert (src, dest) == ("RIGHT", "LEFT")
        source = self.lists.get(first_list, [])
        if not source:
            return None
        v = source.pop()
        self.lists.setdefault(second_list, []).insert(0, v)
        return v

    def lrem(self, key, count, v):
        if v in self.lists.get(key, []):
            self.lists[key].remove(v)

    def lrange(self, key, a, b):
        return list(self.lists.get(key, []))

    def llen(self, key):
        return len(self.lists.get(key, []))

    def zadd(self, key, mapping):
        self.zsets.setdefault(key, {}).update(mapping)

    def zrangebyscore(self, key, lo, hi):
        return [m for m, sc in self.zsets.get(key, {}).items() if sc <= hi]

    def zrem(self, key, member):
        return 1 if self.zsets.get(key, {}).pop(member, None) is not None else 0

    def zcard(self, key):
        return len(self.zsets.get(key, {}))


def test_fifo_order_and_ack():
    q = ScanQueue(FakeRedis())
    q.enqueue("a"); q.enqueue("b")
    assert q.reserve() == "a"
    assert q.r.lists[PROCESSING] == ["a"]
    q.ack("a")
    assert q.r.lists[PROCESSING] == []
    assert q.reserve() == "b"
    assert q.reserve() is None


def test_crash_recovery_requeues_parked_ids():
    q = ScanQueue(FakeRedis())
    q.enqueue("a")
    q.reserve()  # worker picked it up, then crashed before ack
    assert q.recover_processing() == 1
    assert q.reserve() == "a"


def test_delayed_retry_only_moves_when_due():
    q = ScanQueue(FakeRedis())
    q.schedule_retry("a", delay=10, now=100.0)
    assert q.promote_due(now=105.0) == 0 and q.sizes()["delayed"] == 1
    assert q.promote_due(now=111.0) == 1
    assert q.reserve() == "a" and q.sizes()["delayed"] == 0


def test_dead_letter_records_reason():
    q = ScanQueue(FakeRedis())
    q.dead_letter("a", "boom")
    assert q.sizes()["dead"] == 1 and "boom" in q.r.lists[DEAD][0]
