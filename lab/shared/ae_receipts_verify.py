#!/usr/bin/env python3
"""ae_receipts_verify.py · verify an ae.receipts/0.1 export (llm.store, L://ASIMOV hub, any æ LAB page).

    python3 ae_receipts_verify.py ae-receipts-llm-store.json

sha256 = SHA-256(canon(every field except sha256)); canon = json.dumps(sort_keys=True, ensure_ascii=False,
separators=(",", ":")). prev chains to the previous sha256, genesis "GENESIS". Standard library only.
Tamper evidence, not a digital signature.
"""
import hashlib, json, sys

SCHEMA, EXPORT, GENESIS, AUTH = "ae.receipt/0.1", "ae.receipts/0.1", "GENESIS", "HUMAN://ROOT"
KEYS = {"schema", "chain", "i", "kind", "time", "origin", "authority", "prev", "data", "sha256"}


def canon(o):
    return json.dumps(o, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def sha(r):
    return hashlib.sha256(canon({k: v for k, v in r.items() if k != "sha256"}).encode("utf-8")).hexdigest()


def verify(x):
    lst = x if isinstance(x, list) else (x or {}).get("receipts")
    if not isinstance(lst, list):
        return {"ok": False, "at": -1, "reason": "expected a list or {schema: %s, receipts}" % EXPORT}
    if isinstance(x, dict) and x.get("schema") not in (None, EXPORT):
        return {"ok": False, "at": -1, "reason": "export schema must be " + EXPORT}
    prev, chain = GENESIS, (lst[0].get("chain") if lst else None)
    for k, r in enumerate(lst):
        if not isinstance(r, dict) or r.get("schema") != SCHEMA:
            return {"ok": False, "at": k, "reason": "schema must be " + SCHEMA}
        if set(r) - KEYS:
            return {"ok": False, "at": k, "reason": "unknown keys %s" % sorted(set(r) - KEYS)}
        if r.get("i") != k or r.get("chain") != chain or r.get("authority") != AUTH:
            return {"ok": False, "at": k, "reason": "bad i / chain / authority"}
        if r.get("prev") != prev:
            return {"ok": False, "at": k, "reason": "prev does not match the previous sha256"}
        if sha(r) != r.get("sha256"):
            return {"ok": False, "at": k, "reason": "sha256 != canonical body (edited?)"}
        prev = r["sha256"]
    if isinstance(x, dict) and x.get("head") and lst and x["head"] != prev:
        return {"ok": False, "at": len(lst) - 1, "reason": "export head != last sha256"}
    return {"ok": True, "n": len(lst), "head": prev, "chain": chain}


if __name__ == "__main__":
    data = json.load(open(sys.argv[1], encoding="utf-8")) if len(sys.argv) > 1 else json.load(sys.stdin)
    res = verify(data)
    print(json.dumps(res, ensure_ascii=False))
    sys.exit(0 if res["ok"] else 1)
