#!/usr/bin/env python3
"""
Proximal - synthetic data generator.

Builds a fully fictional company ("Proximal Learning Co.", an online-learning
business) for the Proximal People Analytics showcase: org structure
(Department > Area > Team), employees, terminations, twice-yearly pulse
surveys and access personas.

Everything is invented. Nothing here comes from, or is derived from, any
real company, person or system. Names are drawn from short generic lists
and e-mails use the reserved ".example" domain.

Usage:
    python generate.py                  # seed 42, writes ../data/
    python generate.py --seed 7 --out ../data

Only the Python standard library is used. The same seed always produces
byte-identical files.
"""

import argparse
import csv
import json
import math
import os
import random
from collections import Counter, defaultdict
from datetime import date, timedelta

SNAPSHOT = date(2026, 12, 1)          # "today" inside the fictional company
HISTORY_START = date(2022, 1, 1)      # terminations are tracked from here
COMPANY_START = date(2018, 1, 1)
LAST_TERM = date(2026, 11, 30)

# --------------------------------------------------------------------------
# Org structure: Department > Area > Team
# --------------------------------------------------------------------------
# size = (min, max) individual contributors per team.
ORG = {
    "Learning Experience": {
        "size": (4, 9),
        "areas": {
            "Curriculum": ["Course Design", "Assessment Design"],
            "Learning Science": ["Learner Research", "Efficacy Studies"],
        },
    },
    "Technology": {
        "size": (6, 12),
        "areas": {
            "Platform": ["Core Platform", "Cloud Operations"],
            "Applications": ["Web App", "Mobile App", "Classroom Tools"],
            "Data": ["Data Engineering", "Learning Insights"],
        },
    },
    "Learner Success": {
        "size": (7, 14),
        "areas": {
            "Coaching": ["Onboarding Coaches", "Study Coaches"],
            "Help Desk": ["Tier A", "Tier B"],
        },
    },
    "Partnerships": {
        "size": (3, 8),
        "areas": {
            "Institutions": ["Universities", "Corporate Programs"],
            "Community": ["Alumni Network", "Ambassadors"],
        },
    },
    "Outreach": {
        "size": (3, 7),
        "areas": {
            "Brand and Content": ["Editorial", "Campaigns"],
        },
    },
    "People and Culture": {
        "size": (2, 5),
        "areas": {
            "Talent": ["Recruiting"],
            "Workplace": ["Culture and Events", "Workplace Operations"],
        },
    },
    "Finance and Legal": {
        "size": (2, 5),
        "areas": {
            "Finance": ["Accounting", "Planning"],
            "Legal": ["Contracts"],
        },
    },
}

JOB_FAMILY_DEFAULT = {
    "Learning Experience": "Learning Designer", "Technology": "Software Engineer",
    "Learner Success": "Learner Coach", "Partnerships": "Partnership Associate",
    "Outreach": "Content Specialist", "People and Culture": "People Specialist",
    "Finance and Legal": "Finance Analyst",
}
JOB_FAMILY_BY_AREA = {
    "Learning Science": "Researcher", "Data": "Data Engineer", "Help Desk": "Support Agent",
    "Legal": "Legal Counsel", "Talent": "Recruiter",
}

# Designed "stories" (hidden team effect: negative = struggling, positive = thriving).
TEAM_EFFECT_OVERRIDES = {
    ("Learner Success", "Help Desk", "Tier A"): -1.5,
    ("Partnerships", "Community", "Ambassadors"): -1.6,
    ("Technology", "Applications", "Mobile App"): -1.1,
    ("Technology", "Platform", "Cloud Operations"): 1.3,
    ("Learning Experience", "Learning Science", "Learner Research"): 1.2,
}

DEPT_BASE_ATTRITION = {       # annual rate, before team effect
    "Learning Experience": 0.11, "Technology": 0.13, "Learner Success": 0.22,
    "Partnerships": 0.15, "Outreach": 0.12, "People and Culture": 0.09,
    "Finance and Legal": 0.07,
}
DEPT_PULSE_OFFSET = {
    "Learning Experience": 0.08, "Technology": 0.00, "Learner Success": -0.14,
    "Partnerships": -0.04, "Outreach": 0.03, "People and Culture": 0.10,
    "Finance and Legal": 0.02,
}
DEPT_GENDER = {   # (P(woman), P(non-binary)); rest man
    "Learning Experience": (0.68, 0.03), "Technology": (0.27, 0.03),
    "Learner Success": (0.60, 0.03), "Partnerships": (0.50, 0.02),
    "Outreach": (0.64, 0.04), "People and Culture": (0.72, 0.02),
    "Finance and Legal": (0.50, 0.01),
}

IC_LEVELS = ["Junior", "Mid-level", "Senior", "Lead", "Expert"]
IC_WEIGHTS = [0.18, 0.32, 0.30, 0.14, 0.06]

HIRE_YEAR_WEIGHTS = {2018: 3, 2019: 5, 2020: 8, 2021: 14, 2022: 16, 2023: 12,
                     2024: 12, 2025: 14, 2026: 10}
TERM_YEAR_WEIGHTS = {2022: 1.10, 2023: 1.00, 2024: 0.90, 2025: 0.80, 2026: 0.80}

VOLUNTARY_REASONS = {
    "Career progression": 26, "Pay and benefits": 18, "Relationship with manager": 15,
    "Workload and balance": 14, "Moved to another city": 7, "Joined another company": 10,
    "Further studies": 6, "Role changed": 4,
}
INVOLUNTARY_REASONS = {"Performance": 55, "Restructuring": 30, "Conduct": 15}

COUNTRIES = {"United Kingdom": 26, "Germany": 18, "United States": 16, "Canada": 14,
             "Netherlands": 12, "Ireland": 6, "Poland": 5, "Spain": 3}

FIRST_NAMES = [
    "Aiden", "Amara", "Anders", "Beatrix", "Callum", "Chloe", "Dara", "Declan", "Elise",
    "Emeka", "Freya", "Gareth", "Greta", "Hannah", "Imogen", "Jakub", "Jonas", "Kasia",
    "Lars", "Leila", "Magnus", "Maeve", "Niamh", "Nils", "Oren", "Petra", "Quentin",
    "Rhys", "Saoirse", "Sven", "Talia", "Tomasz", "Ulrich", "Vera", "Wren", "Yusuf",
    "Zoe", "Aaron", "Bianca", "Cian", "Dominik", "Esme", "Finn", "Gwen", "Hector",
    "Ingrid", "Joel", "Kira", "Liam", "Mara", "Noor", "Orla", "Pavel", "Rosa", "Stefan",
    "Tessa", "Una", "Viktor", "Willa", "Alina", "Brendan", "Cora", "Dmitri", "Edith",
    "Felix", "Hana", "Isaac", "Janine", "Kofi", "Lena", "Milo", "Nadia", "Owen",
    "Priya", "Ravi", "Sasha", "Theo", "Yara", "Zane",
]
LAST_NAMES = [
    "Ashford", "Bauer", "Callahan", "Dekker", "Eriksen", "Fischer", "Grady", "Hoffmann",
    "Iverson", "Jansen", "Kowalski", "Lindqvist", "Mallory", "Novak", "O'Rourke",
    "Pruitt", "Quill", "Rasmussen", "Sinclair", "Thornton", "Unger", "Vandermeer",
    "Whitlock", "Yates", "Zielinski", "Abbott", "Brandt", "Cavanagh", "Dunmore",
    "Ellison", "Fairweather", "Gallagher", "Haverty", "Ingram", "Jorgensen", "Keane",
    "Langford", "Moreau", "Nakamura", "Osei", "Pemberton", "Radcliffe", "Schneider",
    "Tennant", "Underhill", "Voss", "Wexler", "Yilmaz", "Ahmed", "Bishop", "Crane",
    "Delgado", "Evers", "Frost", "Grayson", "Holt", "Ibsen", "Joyce", "Kessler",
    "Lowell", "Marsh", "Nolan", "Okafor", "Pryce", "Reyes", "Stroud", "Tran",
]

PULSE_ITEMS = ["purpose", "leadership_trust", "learning", "balance", "belonging"]
ITEM_OFFSET = {"purpose": 0.12, "leadership_trust": 0.02, "learning": -0.05,
               "balance": -0.20, "belonging": 0.10}
PULSE_CYCLES = [date(2023, 4, 20), date(2023, 10, 19), date(2024, 4, 18),
                date(2024, 10, 17), date(2025, 4, 17), date(2025, 10, 16),
                date(2026, 4, 16), date(2026, 10, 15)]
# Company-wide mood per cycle (a dip in 2025, then a recovery).
CYCLE_TREND = [0.00, 0.03, 0.05, -0.08, -0.20, -0.12, 0.02, 0.10]
SURVEY_LEVELS_EXCLUDED = ("C-Level", "VP", "Director")


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------
def wchoice(rng, weights):
    keys = list(weights.keys())
    return rng.choices(keys, weights=[weights[k] for k in keys], k=1)[0]


def poisson(rng, lam):
    if lam <= 0:
        return 0
    limit, k, p = math.exp(-lam), 0, 1.0
    while True:
        p *= rng.random()
        if p <= limit:
            return k
        k += 1


def rand_date(rng, start, end):
    return start + timedelta(days=rng.randint(0, max((end - start).days, 0)))


def year_weighted_date(rng, year_weights, start, end):
    for _ in range(1000):
        year = wchoice(rng, year_weights)
        d = rand_date(rng, date(year, 1, 1), date(year, 12, 31))
        if start <= d <= end:
            return d
    return rand_date(rng, start, end)


def clip(x, lo, hi):
    return max(lo, min(hi, x))


class NameFactory:
    def __init__(self, rng):
        self.rng = rng
        self.used_emails = Counter()

    def make(self):
        first = self.rng.choice(FIRST_NAMES)
        last = self.rng.choice(LAST_NAMES)
        base = "".join(c for c in f"{first}.{last}".lower() if c.isalpha() or c == ".")
        self.used_emails[base] += 1
        n = self.used_emails[base]
        return f"{first} {last}", f"{base}{'' if n == 1 else n}@proximal-demo.example"


# --------------------------------------------------------------------------
# generation
# --------------------------------------------------------------------------
def build(seed):
    rng = random.Random(seed)
    names = NameFactory(rng)
    people, teams = [], []

    def new_person(level, dept, area, team, hire, manager_id, job_title,
                   term=None, term_type="", term_reason="", team_effect=0.0):
        pid = f"E{len(people) + 1:05d}"
        full, email = names.make()
        pw, pn = DEPT_GENDER.get(dept, (0.5, 0.02))
        r = rng.random()
        gender = "Woman" if r < pw else ("Non-binary" if r < pw + pn else "Man")
        age = int(clip(rng.gauss(33, 7), 21, 62))
        if level == "Manager":
            age = int(clip(age + 4, 26, 62))
        if level in ("Director", "VP", "C-Level"):
            age = int(clip(age + 9, 34, 64))
        age_band = ("18-24" if age < 25 else "25-34" if age < 35 else
                    "35-44" if age < 45 else "45-54" if age < 55 else "55+")
        p = {
            "employee_id": pid, "full_name": full, "email": email,
            "department": dept, "area": area, "team": team, "level": level,
            "job_title": job_title, "manager_id": manager_id or "",
            "hire_date": hire.isoformat(),
            "status": "Terminated" if term else "Active",
            "termination_date": term.isoformat() if term else "",
            "termination_type": term_type, "termination_reason": term_reason,
            "gender": gender, "age_band": age_band,
            "country": wchoice(rng, COUNTRIES),
            "_effect": team_effect, "_latent": rng.gauss(0, 0.4),
            "_hire": hire, "_term": term, "_term_type": term_type,
        }
        people.append(p)
        return p

    ceo = new_person("C-Level", "Executive", "Executive", "Executive Office",
                     date(2018, 2, 1), None, "Chief Executive Officer")

    for dept, dcfg in ORG.items():
        vp = new_person("VP", dept, "Department Leadership", f"{dept} Leadership",
                        rand_date(rng, date(2018, 3, 1), date(2022, 6, 30)),
                        ceo["employee_id"], f"VP of {dept}")
        for area, team_names in dcfg["areas"].items():
            director = new_person(
                "Director", dept, area, f"{area} Leadership",
                rand_date(rng, date(2018, 6, 1), date(2023, 6, 30)),
                vp["employee_id"], f"Director of {area}")
            family = JOB_FAMILY_BY_AREA.get(area, JOB_FAMILY_DEFAULT[dept])
            for team in team_names:
                effect = TEAM_EFFECT_OVERRIDES.get((dept, area, team), rng.gauss(0, 0.7))
                lo, hi = dcfg["size"]
                n_ics = rng.randint(lo, hi)
                if rng.random() < 0.10:            # a few very small teams (privacy demo)
                    n_ics = rng.randint(2, 4)
                mgr = new_person(
                    "Manager", dept, area, team,
                    rand_date(rng, date(2019, 1, 1), date(2025, 6, 30)),
                    director["employee_id"], f"{team} Manager", team_effect=effect)
                teams.append({"department": dept, "area": area, "team": team,
                              "manager_id": mgr["employee_id"]})
                for _ in range(n_ics):
                    level = wchoice(rng, dict(zip(IC_LEVELS, IC_WEIGHTS)))
                    hire = year_weighted_date(rng, HIRE_YEAR_WEIGHTS, COMPANY_START,
                                              SNAPSHOT - timedelta(days=15))
                    new_person(level, dept, area, team, hire, mgr["employee_id"],
                               f"{level} {family}", team_effect=effect)
                years = (LAST_TERM - HISTORY_START).days / 365.25
                rate = DEPT_BASE_ATTRITION[dept] * math.exp(-0.45 * effect)
                for _ in range(poisson(rng, n_ics * rate * years)):
                    level = wchoice(rng, dict(zip(IC_LEVELS, IC_WEIGHTS)))
                    term = year_weighted_date(rng, TERM_YEAR_WEIGHTS, HISTORY_START, LAST_TERM)
                    tenure = max(60, int(rng.expovariate(1 / 760)))
                    hire = max(COMPANY_START, term - timedelta(days=tenure))
                    if rng.random() < (0.80 if dept == "Learner Success" else 0.72):
                        ttype, reason = "Voluntary", wchoice(rng, VOLUNTARY_REASONS)
                    else:
                        ttype = "Involuntary"
                        reason = wchoice(rng, INVOLUNTARY_REASONS)
                        if reason == "Restructuring" and term.year >= 2026:
                            reason = "Performance"
                    new_person(level, dept, area, team, hire, mgr["employee_id"],
                               f"{level} {family}", term=term, term_type=ttype,
                               term_reason=reason, team_effect=effect)
    return rng, people, teams


def pulse(rng, people):
    cycles = [{"cycle_id": f"{c.year}-H{1 if c.month <= 6 else 2}",
               "survey_date": c.isoformat()} for c in PULSE_CYCLES]
    rows, rid = [], 0
    for i, cdate in enumerate(PULSE_CYCLES):
        for p in people:
            if p["level"] in SURVEY_LEVELS_EXCLUDED:
                continue
            hire, term = p["_hire"], p["_term"]
            if hire > cdate - timedelta(days=30) or (term and term < cdate):
                continue
            eff = p["_effect"]
            if rng.random() > clip(0.88 + 0.03 * eff, 0.55, 0.97):
                continue
            penalty = -0.6 if (term and p["_term_type"] == "Voluntary"
                               and (term - cdate).days <= 180) else 0.0
            base = (3.95 + 0.22 * eff + DEPT_PULSE_OFFSET.get(p["department"], 0)
                    + CYCLE_TREND[i] + p["_latent"] + penalty)
            scores, purpose_raw = {}, 0
            for item in PULSE_ITEMS:
                raw = base + ITEM_OFFSET[item] + rng.gauss(0, 0.75)
                scores[item] = int(clip(round(raw), 1, 5))
                if item == "purpose":
                    purpose_raw = raw
            recommend = int(clip(round((purpose_raw - 1) / 4 * 10 + rng.gauss(0, 1.0)), 0, 10))
            rid += 1
            rows.append({
                "response_id": f"R{rid:06d}", "cycle_id": cycles[i]["cycle_id"],
                "survey_date": cdate.isoformat(), "employee_id": p["employee_id"],
                "department": p["department"], "area": p["area"], "team": p["team"],
                "manager_id": p["manager_id"], **scores, "recommend": recommend,
            })
    return cycles, rows


def access_personas(people):
    by_manager = defaultdict(list)
    for p in people:
        if p["manager_id"]:
            by_manager[p["manager_id"]].append(p["employee_id"])
    idx = {p["employee_id"]: p for p in people}

    def tree_size(root):
        stack, n = [root], 0
        while stack:
            for child in by_manager.get(stack.pop(), []):
                n += idx[child]["status"] == "Active"
                stack.append(child)
        return n

    rows = [{"persona_id": "ADMIN", "display_name": "People Analytics (admin)",
             "role": "Admin", "scope": "Company", "root_employee_id": "",
             "active_people_in_scope": sum(p["status"] == "Active" for p in people)}]
    for p in people:
        if p["level"] in ("Manager", "Director", "VP", "C-Level") and p["status"] == "Active":
            rows.append({"persona_id": f"L-{p['employee_id']}",
                         "display_name": f"{p['full_name']} ({p['level']})",
                         "role": "Leader", "scope": "Own tree",
                         "root_employee_id": p["employee_id"],
                         "active_people_in_scope": tree_size(p["employee_id"])})
    return rows


def ratings(seed, people):
    """Last performance review before the snapshot or the leaving date: High, Solid or Developing.

    Uses its own random stream, so adding it changes nothing else in the data. People with under six months
    had no review yet. The patterns are planted on purpose, so the Turnover page has something to find:
    people let go were mostly rated Developing, and resignations in Technology and Partnerships lean towards
    High performers (regretted turnover).
    """
    rng = random.Random(seed * 1000 + 7)
    for p in people:
        end = date.fromisoformat(p["termination_date"]) if p["termination_date"] else SNAPSHOT
        if (end - date.fromisoformat(p["hire_date"])).days < 183:
            p["last_rating"] = "Too new"
            continue
        if p["termination_type"] == "Involuntary":
            w = {"High": 4, "Solid": 31, "Developing": 65}
        elif p["termination_type"] == "Voluntary":
            high = 44 if p["department"] in ("Technology", "Partnerships") else 26
            w = {"High": high, "Solid": 56, "Developing": 100 - high - 56 if 100 - high - 56 > 0 else 4}
        else:
            w = {"High": 24, "Solid": 62, "Developing": 14}
        p["last_rating"] = wchoice(rng, w)


ACCESS_LAUNCH = date(2025, 12, 1)  # the day Proximal went live inside the company: usage starts here
MODULES = ["org", "turnover", "pulse"]


def access_model(seed, people):
    """Access groups, members, individual exceptions, a change log and usage events, all fictional.

    Own random stream (seed * 1000 + 11), so adding it changes nothing else. Two kinds of group: rule-based
    (worked out from the data, such as everyone with direct reports) and manual (people added by an admin).
    Usage covers the year since launch, so a person's first visit in the data is their first visit ever.
    """
    rng = random.Random(seed * 1000 + 11)
    active = [p for p in people if p["status"] == "Active"]
    by_team = defaultdict(list)
    for p in active:
        by_team[(p["department"], p["team"])].append(p)
    rank = {l: i for i, l in enumerate(["Junior", "Mid-level", "Senior", "Lead", "Expert", "Manager", "Director", "VP", "C-Level"])}

    def pick(dept, team, n, skip=()):
        pool = [p for p in sorted(by_team[(dept, team)], key=lambda p: (-rank[p["level"]], p["employee_id"]))
                if p["level"] not in ("Manager",) and p["employee_id"] not in skip]
        return [p["employee_id"] for p in pool[:n]]

    analysts = pick("People and Culture", "Workplace Operations", 3)
    partners = pick("People and Culture", "Recruiting", 3)
    planners = pick("Finance and Legal", "Planning", 2)
    groups = [
        {"group_id": "G-PA", "name": "People Analytics", "kind": "manual", "rule": "",
         "scope_type": "company", "scope_value": "", "modules": "org|turnover|pulse|access", "sensitive": True,
         "description": "Builds and runs Proximal. Sees everything and manages access."},
        {"group_id": "G-EXEC", "name": "Executive team", "kind": "rule", "rule": "exec",
         "scope_type": "company", "scope_value": "", "modules": "org|turnover|pulse", "sensitive": False,
         "description": "Everyone at VP or C-Level, added automatically."},
        {"group_id": "G-LEAD", "name": "Leaders", "kind": "rule", "rule": "leaders",
         "scope_type": "own_tree", "scope_value": "", "modules": "org|turnover|pulse", "sensitive": False,
         "description": "Everyone with at least one direct report, added automatically. Each sees their own organisation."},
        {"group_id": "G-FIN", "name": "Finance planning", "kind": "manual", "rule": "",
         "scope_type": "company", "scope_value": "", "modules": "org", "sensitive": False,
         "description": "Headcount planning. Structure and headcount only."},
    ]
    hr_depts = ["Technology", "Learner Success", "Learning Experience"]
    for d, pid in zip(hr_depts, partners):
        groups.append({"group_id": "G-HR-" + "".join(w[0] for w in d.split()), "name": f"HR Partner: {d}", "kind": "manual", "rule": "",
                       "scope_type": "department", "scope_value": d, "modules": "org|turnover|pulse", "sensitive": True,
                       "description": f"Supports the leaders of {d}."})

    members, log = [], []
    admin0 = analysts[0]

    def when(lo, hi):
        return (lo + timedelta(days=rng.randint(0, (hi - lo).days))).isoformat()

    def add(gid, pid, at, by, reason):
        members.append({"group_id": gid, "employee_id": pid, "added_at": at, "added_by": by})
        log.append({"date": at, "actor": by, "action": "Added to group", "group_id": gid, "employee_id": pid,
                    "change": "", "reason": reason})

    for i, pid in enumerate(analysts):
        add("G-PA", pid, "2025-11-20" if i == 0 else when(date(2025, 11, 21), date(2026, 2, 1)), admin0 if i else "SYSTEM",
            "Set up at launch" if i == 0 else "Joined the People Analytics team")
    for pid in planners:
        add("G-FIN", pid, when(date(2026, 1, 5), date(2026, 3, 1)), admin0, "Headcount planning for 2026 budget")
    for g, pid in zip(groups[4:], partners):
        add(g["group_id"], pid, when(date(2025, 12, 1), date(2026, 2, 15)), admin0, f"HR partner for {g['scope_value']}")
    # A former member, removed: shows that people leave groups too.
    ex = pick("Finance and Legal", "Planning", 3)[-1]
    members.append({"group_id": "G-FIN", "employee_id": ex, "added_at": "2026-01-12", "added_by": admin0, "removed_at": "2026-06-30"})
    log.append({"date": "2026-01-12", "actor": admin0, "action": "Added to group", "group_id": "G-FIN", "employee_id": ex, "change": "", "reason": "Cover during planning season"})
    log.append({"date": "2026-06-30", "actor": admin0, "action": "Removed from group", "group_id": "G-FIN", "employee_id": ex, "change": "", "reason": "Planning season over"})
    log.append({"date": "2026-03-02", "actor": analysts[1], "action": "Changed group", "group_id": "G-FIN", "employee_id": "",
                "change": "Modules: Org Design, Turnover → Org Design", "reason": "Finance only needs headcount; exits stay with HR"})
    log.append({"date": "2026-04-14", "actor": admin0, "action": "Changed group", "group_id": "G-LEAD", "employee_id": "",
                "change": "Modules: Org Design, Turnover → Org Design, Turnover, Pulse", "reason": "Leaders get their team's Pulse results from the April survey"})

    # Individual exceptions: one running, one expired.
    project = pick("People and Culture", "Workplace Operations", 4, skip=analysts)
    ls_dir = sorted([p for p in active if p["department"] == "Learner Success" and p["level"] == "Director"], key=lambda p: p["employee_id"])
    exceptions = []
    if project:
        exceptions.append({"grant_id": "X-1", "employee_id": project[0], "scope_type": "company", "scope_value": "", "modules": "pulse",
                           "sensitive": False, "granted_at": "2026-10-20", "granted_by": analysts[1], "expires_at": "2027-01-31",
                           "reason": "Engagement action plan after the October survey"})
    if ls_dir:
        exceptions.append({"grant_id": "X-2", "employee_id": ls_dir[0]["employee_id"], "scope_type": "department", "scope_value": "Learner Success",
                           "modules": "turnover", "sensitive": False, "granted_at": "2026-05-04", "granted_by": admin0, "expires_at": "2026-09-30",
                           "reason": "Retention review across Learner Success"})
    label = lambda m: ", ".join({"org": "Org Design", "turnover": "Turnover", "pulse": "Pulse", "access": "Access"}[k] for k in m.split("|"))
    nice = lambda iso: f"{date.fromisoformat(iso).day} {date.fromisoformat(iso).strftime('%b %Y')}"
    for x in exceptions:
        log.append({"date": x["granted_at"], "actor": x["granted_by"], "action": "Granted exception", "group_id": "", "employee_id": x["employee_id"],
                    "change": f"{label(x['modules'])} for {x['scope_value'] or 'the whole company'} until {nice(x['expires_at'])}", "reason": x["reason"]})
    log.sort(key=lambda r: r["date"])

    # Usage: who opened what, and what they did. Leaders with direct reports and VPs get access automatically.
    reports = defaultdict(int)
    for p in active:
        if p["manager_id"]:
            reports[p["manager_id"]] += 1
    holders = {}
    for p in active:
        if reports[p["employee_id"]] or p["level"] in ("VP", "C-Level"):
            holders[p["employee_id"]] = "leader"
    for m in members:
        if not m.get("removed_at"):
            holders[m["employee_id"]] = {"G-PA": "analyst", "G-FIN": "finance"}.get(m["group_id"], "hr")
    for x in exceptions:
        holders.setdefault(x["employee_id"], "project")
    rate = {"analyst": (3.5, 0), "hr": (1.6, 0), "finance": (0.5, 0.0), "leader": (0.45, 0.18), "project": (1.2, 0)}  # visits a week, chance of never
    mods = {"analyst": {"org": 3, "turnover": 3, "pulse": 3, "access": 2}, "hr": {"org": 3, "turnover": 4, "pulse": 3},
            "finance": {"org": 1}, "leader": {"org": 4, "turnover": 3, "pulse": 3}, "project": {"pulse": 1}}
    events = []
    idx = {p["employee_id"]: p for p in people}
    added = {m["employee_id"]: date.fromisoformat(m["added_at"]) for m in members if not m.get("removed_at")}
    for pid, kind in sorted(holders.items()):
        per_week, never = rate[kind]
        if rng.random() < never:
            continue
        per_week *= rng.uniform(0.4, 1.8)
        start = max(ACCESS_LAUNCH, date.fromisoformat(idx[pid]["hire_date"]), added.get(pid, ACCESS_LAUNCH))
        if kind == "project":
            start = date(2026, 10, 20)
        if kind != "analyst":
            start += timedelta(days=int(rng.expovariate(1 / 30)))
        d = start
        while d <= SNAPSHOT - timedelta(days=1):
            boost = 2.2 if kind != "finance" and (date(2026, 4, 25) <= d <= date(2026, 5, 10) or date(2026, 10, 20) <= d <= date(2026, 11, 5)) else 1
            if d.weekday() < 5 and rng.random() < per_week * boost / 5:
                m = wchoice(rng, mods[kind])
                if boost > 1 and "pulse" in mods[kind] and rng.random() < 0.5:
                    m = "pulse"
                if kind == "leader" and m == "pulse" and d < date(2026, 4, 14):
                    m = wchoice(rng, {"org": 4, "turnover": 3})  # leaders only got Pulse in April 2026 (see the log)
                events.append([d.isoformat(), pid, m, "view"])
                if rng.random() < 0.45:
                    events.append([d.isoformat(), pid, m, "filter"])
                if rng.random() < (0.25 if kind == "analyst" else 0.1):
                    events.append([d.isoformat(), pid, m, "table"])
                if rng.random() < (0.15 if kind in ("analyst", "hr") else 0.03):
                    events.append([d.isoformat(), pid, m, "csv"])
            d += timedelta(days=1)
    return {"launch": ACCESS_LAUNCH.isoformat(), "groups": groups, "members": members, "exceptions": exceptions,
            "log": log, "usage": events}


def write_csv(path, rows, fields=None):
    fields = fields or list(rows[0].keys())
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)


def summarize(people, teams, cycles, responses):
    active = [p for p in people if p["status"] == "Active"]
    term = [p for p in people if p["status"] == "Terminated"]
    print(f"\nEmployees: {len(people)} rows | active {len(active)} | terminated {len(term)}")
    print(f"Teams: {len(teams)} | departments: {len(ORG)}")
    print("\nActive headcount by department:")
    for d, n in Counter(p["department"] for p in active).most_common():
        print(f"  {d:<22}{n:>5}")
    print("\nTerminations by year / type:")
    c = Counter((p["termination_date"][:4], p["termination_type"]) for p in term)
    for y in ("2022", "2023", "2024", "2025", "2026"):
        print(f"  {y}: voluntary {c[(y, 'Voluntary')]:>3} | involuntary {c[(y, 'Involuntary')]:>3}")
    print("\nLast rating by outcome:")
    for kind in ("Active", "Voluntary", "Involuntary"):
        grp = [p for p in people if (p["status"] == "Active" if kind == "Active" else p["termination_type"] == kind)]
        c = Counter(p["last_rating"] for p in grp)
        print(f"  {kind:<12}" + "  ".join(f"{k} {c[k]:>3}" for k in ("High", "Solid", "Developing", "Too new")))
    print(f"\nPulse: {len(cycles)} cycles, {len(responses)} responses")
    by_cycle = defaultdict(list)
    for r in responses:
        by_cycle[r["cycle_id"]].append(r)
    for cy in cycles:
        rs = by_cycle[cy["cycle_id"]]
        avg = sum(r["purpose"] for r in rs) / len(rs)
        net = 100 * (sum(r["recommend"] >= 9 for r in rs) - sum(r["recommend"] <= 6 for r in rs)) / len(rs)
        print(f"  {cy['survey_date']}  n={len(rs):>4}  purpose {avg:.2f}  net recommend {net:+.0f}")


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "data"))
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)

    rng, people, teams = build(args.seed)
    cycles, responses = pulse(rng, people)
    ratings(args.seed, people)

    emp_fields = ["employee_id", "full_name", "email", "department", "area", "team",
                  "level", "job_title", "manager_id", "hire_date", "status",
                  "termination_date", "termination_type", "termination_reason",
                  "gender", "age_band", "country", "last_rating"]
    write_csv(os.path.join(args.out, "employees.csv"), people, emp_fields)
    write_csv(os.path.join(args.out, "teams.csv"), teams)
    write_csv(os.path.join(args.out, "pulse_cycles.csv"), cycles)
    write_csv(os.path.join(args.out, "pulse_responses.csv"), responses)
    personas = access_personas(people)
    write_csv(os.path.join(args.out, "access_personas.csv"), personas)
    access = access_model(args.seed, people)
    write_csv(os.path.join(args.out, "access_groups.csv"), access["groups"])
    write_csv(os.path.join(args.out, "access_members.csv"), access["members"], ["group_id", "employee_id", "added_at", "added_by", "removed_at"])
    write_csv(os.path.join(args.out, "access_exceptions.csv"), access["exceptions"])
    write_csv(os.path.join(args.out, "access_log.csv"), access["log"])
    write_csv(os.path.join(args.out, "usage_events.csv"), [dict(zip(["date", "employee_id", "module", "action"], e)) for e in access["usage"]])
    print(f"Access: {len(access['groups'])} groups, {len(access['members'])} memberships, {len(access['log'])} log entries, {len(access['usage'])} usage events")

    # Browser bundle: lets the static site open from file:// and GitHub Pages alike.
    bundle = {
        "company": "Proximal Learning Co.", "snapshot": SNAPSHOT.isoformat(),
        "employees": [{k: p[k] for k in emp_fields if k not in ("email",)} for p in people],
        "teams": teams, "personas": personas,
        "pulseCycles": cycles, "pulse": responses, "access": access,
    }
    with open(os.path.join(args.out, "data.js"), "w", encoding="utf-8") as f:
        f.write("window.PROXIMAL_DATA = ")
        json.dump(bundle, f, separators=(",", ":"))
        f.write(";\n")

    summarize(people, teams, cycles, responses)
    print(f"\nWrote files to: {os.path.abspath(args.out)}")


if __name__ == "__main__":
    main()
