// Keşfet araması: yazdıkça açılan sonuç listesi (poster küçük resmi, ad, yıl + doğrudan "✓ İzledim")
// Sonuçları main.js'in 300 ms debounce'lu isteğinden "smx:search-results" olayıyla alır (tek istek).
document.addEventListener("DOMContentLoaded", () => {
    const input = document.getElementById("discoverSearchInput");
    const panel = document.getElementById("searchSuggest");
    if (!input || !panel || !window.SinePusulaUI) return;

    const UI = window.SinePusulaUI;
    const isAuthenticated = document.getElementById("mainNavbar")?.dataset.authenticated === "true";
    const MAX_RESULTS = 6;
    let lastQuery = "";
    let dismissed = false; // Esc ile kapatıldıysa yeni yazıya kadar odaklanınca yeniden açma

    function esc(str) {
        const d = document.createElement("div");
        d.textContent = str == null ? "" : String(str);
        return d.innerHTML;
    }

    function open() {
        panel.hidden = false;
        input.setAttribute("aria-expanded", "true");
    }

    function close() {
        panel.hidden = true;
        input.setAttribute("aria-expanded", "false");
        UI.closeQuickRate();
    }

    function renderLoading() {
        panel.innerHTML = `
            <p class="search-suggest__status">Aranıyor…</p>
            <ul class="search-suggest__list" aria-hidden="true">
                ${Array.from({ length: 3 }).map(() => `
                    <li class="search-suggest__row">
                        <span class="skeleton search-suggest__thumb"></span>
                        <span class="search-suggest__text">
                            <span class="skeleton skeleton-card__line"></span>
                            <span class="skeleton skeleton-card__line skeleton-card__line--short"></span>
                        </span>
                    </li>`).join("")}
            </ul>`;
        open();
    }

    function watchButtonHtml(item) {
        const watched = Boolean(item.in_watchlist);
        return `<button type="button" class="search-suggest__watch${watched ? " is-watched" : ""}"
                    data-tmdb-id="${item.tmdb_id}" data-media-type="${esc(item.media_type)}"
                    aria-pressed="${watched ? "true" : "false"}"
                    aria-label="${esc(item.title)}: ${watched ? "izlendi" : "izledim olarak işaretle"}">
                    ${watched ? "✓ İzlendi" : "✓ İzledim"}
                </button>`;
    }

    function render(q, items) {
        const top = items.slice(0, MAX_RESULTS);
        if (!top.length) {
            panel.innerHTML = `
                <div class="search-suggest__empty">
                    <p><strong>"${esc(q)}"</strong> için sonuç bulunamadı.</p>
                    <p class="text-muted">Yazımı kontrol et ya da farklı bir ad dene. Katalogda yoksa ekleyebilmemiz için talep gönderebilirsin.</p>
                    <button type="button" class="btn-secondary open-request-modal-btn" data-suggest-request>Film / dizi talep et</button>
                </div>`;
            open();
            const reqBtn = panel.querySelector("[data-suggest-request]");
            const legacy = document.getElementById("searchBarRequestBtn");
            if (reqBtn && legacy) reqBtn.addEventListener("click", () => { close(); legacy.click(); });
            return;
        }
        panel.innerHTML = `
            <p class="search-suggest__status">${items.length} sonuç${items.length > MAX_RESULTS ? ` · ilk ${MAX_RESULTS} gösteriliyor, tamamı aşağıda` : ""}</p>
            <ul class="search-suggest__list">
                ${top.map((item) => `
                    <li class="search-suggest__row" data-key="${esc(item.media_type)}_${item.tmdb_id}">
                        <a class="search-suggest__link" href="/detail/${esc(item.media_type)}/${item.tmdb_id}">
                            <img class="search-suggest__thumb" src="${esc(item.poster_path || "/static/img/no-poster.svg")}" alt=""
                                 loading="lazy" onerror="this.onerror=null;this.src='/static/img/no-poster.svg';">
                            <span class="search-suggest__text">
                                <span class="search-suggest__title">${esc(item.title)}</span>
                                <span class="search-suggest__meta">${esc(item.release_year || "")} · ${item.media_type === "tv" ? "Dizi" : "Film"}</span>
                            </span>
                        </a>
                        ${watchButtonHtml(item)}
                        <div class="search-suggest__rate"></div>
                    </li>`).join("")}
            </ul>`;
        panel._items = new Map(top.map((i) => [`${i.media_type}_${i.tmdb_id}`, i]));
        open();
    }

    document.addEventListener("smx:search-start", () => {
        if (input.value.trim().length >= 2) renderLoading();
    });

    document.addEventListener("smx:search-results", (e) => {
        const q = (e.detail.q || "").trim();
        lastQuery = q;
        if (q.length < 2) { close(); return; }
        if (document.activeElement !== input && !panel.contains(document.activeElement)) return;
        render(q, e.detail.items || []);
    });

    document.addEventListener("smx:search-error", (e) => {
        panel.innerHTML = `<p class="search-suggest__empty">${esc(e.detail.message || "Arama yapılamadı. Bağlantını kontrol edip tekrar dene.")}</p>`;
        open();
    });

    // Satırdaki "✓ İzledim"
    panel.addEventListener("click", async (e) => {
        const btn = e.target.closest(".search-suggest__watch");
        if (!btn || btn.dataset.busy) return;
        const row = btn.closest(".search-suggest__row");
        const item = panel._items?.get(row.dataset.key);
        if (!item) return;

        // Misafir: izleme listesi tarayıcı belleğinde tutulduğu için ızgaradaki kartın akışını kullan
        if (!isAuthenticated) {
            const card = document.querySelector(`.media-card[data-tmdb-id="${item.tmdb_id}"][data-media-type="${item.media_type}"] .card-watch-confirm-btn`);
            if (card) card.click();
            close();
            return;
        }

        const watched = btn.getAttribute("aria-pressed") === "true";
        const setBtn = (on) => {
            btn.classList.toggle("is-watched", on);
            btn.setAttribute("aria-pressed", on ? "true" : "false");
            btn.textContent = on ? "✓ İzlendi" : "✓ İzledim";
            item.in_watchlist = on;
        };
        btn.dataset.busy = "1";
        try {
            if (!watched) {
                setBtn(true);
                await UI.watch(item, null);
                UI.toast(`"${item.title}" izlendi olarak işaretlendi.`, {
                    variant: "success",
                    actionLabel: "Geri al",
                    onAction: async () => {
                        setBtn(false);
                        try { await UI.unwatch(item); } catch (err) { setBtn(true); UI.handleError(err); }
                    },
                });
                UI.quickRate(row.querySelector(".search-suggest__rate"), {
                    title: item.title,
                    onRate: async (v) => {
                        try {
                            await UI.watch(item, v);
                            UI.toast(`Puanın kaydedildi: ${UI.ratingLabel(v)}`, { variant: "success" });
                        } catch (err) { UI.handleError(err); }
                    },
                });
            } else {
                setBtn(false);
                await UI.unwatch(item);
                UI.toast(`"${item.title}" izlediklerinden çıkarıldı.`, {
                    actionLabel: "Geri al",
                    onAction: async () => {
                        setBtn(true);
                        try { await UI.watch(item, item.user_rating || null); } catch (err) { setBtn(false); UI.handleError(err); }
                    },
                });
            }
        } catch (err) {
            setBtn(watched);
            UI.handleError(err);
        } finally {
            delete btn.dataset.busy;
        }
    });

    // Klavye: ↓ ile listeye gir, ↑/↓ ile gez, Esc ile kapat
    function focusables() {
        return Array.from(panel.querySelectorAll(".search-suggest__link, .search-suggest__watch, .search-suggest__empty button"));
    }

    input.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown" && !panel.hidden) {
            const f = focusables();
            if (f.length) { e.preventDefault(); f[0].focus(); }
        } else if (e.key === "Escape") {
            dismissed = true;
            close();
        }
    });

    input.addEventListener("input", () => { dismissed = false; });

    panel.addEventListener("keydown", (e) => {
        const f = focusables();
        const idx = f.indexOf(document.activeElement);
        if (e.key === "ArrowDown") {
            e.preventDefault();
            (f[idx + 1] || f[f.length - 1])?.focus();
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            if (idx <= 0) input.focus(); else f[idx - 1].focus();
        } else if (e.key === "Escape") {
            e.preventDefault();
            dismissed = true;
            close();
            input.focus();
        }
    });

    input.addEventListener("focus", () => {
        if (!dismissed && input.value.trim().length >= 2 && panel.innerHTML.trim() && lastQuery === input.value.trim()) open();
    });

    document.addEventListener("click", (e) => {
        if (!panel.hidden && !panel.contains(e.target) && e.target !== input && !e.target.closest(".smx-toast")) close();
    });
});
