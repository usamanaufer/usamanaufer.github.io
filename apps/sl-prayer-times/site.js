(() => {
    const NAMES = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const LAST_YEAR = 2027; // the last year ACJU has confirmed this timetable for
    const $ = id => document.getElementById(id);
    const root = $('sky').style;
    const pageTitle = document.title;
    const base = document.currentScript.src;
    const fixed = document.body.dataset.district; // set on the district pages, which have their own timetable

    let data, district, preview = null, view = null, open = false, drawnMinute = '';

    // Sri Lanka's clock, wherever the visitor is: UTC+5:30 with no daylight saving.
    function lanka(offsetDays = 0) {
        const d = new Date(Date.now() + 19800000 + offsetDays * 86400000);
        return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), w: d.getUTCDay(), s: d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds() };
    }
    // The timetable has no 29 February, so that day uses the 28th.
    const timesFor = (m, d) => data.tables[district[2]][m][Math.min(d, data.tables[district[2]][m].length) - 1];
    const clock = t => `${Math.floor(t / 60) % 12 || 12}:${String(t % 60).padStart(2, '0')}`;
    const clockAP = t => `${clock(t)} ${t < 720 ? 'AM' : 'PM'}`;

    /* Sky ---------------------------------------------------------------- */

    const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const mix = (a, b, k) => `rgb(${hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * k)).join(' ')})`;

    // [minute, top of sky, horizon, land, darkness]
    function skyStops([fajr, rise, noon, asr, set, isha]) {
        const night = ['#060b22', '#16264f', '#071521', 1];
        return [
            [0, ...night], [fajr - 25, ...night],
            [fajr + 15, '#141c4a', '#57467a', '#0a1a28', .8],
            [rise - 8, '#2f4482', '#e0926e', '#12303a', .25],
            [rise + 50, '#24699b', '#efcf9f', '#0e3f45', 0],
            [noon - 90, '#0d5f98', '#a6d4da', '#0c4348', 0],
            [asr, '#12608f', '#b5d2c4', '#0c4348', 0],
            [set - 50, '#35518c', '#efb072', '#12363d', 0],
            [set, '#33336b', '#ec8650', '#141f33', .25],
            [set + 35, '#1d2255', '#7a4a7c', '#0c1829', .7],
            [isha + 15, '#0a1030', '#262a5c', '#081624', .95],
            [isha + 60, ...night], [1440, ...night],
        ];
    }

    // Height of the sun: crosses the horizon at sunrise and Maghrib, and is flattened below it.
    function height(t, [, rise, , , set]) {
        const noon = (rise + set) / 2;
        const raw = Math.cos((t - noon) / 1440 * 2 * Math.PI) - Math.cos((set - rise) / 1440 * Math.PI);
        return raw >= 0 ? raw : -.42 * (1 - Math.exp(raw / .42));
    }

    function position(t, times) {
        const box = $('scene');
        const horizon = box.clientHeight * .64;
        return [t / 1440 * box.clientWidth, horizon - height(t, times) * horizon * .84];
    }

    function drawCurve(times) {
        let path = '';
        for (let t = 0; t <= 1440; t += 12) path += `${path ? 'L' : 'M'}${position(t, times).map(v => v.toFixed(1)).join(' ')}`;
        $('path').setAttribute('d', path);
        const sides = ['under', 'left', 'top', 'right', 'right', 'under'];
        if (innerWidth < 1100) sides[0] = 'underleft';
        $('dots').innerHTML = times.map((t, i) => {
            const [x, y] = position(t, times);
            return i === 1 ? '' : `<i class="dot" data-t="${t}" data-at="${sides[i]}" style="left:${x}px;top:${y}px"><span>${NAMES[i]}</span></i>`;
        }).join('');
    }

    function drawSky(t, times) {
        const stops = skyStops(times);
        const i = Math.max(1, stops.findIndex(s => s[0] >= t));
        const [a, b] = [stops[i - 1], stops[i]];
        const k = (t - a[0]) / (b[0] - a[0] || 1);
        root.setProperty('--sky-top', mix(a[1], b[1], k));
        root.setProperty('--sky-low', mix(a[2], b[2], k));
        root.setProperty('--land', mix(a[3], b[3], k));
        root.setProperty('--dark', (a[4] + (b[4] - a[4]) * k).toFixed(3));

        const [x, y] = position(t, times);
        const sun = $('sun');
        const edge = Math.min(Math.max(x, 26), $('scene').clientWidth - 26);
        sun.style.left = `${edge}px`;
        sun.style.top = `${y}px`;
        sun.classList.toggle('set', t < times[1] || t > times[4]);
        sun.classList.toggle('high', height(t, times) > .75);
        $('sun-time').textContent = preview === null ? '' : clockAP(Math.round(t));
        document.querySelectorAll('.dot').forEach(dot => dot.classList.toggle('done', +dot.dataset.t <= t));
    }

    /* Today -------------------------------------------------------------- */

    function tick() {
        const now = lanka();
        const times = timesFor(now.m, now.d);
        let i = times.findIndex((t, n) => n !== 1 && t * 60 > now.s);
        let target = times[i] * 60;
        if (i < 0) { // after Isha, the next prayer is tomorrow's Fajr
            const next = lanka(1);
            i = 0;
            target = timesFor(next.m, next.d)[0] * 60 + 86400;
        }
        const left = target - now.s;
        $('next-label').textContent = `${NAMES[i]} at ${clockAP(Math.round(target / 60) % 1440)} is in`;
        $('count').innerHTML = [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60].map((v, n) => n ? String(v).padStart(2, '0') : v).join(':').replace(/\d/g, '<i>$&</i>');

        const minute = `${district[0]} ${now.m} ${now.d} ${Math.floor(now.s / 60)}`;
        if (minute === drawnMinute) return;
        const newDay = !drawnMinute.startsWith(`${district[0]} ${now.m} ${now.d} `);
        drawnMinute = minute;
        $('today').textContent = `${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][now.w]}, ${now.d} ${MONTHS[now.m]} ${now.y}`;
        $('today-times').innerHTML = times.map((t, n) => `<li${n === i ? ' class="is-next"' : ''}>${NAMES[n]}<b>${clockAP(t)}</b></li>`).join('');
        if (newDay) { drawCurve(times); drawMonth(); }
        if (preview === null) { $('scrub').value = now.s / 60; drawSky(now.s / 60, times); }
    }

    /* Month -------------------------------------------------------------- */

    function drawMonth() {
        const now = lanka();
        if (fixed) return markToday(now);
        if (!view || view.y * 12 + view.m < now.y * 12 + now.m) view = { y: now.y, m: now.m };
        const isNow = view.y === now.y && view.m === now.m;
        const count = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
        const from = isNow ? now.d : 1;
        // Seven days from today can run into next month; those rows show only in the short view.
        const last = open ? count : Math.max(count, from + 6);
        let rows = '';
        for (let n = 1; n <= last; n++) {
            const date = new Date(Date.UTC(view.y, view.m, n));
            const [m, d, w] = [date.getUTCMonth(), date.getUTCDate(), date.getUTCDay()];
            const spill = n > count;
            const cls = [isNow && n === now.d && 'now', w === 5 && 'fri', spill && 'spill', !open && (n < from || n > from + 6) && 'off'].filter(Boolean).join(' ');
            rows += `<tr${cls ? ` class="${cls}"` : ''}><th scope="row">${DAYS[w]} ${d}${spill ? ` ${MONTHS[m].slice(0, 3)}` : ''}</th>${timesFor(m, d).map(t => `<td>${clock(t)}</td>`).join('')}</tr>`;
        }
        $('rows').innerHTML = rows;
        $('month').textContent = `${MONTHS[view.m]} ${view.y}`;
        $('timetable-h').textContent = `Timetable for ${district[1]}`;
        $('more').textContent = open ? 'Show 7 days' : `Show all of ${MONTHS[view.m]}`;
        $('prev').disabled = isNow;
        $('nextm').disabled = view.y >= LAST_YEAR && view.m === 11;
        if (now.y > LAST_YEAR) $('source').textContent = `These times were confirmed by ACJU up to ${LAST_YEAR}. Check acju.lk for the current timetable.`;
    }

    // District pages carry the whole year in the HTML: open this month and mark today.
    function markToday(now) {
        document.querySelectorAll('[data-month]').forEach((el, m) => { el.open = m === now.m; });
        document.querySelectorAll('.year tr.now').forEach(row => row.classList.remove('now'));
        const rows = document.querySelectorAll(`[data-month="${now.m}"] tbody tr`);
        rows[Math.min(now.d, rows.length) - 1].classList.add('now');
    }

    function step(by) {
        const n = view.y * 12 + view.m + by;
        view = { y: Math.floor(n / 12), m: n % 12 };
        drawMonth();
    }

    /* Controls ----------------------------------------------------------- */

    function choose(id) {
        district = data.districts.find(d => d[0] === id) || data.districts.find(d => d[0] === 'colombo');
        $('district').value = district[0];
        $('pick-name').textContent = district[1];
        // Search engines run this too, so the default view keeps the title written for the page.
        document.title = fixed || district[0] === 'colombo' ? pageTitle : `${district[1]} prayer times today | Sri Lanka Prayer Times`;
        drawnMinute = '';
        tick();
        if (preview !== null) redraw();
    }

    function redraw() {
        const now = lanka();
        const times = timesFor(now.m, now.d);
        drawCurve(times);
        drawSky(preview === null ? now.s / 60 : preview, times);
    }

    function setPreview(t) {
        preview = t;
        $('now').hidden = t === null;
        $('hint').textContent = t === null ? 'Drag the sun to see the day pass.' : 'You are looking at another time of day.';
        const now = lanka();
        if (t === null) $('scrub').value = now.s / 60;
        else $('scrub').setAttribute('aria-valuetext', clockAP(t));
        drawSky(t === null ? now.s / 60 : t, timesFor(now.m, now.d));
    }

    function store(id) { try { localStorage.setItem('sl-district', id); } catch { /* private mode */ } }
    function stored() { try { return localStorage.getItem('sl-district'); } catch { return null; } }

    async function start() {
        try {
            const res = await fetch(new URL('times.json', base));
            if (!res.ok) throw new Error(res.status);
            data = await res.json();
        } catch {
            $('next-label').textContent = 'The times did not load. Check your connection and reload the page.';
            return;
        }
        $('district').innerHTML = data.districts.map(d => `<option value="${d[0]}">${d[1]}</option>`).join('');
        choose(fixed || new URLSearchParams(location.search).get('district') || stored() || 'colombo');
        setInterval(tick, 1000);

        $('district').addEventListener('change', e => {
            store(e.target.value);
            if (fixed) location.href = `../${e.target.selectedOptions[0].text.toLowerCase().replaceAll(' ', '-')}/`;
            else choose(e.target.value);
        });
        $('scrub').addEventListener('input', e => setPreview(+e.target.value));
        $('now').addEventListener('click', () => { setPreview(null); $('scrub').focus({ preventScroll: true }); });
        new ResizeObserver(redraw).observe($('scene'));
        if (fixed) return;
        $('prev').addEventListener('click', () => step(-1));
        $('nextm').addEventListener('click', () => step(1));
        $('more').addEventListener('click', () => { open = !open; drawMonth(); });
        $('print').addEventListener('click', () => print());
    }

    // Feature tour: one screen, five tabs.
    const tabs = [...document.querySelectorAll('[role="tab"]')];
    function show(tab) {
        tabs.forEach(t => { t.setAttribute('aria-selected', t === tab); t.tabIndex = t === tab ? 0 : -1; });
        $('tour-img').src = `./img/${tab.dataset.img}.webp`;
        $('tour-img').alt = tab.dataset.alt;
        $('tour-panel').setAttribute('aria-labelledby', tab.id);
    }
    tabs.forEach((tab, i) => {
        tab.addEventListener('click', () => show(tab));
        tab.addEventListener('keydown', e => {
            const to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
            if (to === undefined) return;
            e.preventDefault();
            const next = tabs[(to + tabs.length) % tabs.length];
            show(next);
            next.focus();
        });
    });

    // The expected start of Ramadan is only worth showing until it arrives.
    if (Date.now() > Date.UTC(2027, 1, 10)) $('ramadan-date')?.remove();

    start();
})();
