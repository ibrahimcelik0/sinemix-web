// Öneri ekranı: Netflix tarzı satırlar, kısa gerekçe, "%NN uyumlu" rozeti ve geri bildirim düğmeleri.
// Veri: /api/recommendations/rows (skorlama sunucuda, algoritma değişmeden).
document.addEventListener("DOMContentLoaded", () => {
    const rowsHost = document.getElementById("recsRows");
    if (!rowsHost || !window.SinePusulaUI) return;

    const UI = window.SinePusulaUI;
    const isAuthenticated = document.getElementById("mainNavbar")?.dataset.authenticated === "true";
    const statusEl = document.getElementById("recsStatus");
    const errorState = document.getElementById("recsErrorState");
    const emptyState = document.getElementById("recsEmptyState");
    const coldStart = document.getElementById("recsColdStart");
    const GUEST_KEY = "sinepusula_guest_watchlist";

    let itemsByKey = new Map();
    let moreLikeThis = new Set();
    const hiddenLocal = new Set(); // misafirin oturum içi "İlgilenmiyorum" seçimleri

    const keyOf = (item) => `${item.media_type}_${item.tmdb_id}`;

    function esc(str) {
        const d = document.createElement("div");
        d.textContent = str == null ? "" : String(str);
        return d.innerHTML;
    }

    const ICONS = {
        more: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 10v11H3V10h4zm2 11h8.3a2 2 0 0 0 2-1.6l1.4-7A2 2 0 0 0 18.7 10H14l.8-4.1a1.6 1.6 0 0 0-2.9-1.2L9 10v11z"/></svg>',
        not: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6z"/></svg>',
        why: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>',
    };

    // ------------------------------------------------------------------
    // Veri
    // ------------------------------------------------------------------
    function guestWatchlist() {
        try { return JSON.parse(sessionStorage.getItem(GUEST_KEY) || "[]"); } catch (_) { return []; }
    }

    function saveGuestWatchlist(list) {
        try { sessionStorage.setItem(GUEST_KEY, JSON.stringify(list)); } catch (_) { /* depolama kapalı */ }
        UI.updateNavCount({ total: list.length });
    }

    async function loadRows() {
        rowsHost.setAttribute("aria-busy", "true");
        errorState.hidden = true;
        statusEl.textContent = "Önerilerin hazırlanıyor…";
        try {
            const data = isAuthenticated
                ? await UI.api("/api/recommendations/rows")
                : await UI.api("/api/recommendations/rows", { method: "POST", body: { watchlist: guestWatchlist() } });
            render(data);
        } catch (err) {
            rowsHost.innerHTML = "";
            rowsHost.removeAttribute("aria-busy");
            document.getElementById("recsErrorText").textContent = err.message || "Bağlantını kontrol edip tekrar dene.";
            errorState.hidden = false;
            statusEl.textContent = "Öneriler yüklenemedi.";
        }
    }

    // ------------------------------------------------------------------
    // Çizim
    // ------------------------------------------------------------------
    function matchBadge(item, coldStartMode) {
        if (coldStartMode) return '<span class="rec-card__badge rec-card__badge--muted">Popüler</span>';
        const score = Number(item.match_score) || 0;
        const tone = score >= 85 ? " rec-card__badge--high" : "";
        return `<span class="rec-card__badge${tone}">%${score} uyumlu</span>`;
    }

    function cardHtml(item, coldStartMode) {
        const key = keyOf(item);
        const href = `/detail/${esc(item.media_type)}/${item.tmdb_id}`;
        const type = item.media_type === "tv" ? "Dizi" : "Film";
        const vote = item.vote_average ? `${Number(item.vote_average).toFixed(1)}` : "";
        const meta = [item.release_year, type, vote].filter(Boolean).map(esc).join(" · ");
        const more = moreLikeThis.has(key);
        return `
            <article class="rec-card" data-key="${esc(key)}">
                <a class="rec-card__poster" href="${href}" tabindex="-1" aria-hidden="true">
                    <img src="${esc(item.poster_path || "/static/img/no-poster.svg")}" alt="" loading="lazy"
                         onerror="this.onerror=null;this.src='/static/img/no-poster.svg';">
                    ${matchBadge(item, coldStartMode)}
                </a>
                <div class="rec-card__body">
                    <h3 class="rec-card__title"><a href="${href}">${esc(item.title)}</a></h3>
                    <p class="rec-card__meta">${meta}</p>
                    <p class="rec-card__reason">${esc(item.reason)}</p>
                    <div class="rec-card__actions">
                        <button type="button" class="rec-card__watch" data-act="watched">✓ Zaten izledim</button>
                        <div class="rec-card__icons">
                            <button type="button" class="rec-icon-btn" data-act="more" aria-pressed="${more}"
                                    aria-label="Daha fazla böyle: ${esc(item.title)}" title="Daha fazla böyle">${ICONS.more}</button>
                            <button type="button" class="rec-icon-btn" data-act="not"
                                    aria-label="İlgilenmiyorum: ${esc(item.title)}" title="İlgilenmiyorum">${ICONS.not}</button>
                            <button type="button" class="rec-icon-btn" data-act="why" aria-haspopup="dialog"
                                    aria-label="Neden önerildi: ${esc(item.title)}" title="Neden önerildi?">${ICONS.why}</button>
                        </div>
                    </div>
                    <div class="rec-card__rate"></div>
                </div>
            </article>`;
    }

    function rowHtml(row, idx, coldStartMode) {
        const titleId = `recsRowTitle${idx}`;
        const items = row.items.filter((i) => !hiddenLocal.has(keyOf(i)));
        if (!items.length) return "";
        return `
            <section class="smx-row" data-smx-row data-row-id="${esc(row.id)}" aria-labelledby="${titleId}">
                <div class="smx-row__head">
                    <div>
                        <h2 class="smx-row__title" id="${titleId}">${esc(row.title)}</h2>
                        ${row.subtitle ? `<p class="smx-row__subtitle">${esc(row.subtitle)}</p>` : ""}
                    </div>
                    <div class="smx-row__controls">
                        <button type="button" class="smx-row__nav smx-row__nav--prev" aria-label="${esc(row.title)}: önceki yapımlar">‹</button>
                        <button type="button" class="smx-row__nav smx-row__nav--next" aria-label="${esc(row.title)}: sonraki yapımlar">›</button>
                    </div>
                </div>
                <div class="smx-row__track" tabindex="0" role="list" aria-label="${esc(row.title)}, ok tuşlarıyla kaydır">
                    ${items.map((i) => `<div role="listitem" class="smx-row__cell">${cardHtml(i, coldStartMode)}</div>`).join("")}
                </div>
            </section>`;
    }

    function renderTaste(profile, count) {
        const taste = document.getElementById("recsTaste");
        const chips = document.getElementById("recsTasteChips");
        const lead = document.getElementById("recsLead");
        if (!taste || !chips) return;
        const genres = profile.favorite_genres || [];
        chips.innerHTML = genres.map((g) => `<li class="chip chip--static">${esc(g)}</li>`).join("")
            + (profile.preferred_format_label ? `<li class="chip chip--static chip--muted">${esc(profile.preferred_format_label)}</li>` : "");
        taste.hidden = !genres.length;
        if (lead && count) lead.innerHTML = `<span id="recsWatchlistCountText">${count}</span> izlediğin yapıma göre hazırlandı.`;
    }

    function render(data) {
        const rows = data.rows || [];
        itemsByKey = new Map();
        rows.forEach((r) => r.items.forEach((i) => itemsByKey.set(keyOf(i), i)));
        moreLikeThis = new Set(data.more_like_this_keys || []);

        coldStart.hidden = !data.is_cold_start;
        if (!data.is_cold_start) renderTaste(data.profile || {}, data.watchlist_count);
        else document.getElementById("recsTaste").hidden = true;

        rowsHost.innerHTML = rows.map((r, idx) => rowHtml(r, idx, data.is_cold_start)).join("");
        rowsHost.removeAttribute("aria-busy");
        emptyState.hidden = rows.some((r) => r.items.length);
        UI.initRows(rowsHost);

        const total = itemsByKey.size;
        statusEl.textContent = total
            ? `Önerilerin hazır: ${rows.length} satırda ${total} yapım.`
            : "Önerebileceğimiz yeni yapım kalmadı.";
    }

    // ------------------------------------------------------------------
    // Kart kaldırma / geri getirme (aynı yapım birden çok satırda olabilir)
    // ------------------------------------------------------------------
    function cardsFor(key) {
        return Array.from(rowsHost.querySelectorAll(`.rec-card[data-key="${CSS.escape(key)}"]`));
    }

    function hideCards(key) {
        cardsFor(key).forEach((card) => card.closest(".smx-row__cell").hidden = true);
        refreshRowNav();
    }

    function showCards(key) {
        cardsFor(key).forEach((card) => card.closest(".smx-row__cell").hidden = false);
        refreshRowNav();
    }

    function refreshRowNav() {
        // Kaydırma okları sayfa genişliğine göre yeniden hesaplansın
        window.dispatchEvent(new Event("resize"));
    }

    function focusNeighbour(card) {
        const cell = card.closest(".smx-row__cell");
        let next = cell.nextElementSibling;
        while (next && next.hidden) next = next.nextElementSibling;
        let prev = cell.previousElementSibling;
        while (prev && prev.hidden) prev = prev.previousElementSibling;
        const target = (next || prev)?.querySelector(".rec-card__title a")
            || cell.closest(".smx-row")?.querySelector(".smx-row__track");
        if (target) target.focus({ preventScroll: false });
    }

    // ------------------------------------------------------------------
    // Eylemler
    // ------------------------------------------------------------------
    async function onNotInterested(card, item) {
        const key = keyOf(item);
        focusNeighbour(card);
        hideCards(key);
        if (!isAuthenticated) {
            hiddenLocal.add(key);
            UI.toast(`"${item.title}" gizlendi. Giriş yaparsan bu tercih kalıcı olur.`, {
                actionLabel: "Geri al",
                onAction: () => { hiddenLocal.delete(key); showCards(key); },
            });
            return;
        }
        try {
            await UI.feedback(item, "not_interested");
            UI.toast(`"${item.title}" bir daha önerilmeyecek.`, {
                actionLabel: "Geri al",
                onAction: async () => {
                    showCards(key);
                    try { await UI.feedback(item, "not_interested", true); } catch (err) { hideCards(key); UI.handleError(err); }
                },
            });
        } catch (err) {
            showCards(key);
            UI.handleError(err);
        }
    }

    async function onMoreLikeThis(btn, item) {
        const key = keyOf(item);
        const on = btn.getAttribute("aria-pressed") !== "true";
        const setAll = (v) => cardsFor(key).forEach((c) => c.querySelector('[data-act="more"]').setAttribute("aria-pressed", String(v)));
        if (!isAuthenticated) {
            UI.toast("Bu tercihi kaydedebilmemiz için giriş yapman gerekiyor.", {
                actionLabel: "Giriş yap",
                onAction: () => { window.location.href = `/auth/login?next=${encodeURIComponent(location.pathname)}`; },
            });
            return;
        }
        setAll(on);
        try {
            await UI.feedback(item, "more_like_this", !on);
            if (on) {
                moreLikeThis.add(key);
                UI.toast(`"${item.title}" gibi yapımları öne çıkaracağız.`, {
                    variant: "success",
                    actionLabel: "Şimdi göster",
                    onAction: () => loadRows().then(() => {
                        const row = rowsHost.querySelector(`[data-row-id="more-${CSS.escape(item.media_type)}-${item.tmdb_id}"]`);
                        if (row) { row.scrollIntoView({ behavior: "smooth", block: "center" }); row.querySelector(".smx-row__track")?.focus({ preventScroll: true }); }
                    }),
                });
            } else {
                moreLikeThis.delete(key);
                UI.toast(`"${item.title}" için "Daha fazla böyle" kaldırıldı.`);
            }
        } catch (err) {
            setAll(!on);
            UI.handleError(err);
        }
    }

    async function onWatched(card, item) {
        const key = keyOf(item);
        const btn = card.querySelector('[data-act="watched"]');
        btn.disabled = true;
        btn.textContent = "✓ İzlendi";
        btn.classList.add("is-watched-confirmed");

        // Kart, puanlama şeridi kapanınca satırdan çıkar
        const finish = () => { if (card.isConnected) { focusNeighbour(card); hideCards(key); } };

        const undo = async () => {
            showCards(key);
            btn.disabled = false;
            btn.textContent = "✓ Zaten izledim";
            btn.classList.remove("is-watched-confirmed");
            try {
                if (isAuthenticated) {
                    await UI.unwatch(item);
                    await UI.feedback(item, "already_watched", true);
                } else {
                    saveGuestWatchlist(guestWatchlist().filter((w) => keyOf(w) !== key));
                }
            } catch (err) { UI.handleError(err); }
        };

        const saveRating = async (v) => {
            try {
                if (isAuthenticated) await UI.watch(item, v);
                else saveGuestWatchlist(guestWatchlist().map((w) => (keyOf(w) === key ? { ...w, user_rating: v } : w)));
                UI.toast(`Puanın kaydedildi: ${UI.ratingLabel(v)}`, { variant: "success", actionLabel: "Geri al", onAction: undo });
            } catch (err) { UI.handleError(err); }
        };

        try {
            if (isAuthenticated) {
                await UI.watch(item, null);
                await UI.feedback(item, "already_watched");
            } else {
                const list = guestWatchlist().filter((w) => keyOf(w) !== key);
                list.unshift({
                    tmdb_id: item.tmdb_id, media_type: item.media_type, title: item.title,
                    poster_path: item.poster_path, user_rating: null, genres: item.genres || [], keywords: item.keywords || [],
                });
                saveGuestWatchlist(list);
            }
        } catch (err) {
            btn.disabled = false;
            btn.textContent = "✓ Zaten izledim";
            btn.classList.remove("is-watched-confirmed");
            UI.handleError(err);
            return;
        }

        UI.toast(`"${item.title}" izlediklerine eklendi.`, { variant: "success", actionLabel: "Geri al", onAction: undo });
        UI.quickRate(card.querySelector(".rec-card__rate"), { title: item.title, onRate: saveRating, onClose: finish });
    }

    function onWhy(btn, item) {
        if (typeof window.SinePusulaOpenWhy !== "function") return;
        window.SinePusulaOpenWhy({
            dataset: {
                title: item.title,
                mediaType: item.media_type,
                poster: item.poster_path || "",
                matchScore: String(item.match_score ?? ""),
                why: item.why_recommended || item.reason || "",
                matchedGenres: JSON.stringify(item.matched_genres || []),
                matchedKeywords: JSON.stringify(item.matched_keywords || []),
                seedSources: JSON.stringify(item.seed_sources || []),
            },
        });
    }

    rowsHost.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-act]");
        if (!btn) return;
        const card = btn.closest(".rec-card");
        const item = itemsByKey.get(card?.dataset.key);
        if (!item) return;
        const act = btn.dataset.act;
        if (act === "not") onNotInterested(card, item);
        else if (act === "more") onMoreLikeThis(btn, item);
        else if (act === "watched") onWatched(card, item);
        else if (act === "why") onWhy(btn, item);
    });

    document.getElementById("recsRetryBtn")?.addEventListener("click", loadRows);

    loadRows();
});
