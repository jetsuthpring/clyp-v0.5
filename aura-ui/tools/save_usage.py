#!/usr/bin/env python3
"""Save the creator's Claude plan usage for AURAi's Settings and sidebar meter (aura-ui/.data/claude-usage.json).

Nothing can read the plan's limits without spending the plan, so Claude saves a snapshot each time it handles a Studio
press, and the app shows it "as of" then (AURAi's own rule: never send a request just to read usage).

  save_usage.py < usage.json        the JSON on stdin, in either shape:
    1. Claude Code's usage (the desktop app's get_usage):
       {"plan": {"status": "ok", "plan": "Ultra", "windows": [{"label": "Weekly · all models", "percentUsed": 77,
        "resetsAt": "2026-11-11T13:59:59Z"}, ...], "extraUsage": {...}}}
       status "not_applicable" (an API key) is saved as an API-key login: no plan windows to show.
    2. A Claude Code status line's input ({"rate_limits": {"five_hour": {"used_percentage": 12, "resets_at": 1794...},
       "seven_day": {...}}}): rate_limits null = an API key.
Prints one line: what was saved.
"""
import json, os, re, sys, time
from datetime import datetime

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".data", "claude-usage.json")


def ms(v):
    if v is None or v == "":
        return None
    if isinstance(v, (int, float)):
        return int(v * 1000 if v < 1e12 else v)
    try:
        return int(datetime.fromisoformat(str(v).replace("Z", "+00:00")).timestamp() * 1000)
    except ValueError:
        return None


def kind_of(label):
    l = label.lower()
    if re.search(r"session|5.?hour|five", l):
        return "session", "session", None
    if "week" in l:
        m = re.search(r"·\s*(.+)$", label)
        model = m.group(1).strip() if m else ""
        if not model or re.search(r"all models", model, re.I):
            return "week", "week", None
        return "week_model", "week_" + re.sub(r"\W+", "_", model.lower()).strip("_"), model
    return "other", re.sub(r"\W+", "_", l).strip("_") or "other", None


def main():
    d = json.load(sys.stdin)
    now = int(time.time() * 1000)
    snap = {"seenAt": now}
    if "rate_limits" in d:                                   # a status line's input
        rl = d.get("rate_limits")
        if not rl:
            snap["source"] = "api"
        else:
            wins = []
            for k, kind, label in (("five_hour", "session", "Session"), ("seven_day", "week", "Weekly · all models")):
                w = rl.get(k) or {}
                if isinstance(w.get("used_percentage"), (int, float)):
                    wins.append({"key": kind, "kind": kind, "label": label, "model": None, "used": w["used_percentage"], "resetsAt": ms(w.get("resets_at"))})
            snap.update(source="plan", plan=None, windows=wins)
    else:
        p = d.get("plan", d)
        st = p.get("status")
        if st == "not_applicable":
            snap["source"] = "api"
        elif st != "ok":
            print("not saved: plan status is", st); return 1
        else:
            wins = []
            for w in p.get("windows") or []:
                if not isinstance(w.get("percentUsed"), (int, float)):
                    continue
                kind, key, model = kind_of(w.get("label", ""))
                wins.append({"key": key, "kind": kind, "label": w.get("label", ""), "model": model, "used": w["percentUsed"], "resetsAt": ms(w.get("resetsAt"))})
            ex = p.get("extraUsage") or None
            snap.update(source="plan", plan=p.get("plan"), windows=wins,
                        extra={"enabled": bool(ex.get("enabled")), "used": ex.get("percentUsed"), "spent": ex.get("spent"), "limit": ex.get("monthlyLimit"), "currency": ex.get("currency")} if ex else None)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    tmp = OUT + ".tmp"
    json.dump(snap, open(tmp, "w"), indent=1)
    os.replace(tmp, OUT)
    if snap["source"] == "plan":
        print("saved:", ", ".join(f'{w["label"]} {w["used"]}% used' for w in snap["windows"]) or "no windows")
    else:
        print("saved: an API-key login (no plan windows)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
