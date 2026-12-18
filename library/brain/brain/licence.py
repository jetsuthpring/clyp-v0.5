"""Licence classes: one value per asset that says whether it may ship in a sold or client video.

  own                       the client's own footage or pictures (only ever stored in that client's file)
  cleared                   commercial use, no credit needed (CC0, public domain, MIT / Apache code, our own kit,
                            the Unsplash / Pexels licences)
  attribution               commercial use with a credit (CC BY, CC BY-SA): allowed, the credit travels with the suggestion
  subscription:<provider>   licensed to one account (e.g. Epidemic Sound): each client needs their own subscription
  restricted:<why>          non-commercial or editorial only
  unknown:<source>          rights not recorded

Rule (the owner, 2026-11-08): when a workspace is commercial_only, only own / cleared / attribution pass. Subscription,
restricted and unknown assets are hidden unless that client's settings name the exact class in licence_grants
(e.g. ["subscription:epidemic"] for a client with their own Epidemic account). Blank or unrecognised = unknown:
it fails closed, never open.
"""
import re

COMMERCIAL_OK = frozenset({"own", "cleared", "attribution"})


def check(cls: str | None, commercial_only: bool, grants=()) -> tuple[bool, str]:
    """(allowed, why-not). `why` is written for the creator, so NO_MATCH can say it plainly."""
    cls = cls or "unknown"
    if not commercial_only or cls in COMMERCIAL_OK or cls in set(grants or ()):
        return True, ""
    kind, _, src = cls.partition(":")
    why = {"subscription": f"it is licensed through a {src or 'third-party'} subscription this workspace hasn't been granted",
           "restricted": f"it isn't cleared for commercial use ({src or 'restricted'})"}.get(
        kind, f"its licence is unknown ({src or 'rights not recorded'})")
    return False, why + "; this workspace only uses commercially cleared assets"


def classify(text: str | None, source: str = "") -> str:
    """Licence text from a library's own record -> class. Used by indexing. Order matters: NC beats BY."""
    t = (text or "").lower()
    if not t.strip():
        return f"unknown:{source}" if source else "unknown"
    if re.search(r"\b(nc|non-?commercial|editorial)\b", t):
        return "restricted:noncommercial"
    if re.search(r"epidemic", t):
        return "subscription:epidemic"
    m = re.search(r"\b(artlist|envato|storyblocks|musicbed|soundstripe|motion array)\b", t)
    if m:
        return "subscription:" + m.group(1).replace(" ", "-")
    if re.search(r"own footage|client'?s own|their own footage", t):
        return "own"
    if re.search(r"\bcc[- ]?by\b", t):
        return "attribution"
    if re.search(r"\bcc0\b|public domain|\bmit\b|apache|our own kit|aurai'?s own|owner'?s own|unsplash licen[cs]e|pexels licen[cs]e", t):
        return "cleared"
    return f"unknown:{source}" if source else "unknown"
