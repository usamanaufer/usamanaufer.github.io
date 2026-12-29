#!/usr/bin/env python3
"""Build one timetable page per district, the district links on the main page, and sitemap.xml.

Run after build-times.py, or after changing the header or footer of index.html:  python3 build-pages.py
Everything on a district page comes from prayer_data.json; the hero and footer come from index.html.
"""
import datetime, json, math, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = "https://usamanaufer.online/apps/sl-prayer-times/"
MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
NAMES = ["Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha"]
KAABA = (21.4225, 39.8262)
read = lambda name: open(os.path.join(HERE, name), encoding="utf-8").read()


def write(name, text):
    path = os.path.join(HERE, name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "w", encoding="utf-8").write(text)


def clock(t, half=False):
    return f"{t // 60 % 12 or 12}:{t % 60:02d}" + ((" AM" if t < 720 else " PM") if half else "")


def join(names):
    return names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]


def qibla(lat, lon):
    a, b, d = math.radians(lat), math.radians(KAABA[0]), math.radians(KAABA[1] - lon)
    bearing = math.degrees(math.atan2(math.sin(d), math.cos(a) * math.tan(b) - math.sin(a) * math.cos(d))) % 360
    km = 6371 * math.acos(math.sin(a) * math.sin(b) + math.cos(a) * math.cos(b) * math.cos(d))
    return round(bearing), int(round(km, -1))


def versus(days, base, i):
    """How one prayer differs from Colombo over the year, in words."""
    gaps = [x[1][i] - y[1][i] for x, y in zip(days, base)]
    low, high = min(gaps), max(gaps)
    minutes = lambda n: f"{n} minute{'' if n == 1 else 's'}"
    if low == high == 0:
        return "the same as in Colombo"
    if low < 0 < high:
        return f"between {minutes(-low)} earlier and {minutes(high)} later than in Colombo"
    a, b = sorted((abs(low), abs(high)))
    word = "later" if high > 0 else "earlier"
    if a == 0:
        return f"up to {minutes(b)} {word} than in Colombo"
    return f"{minutes(b) if a == b else f'{a} to {minutes(b)}'} {word} than in Colombo"


packed = json.loads(read("times.json"))
coords = {d["id"]: (d["latitude"], d["longitude"]) for d in json.loads(read("prayer_data.json"))["districts"]}
places = [{"id": i, "name": n, "table": t, "slug": n.lower().replace(" ", "-")} for i, n, t in packed["districts"]]
flat = lambda t: [((m, d), day) for m, month in enumerate(packed["tables"][t]) for d, day in enumerate(month, 1)]
colombo = flat(next(p["table"] for p in places if p["id"] == "colombo"))

main = read("index.html")
analytics = main[main.index("    <!-- Google tag"):main.index('    <meta charset')]
header = main[main.index('    <header class="sky"'):main.index("    </header>") + len("    </header>")]
footer = main[main.index('    <footer class="end">'):main.index("    </footer>") + len("    </footer>")]
nav = re.compile(r'<div class="nav-links">.*?</div>', re.S)


def links(prefix, skip=None):
    return "\n".join(f'                <li><a href="{prefix}{p["slug"]}/">{p["name"]}</a></li>' for p in places if p is not skip)


def page(p):
    name, days = p["name"], flat(p["table"])
    bearing, km = qibla(*coords[p["id"]])
    twins = [q["name"] for q in places if q["table"] == p["table"] and q is not p]
    when = lambda key: f"{key[1]} {MONTHS[key[0]]}"
    first = lambda i: min(days, key=lambda x: x[1][i])
    last = lambda i: max(days, key=lambda x: x[1][i])

    facts = [(f"Qibla from {name}", f"{bearing}° from north, towards the west-northwest. Makkah is about {km:,} km away.")]
    if p["id"] != "colombo":
        facts.append(("Compared with Colombo", f"Over the year, Fajr is {versus(days, colombo, 0)}. Maghrib is {versus(days, colombo, 4)}."))
    facts.append(("Fajr through the year", f"Earliest at {clock(first(0)[1][0], True)}, from {when(first(0)[0])}. Latest at {clock(last(0)[1][0], True)}, from {when(last(0)[0])}."))
    facts.append(("Maghrib through the year", f"Earliest at {clock(first(4)[1][4], True)}, from {when(first(4)[0])}. Latest at {clock(last(4)[1][4], True)}, from {when(last(4)[0])}."))
    facts.append(("Same timetable", f"ACJU publishes one timetable for {name}, {join(twins)}." if twins else f"ACJU publishes a timetable just for {name}."))
    if twins:
        facts[-1] = ("Same timetable", f"ACJU publishes one timetable for {join([name] + twins)}.")
    facts_html = "\n".join(f"                <div><dt>{a}</dt><dd>{b}</dd></div>" for a, b in facts)

    months = []
    for m, month in enumerate(packed["tables"][p["table"]]):
        rows = "\n".join(f'                        <tr><th scope="row">{d}</th>' + "".join(f"<td>{clock(t)}</td>" for t in day) + "</tr>" for d, day in enumerate(month, 1))
        months.append(f"""                <details data-month="{m}"{' open' if m == 0 else ''}><summary><h3>{MONTHS[m]}</h3></summary>
                    <table>
                        <thead><tr><th scope="col">Day</th>{''.join(f'<th scope="col">{n}</th>' for n in NAMES)}</tr></thead>
                        <tbody>
{rows}
                        </tbody>
                    </table>
                </details>""")

    top = nav.sub('<div class="nav-links">\n                <a href="#year">Full year</a>\n                <a href="../#districts">All districts</a>\n                <a href="../">About the app</a>\n            </div>', header)
    top = top.replace('id="pick-name" aria-hidden="true">Colombo', f'id="pick-name" aria-hidden="true">{name}')
    top = top.replace('<option value="colombo">Colombo</option>', f'<option value="{p["id"]}">{name}</option>')
    top = top.replace('class="brand" href="./"', 'class="brand" href="../"').replace('"./img/', '"../img/')
    bottom = footer.replace('href="../../"', 'href="../../../"').replace('"./privacy/"', '"../privacy/"').replace('"./story/"', '"../story/"')

    title = f"{name} Prayer Times Today and Full Year | ACJU Timetable"
    about = f"Today's Fajr, Dhuhr, Asr, Maghrib and Isha times in {name}, Sri Lanka, with the full ACJU timetable for 2026 and 2027. Qibla from {name}: {bearing}°."
    crumbs = json.dumps({"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Apps", "item": "https://usamanaufer.online/"},
        {"@type": "ListItem", "position": 2, "name": "Sri Lanka Prayer Times", "item": SITE},
        {"@type": "ListItem", "position": 3, "name": name, "item": f"{SITE}{p['slug']}/"}]})

    return f"""<!DOCTYPE html>
<!-- Made by build-pages.py. Change that file, not this one. -->
<html lang="en" prefix="og: http://ogp.me/ns#">

<head>
{analytics}    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="theme-color" content="#0d5f98">
    <meta name="apple-itunes-app" content="app-id=6758813401">
    <title>{title}</title>
    <meta name="description" content="{about}">
    <link rel="canonical" href="{SITE}{p['slug']}/">
    <link rel="icon" href="../favicon.png" type="image/png">
    <link rel="apple-touch-icon" href="../favicon.png">
    <meta property="og:type" content="website">
    <meta property="og:url" content="{SITE}{p['slug']}/">
    <meta property="og:title" content="{name} prayer times">
    <meta property="og:description" content="{about}">
    <meta property="og:site_name" content="Sri Lanka Prayer Times">
    <meta property="og:image" content="{SITE}img/share.jpg">
    <meta property="og:image:width" content="1024">
    <meta property="og:image:height" content="500">
    <meta name="twitter:card" content="summary_large_image">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Yaldevi:wght@300..700&amp;display=swap" rel="stylesheet">
    <link rel="stylesheet" href="../site.css">
    <script type="application/ld+json">{crumbs}</script>
</head>

<body data-district="{p['id']}">
    <a href="#year" class="skip">Skip to the timetable</a>

{top}

    <main>
        <section class="wrap facts" aria-labelledby="facts-h">
            <h2 id="facts-h">Praying in {name}</h2>
            <dl>
{facts_html}
            </dl>
        </section>

        <section class="wrap year" id="year" aria-labelledby="year-h">
            <div class="lead">
                <h2 id="year-h">{name} prayer timetable for 2026 and 2027</h2>
                <p>Published by the <a href="https://www.acju.lk/prayer-times/">All Ceylon Jamiyyathul Ulama</a>, who confirmed that the 2026 times also apply to 2027. Fajr and Sunrise are in the morning; the rest are midday or later.</p>
            </div>
            <div class="year-list">
{chr(10).join(months)}
            </div>
        </section>

        <nav class="places" aria-labelledby="places-h">
            <div class="wrap">
                <h2 id="places-h">Other districts</h2>
                <ul>
{links('../', p)}
                </ul>
            </div>
        </nav>
    </main>

{bottom}

    <script src="../site.js"></script>
</body>

</html>
"""


for p in places:
    write(f"{p['slug']}/index.html", page(p))

START, END = "<!-- districts:start (build-pages.py) -->", "<!-- districts:end -->"
block = f"""{START}
        <nav class="places" id="districts" aria-labelledby="places-h">
            <div class="wrap">
                <h2 id="places-h">Full timetable for your district</h2>
                <ul>
{links('./')}
                </ul>
            </div>
        </nav>
        {END}"""
main = re.sub(re.escape(START) + ".*?" + re.escape(END), lambda _: block, main, flags=re.S)
assert block in main, "district markers missing from index.html"
write("index.html", main)

today = datetime.date.today().isoformat()
urls = [SITE, SITE + "story/", SITE + "times/"] + [f"{SITE}{p['slug']}/" for p in places]
write("sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
      + "".join(f"  <url>\n    <loc>{u}</loc>\n    <lastmod>{today}</lastmod>\n  </url>\n" for u in urls) + "</urlset>\n")
print(len(places), "district pages,", len(urls), "sitemap addresses")
