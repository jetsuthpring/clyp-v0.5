# Clyp: one machine-wide brake for the heavy measuring scripts (2026-11-22: a template builder started 6 checks at once from one
# shell, each running numpy/torch on every core, and the load went to 117). Imported first by every script here, so it holds
# for run.sh AND for any runner someone writes by hand:
#   - math libraries get a few threads each (OMP/MKL/OpenBLAS/Accelerate/numexpr, torch reads OMP_NUM_THREADS), unless set
#   - nice 10, so the app servers stay responsive
#   - one of CLYP_HEAVY_SLOTS (default 2) machine-wide slots, a lock on /tmp/clyp-heavy-slots/slot<i> held until the script
#     exits; a third check waits its turn. A stopped holder (SIGSTOP) is skipped, and after 30 min it runs anyway.
# Inside run.sh (or anything started under bin/throttle/heavy) CLYP_HEAVY_HELD=1 is set, so nothing waits twice.
import os, re, time, subprocess
_fd = None
def _take():
    global _fd
    n = str(max(2, (os.cpu_count() or 4) // 3))
    for k in ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS", "VECLIB_MAXIMUM_THREADS", "NUMEXPR_NUM_THREADS"):
        os.environ.setdefault(k, n)
    try:
        if os.getpriority(os.PRIO_PROCESS, 0) < 10: os.setpriority(os.PRIO_PROCESS, 0, 10)
    except Exception: pass
    if os.environ.get("CLYP_HEAVY_HELD"): return
    try: slots = int(os.environ.get("CLYP_HEAVY_SLOTS", "2"))
    except ValueError: slots = 2
    if slots <= 0: return
    import fcntl
    d = os.environ.get("CLYP_HEAVY_SLOTS_DIR", "/tmp/clyp-heavy-slots")
    try:
        os.makedirs(d, exist_ok=True)
        start, checked = time.time(), 0.0
        while _fd is None:
            busy = []
            for i in range(slots):
                p = os.path.join(d, f"slot{i}"); f = os.open(p, os.O_RDWR | os.O_CREAT, 0o666)
                try: fcntl.lockf(f, fcntl.LOCK_EX | fcntl.LOCK_NB); _fd = f; break
                except OSError: os.close(f); busy.append(p)
            if _fd is not None: break
            if time.time() - checked > 5:
                checked = time.time(); pids = []
                for p in busy:
                    try:
                        m = re.match(r"(\d+)", open(p).readline())
                        if m: pids.append(m.group(1))
                    except OSError: pass
                if pids:
                    try:
                        r = subprocess.run(["/bin/ps", "-o", "stat=", "-p", ",".join(pids)], capture_output=True, text=True, timeout=5)
                        if any(l.strip().startswith("T") for l in r.stdout.splitlines()): break
                    except Exception: pass
            if time.time() - start > 1800: break
            time.sleep(1)
        if _fd is not None:
            import sys
            os.ftruncate(_fd, 0); os.write(_fd, f"{os.getpid()} {' '.join(sys.argv)[:300]}\n".encode())
    except OSError: pass
    os.environ["CLYP_HEAVY_HELD"] = "1"          # what this script starts (ffmpeg, a helper) never waits for a second slot
_take()
