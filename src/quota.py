"""One SQLite ledger per installation. Contains only times and token counts."""

import math
import os
import re
import sqlite3
import time
from email.utils import parsedate_to_datetime


def setting(key, default):
    try:
        n = int(os.getenv(key, default))
        return n if n > 0 else default
    except ValueError:
        return default


def seconds(value, now=None):
    if not value:
        return 0
    try:
        return max(0, float(value))
    except ValueError:
        pass
    if re.fullmatch(r"(?:\d+(?:\.\d+)?(?:ms|s|m|h|d))+", value):
        return sum(
            float(n) * {"d": 86400, "h": 3600, "m": 60, "s": 1, "ms": 0.001}[u]
            for n, u in re.findall(r"(\d+(?:\.\d+)?)(ms|s|m|h|d)", value)
        )
    try:
        return max(
            0,
            parsedate_to_datetime(value).timestamp()
            - (time.time() if now is None else now),
        )
    except (ValueError, TypeError, OverflowError):
        return 0


def retry_delay(headers, needed=1):
    waits = [seconds(headers.get("retry-after"))]
    for kind, minimum in (("tokens", needed), ("requests", 1)):
        remaining = headers.get("x-ratelimit-remaining-" + kind)
        if remaining is None or (remaining.isdigit() and int(remaining) < minimum):
            waits.append(seconds(headers.get("x-ratelimit-reset-" + kind)))
    return math.ceil(max(waits))


class Budget:
    def __init__(self, path=":memory:", clock=time.time):
        self.clock = clock
        self.tpm = setting("GROQ_SAFE_TPM_BUDGET", 5500)
        self.rpm = setting("GROQ_SAFE_RPM_BUDGET", 7)
        self.limit = min(self.tpm, setting("GROQ_MAX_REQUEST_TOKENS", 3000))
        self.db = sqlite3.connect(path, isolation_level=None)
        self.db.execute(
            "CREATE TABLE IF NOT EXISTS usage(id INTEGER PRIMARY KEY, stamp REAL, tokens INTEGER, estimate INTEGER, prompt INTEGER)"
        )
        self.db.execute("CREATE TABLE IF NOT EXISTS cooldown(until REAL)")

    def reserve(self, n):
        if n > self.limit:
            raise ValueError("oversize")
        now = self.clock()
        self.db.execute("BEGIN IMMEDIATE")
        try:
            self.db.execute("DELETE FROM usage WHERE stamp<=?", (now - 60,))
            self.db.execute("DELETE FROM cooldown WHERE until<=?", (now,))
            cooldown = self.db.execute("SELECT max(until) FROM cooldown").fetchone()[0]
            if cooldown:
                return None, math.ceil(cooldown - now)
            rows = self.db.execute(
                "SELECT stamp,tokens FROM usage ORDER BY stamp"
            ).fetchall()
            total = sum(v for _, v in rows)
            if total + n > self.tpm or len(rows) >= self.rpm:
                for i, (stamp, v) in enumerate(rows):
                    total -= v
                    if total + n <= self.tpm and len(rows) - i - 1 < self.rpm:
                        return None, math.ceil(stamp + 60 - now)
            return self.db.execute(
                "INSERT INTO usage(stamp,tokens) VALUES(?,?)", (now, n)
            ).lastrowid, 0
        finally:
            self.db.commit()

    def reconcile(self, key, actual, estimate, prompt):
        self.db.execute(
            "UPDATE usage SET tokens=coalesce(?,tokens), estimate=?,prompt=?, stamp=? WHERE id=?",
            (actual, estimate, prompt, self.clock(), key),
        )

    def factor(self):
        # Increase estimates after measured undercounts. No token contents retained.
        ratio = self.db.execute(
            "SELECT max(prompt*1.0/estimate) FROM usage WHERE stamp>?",
            (self.clock() - 60,),
        ).fetchone()[0]
        return max(1, ratio or 1)

    def pause(self, delay):
        self.db.execute("INSERT INTO cooldown VALUES(?)", (self.clock() + delay,))
