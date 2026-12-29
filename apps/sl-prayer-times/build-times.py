#!/usr/bin/env python3
"""Pack prayer_data.json into times.json, the small file the landing page loads.

Run after changing prayer_data.json:  python3 build-times.py
Times become minutes after midnight, and districts that share an ACJU timetable share one copy.
"""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
KEYS = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"]


def minutes(text):
    clock, half = text.split(" ")
    h, m = map(int, clock.split(":"))
    return (h % 12 + (12 if half == "PM" else 0)) * 60 + m


tables, districts = [], []
for d in json.load(open(os.path.join(HERE, "prayer_data.json")))["districts"]:
    table = [[[minutes(day[k]) for k in KEYS] for _, day in sorted(month.items(), key=lambda x: int(x[0]))]
             for _, month in sorted(d["prayer_times"].items(), key=lambda x: int(x[0]))]
    assert [len(m) for m in table] == [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], d["id"]
    assert all(day == sorted(day) for m in table for day in m), d["id"]
    if table not in tables:
        tables.append(table)
    districts.append([d["id"], d["name"], tables.index(table)])
districts.sort(key=lambda d: d[1])
json.dump({"districts": districts, "tables": tables}, open(os.path.join(HERE, "times.json"), "w"), separators=(",", ":"))
print(len(districts), "districts,", len(tables), "timetables")
