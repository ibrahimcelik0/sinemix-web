// SinePusula ortak arayüz yardımcıları (window.SinePusulaUI)
// - toast(): "Geri al" eylemli, ekran okuyucuya duyurulan bildirim
// - api(): Türkçe ve çözüm öneren hata mesajlarıyla fetch sarmalayıcısı
// - starRating(): yarım yıldız destekli 5 yıldız (1–10 puan ölçeğine birebir karşılık gelir)
// - quickRate(): "İzledim" sonrası atlanabilir hızlı puanlama şeridi
// - watch / unwatch / feedback: izleme listesi ve öneri geri bildirim çağrıları
(function () {
    "use strict";

    // ------------------------------------------------------------------
    // Toast
    // ------------------------------------------------------------------
    let toastTimer = null;

    function getToastHost() {
        let host = document.getElementById("smxToastHost");
        if (!host) {
            host = document.createElement("div");
            host.id = "smxToastHost";
            host.className = "smx-toast-host";
            host.setAttribute("role", "status");
            host.setAttribute("aria-live", "polite");
            document.body.appendChild(host);
        }
        return host;
    }

    /**
     * @param {string} message
     * @param {{actionLabel?: string, onAction?: Function, variant?: "success"|"error"|"info", duration?: number}} [opts]
     */
    function toast(message, opts = {}) {
        const host = getToastHost();
        host.innerHTML = "";
        const el = document.createElement("div");
        el.className = `smx-toast smx-toast--${opts.variant || "info"}`;

        const text = document.createElement("span");
        text.className = "smx-toast__text";
        text.textContent = message;
        el.appendChild(text);

        if (opts.onAction) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "smx-toast__action";
            btn.textContent = opts.actionLabel || "Geri al";
            btn.addEventListener("click", () => {
                clearTimeout(toastTimer);
                el.remove();
                opts.onAction();
            });
            el.appendChild(btn);
        }

        const close = document.createElement("button");
        close.type = "button";
        close.className = "smx-toast__close";
        close.setAttribute("aria-label", "Bildirimi kapat");
        close.textContent = "×";
        close.addEventListener("click", () => el.remove());
        el.appendChild(close);

        host.appendChild(el);
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.remove(), opts.duration || (opts.onAction ? 6000 : 3500));
        return el;
    }

    // ------------------------------------------------------------------
    // API
    // ------------------------------------------------------------------
    const ERROR_MESSAGES = {
        401: "Oturumun sona ermiş. Devam etmek için yeniden giriş yap.",
        403: "Bu işlem için yetkin yok. Farklı bir hesapla giriş yapmayı dene.",
        404: "Aradığın içerik bulunamadı. Sayfayı yenileyip tekrar dene.",
        429: "Çok hızlı işlem yaptın. Birkaç saniye bekleyip tekrar dene.",
        500: "Sunucuda bir sorun oluştu. Birazdan tekrar dene.",
    };

    class ApiError extends Error {
        constructor(message, status, data) {
            super(message);
            this.status = status;
            this.data = data;
        }
    }

    async function api(url, { method = "GET", body } = {}) {
        let res;
        try {
            res = await fetch(url, {
                method,
                headers: body ? { "Content-Type": "application/json" } : undefined,
                body: body ? JSON.stringify(body) : undefined,
                credentials: "same-origin",
            });
        } catch (err) {
            throw new ApiError("Bağlantı kurulamadı. İnternet bağlantını kontrol edip tekrar dene.", 0, null);
        }
        let data = null;
        try { data = await res.json(); } catch (_) { /* gövde JSON değil */ }
        if (!res.ok) {
            if (res.status === 401 && data && data.login_url) {
                throw new ApiError(ERROR_MESSAGES[401], 401, data);
            }
            const msg = (data && (data.message || data.error_message)) || ERROR_MESSAGES[res.status]
                || "Bir şeyler ters gitti. Sayfayı yenileyip tekrar dene.";
            throw new ApiError(msg, res.status, data);
        }
        return data || {};
    }

    function handleError(err) {
        const message = err && err.message ? err.message : "Bir şeyler ters gitti. Tekrar dene.";
        if (err && err.status === 401 && err.data && err.data.login_url) {
            toast(message, {
                variant: "error",
                actionLabel: "Giriş yap",
                onAction: () => { window.location.href = err.data.login_url; },
            });
            return;
        }
        toast(message, { variant: "error" });
    }

    // ------------------------------------------------------------------
    // İzleme listesi ve geri bildirim çağrıları
    // ------------------------------------------------------------------
    function updateNavCount(stats) {
        const badge = document.getElementById("navWatchlistBadge");
        if (badge && stats && typeof stats.total === "number") badge.textContent = String(stats.total);
    }

    async function watch(item, rating = null) {
        const payload = {
            tmdb_id: item.tmdb_id,
            media_type: item.media_type,
            title: item.title,
            poster_path: item.poster_path,
            user_rating: rating,
        };
        const data = await api("/api/watchlist", { method: "POST", body: payload });
        updateNavCount(data.stats);
        document.dispatchEvent(new CustomEvent("smx:watchlist-changed", { detail: { item, rating, action: "watch" } }));
        return data;
    }

    async function unwatch(item) {
        const data = await api(`/api/watchlist/${item.media_type}/${item.tmdb_id}`, { method: "DELETE" });
        updateNavCount(data.stats);
        document.dispatchEvent(new CustomEvent("smx:watchlist-changed", { detail: { item, action: "unwatch" } }));
        return data;
    }

    async function feedback(item, action, undo = false) {
        return api("/api/recommendations/feedback", {
            method: undo ? "DELETE" : "POST",
            body: { tmdb_id: item.tmdb_id, media_type: item.media_type, action },
        });
    }

    // ------------------------------------------------------------------
    // Yarım yıldız destekli 5 yıldız (değer 1–10 arası; 1 = yarım yıldız)
    // ------------------------------------------------------------------
    const STAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9z"/></svg>';

    function ratingLabel(v) {
        if (!v) return "Puan yok";
        const stars = v / 2;
        return `${stars.toLocaleString("tr-TR")} yıldız (${v}/10)`;
    }

    /**
     * @param {HTMLElement} host
     * @param {{value?: number|null, onChange?: (v:number)=>void, size?: "md"|"lg", label?: string}} opts
     */
    function starRating(host, opts = {}) {
        let value = opts.value || 0;
        let hover = 0;
        host.classList.add("smx-stars");
        if (opts.size === "lg") host.classList.add("smx-stars--lg");
        host.setAttribute("role", "slider");
        host.setAttribute("tabindex", "0");
        host.setAttribute("aria-label", opts.label || "Puanın");
        host.setAttribute("aria-valuemin", "0");
        host.setAttribute("aria-valuemax", "10");
        host.innerHTML = "";

        const stars = [];
        for (let i = 1; i <= 5; i++) {
            const s = document.createElement("span");
            s.className = "smx-star";
            s.dataset.index = String(i);
            s.innerHTML = `<span class="smx-star__bg">${STAR_SVG}</span><span class="smx-star__fill">${STAR_SVG}</span>`;
            host.appendChild(s);
            stars.push(s);
        }

        function render() {
            const shown = hover || value;
            stars.forEach((s, idx) => {
                const full = (idx + 1) * 2;
                const pct = shown >= full ? 100 : shown === full - 1 ? 50 : 0;
                s.style.setProperty("--fill", `${pct}%`);
            });
            host.setAttribute("aria-valuenow", String(value));
            host.setAttribute("aria-valuetext", ratingLabel(value));
            host.classList.toggle("is-previewing", !!hover);
        }

        function valueFromPointer(e) {
            const star = e.target.closest(".smx-star");
            if (!star) return 0;
            const rect = star.getBoundingClientRect();
            const half = (e.clientX - rect.left) < rect.width / 2;
            const idx = Number(star.dataset.index);
            return idx * 2 - (half ? 1 : 0);
        }

        function commit(v) {
            value = Math.max(1, Math.min(10, v));
            render();
            if (opts.onChange) opts.onChange(value);
        }

        host.addEventListener("pointermove", (e) => { hover = valueFromPointer(e); render(); });
        host.addEventListener("pointerleave", () => { hover = 0; render(); });
        host.addEventListener("click", (e) => { const v = valueFromPointer(e); if (v) commit(v); });
        host.addEventListener("keydown", (e) => {
            const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
            if (step) {
                e.preventDefault();
                value = Math.max(1, Math.min(10, (value || 0) + step));
                render();
            } else if (e.key === "Home") {
                e.preventDefault(); value = 1; render();
            } else if (e.key === "End") {
                e.preventDefault(); value = 10; render();
            } else if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                if (value) commit(value);
            }
        });

        render();
        return {
            get value() { return value; },
            set(v) { value = v || 0; render(); },
        };
    }

    // ------------------------------------------------------------------
    // "İzledim" sonrası atlanabilir hızlı puanlama şeridi
    // ------------------------------------------------------------------
    /**
     * Kartın içine (anchor) puanlama şeridi ekler. Seçim yapılırsa onRate(v) çağrılır.
     * Kullanıcı "Atla" derse ya da 8 sn işlem yapmazsa şerit kapanır; puan boş kalır.
     */
    function quickRate(anchor, { title, initial = null, onRate, onClose, extraAction } = {}) {
        closeQuickRate();
        const panel = document.createElement("div");
        panel.className = "smx-quickrate";
        panel.setAttribute("role", "group");
        panel.setAttribute("aria-label", `${title || "Yapım"} için puan ver`);
        panel.innerHTML = `
            <span class="smx-quickrate__label">Puan ver <span class="smx-quickrate__hint">(isteğe bağlı)</span></span>
            <div class="smx-quickrate__stars"></div>
            <div class="smx-quickrate__actions">
                ${extraAction ? `<button type="button" class="smx-quickrate__extra">${extraAction.label}</button>` : ""}
                <button type="button" class="smx-quickrate__skip">Atla</button>
            </div>`;
        anchor.appendChild(panel);
        if (extraAction) {
            panel.querySelector(".smx-quickrate__extra").addEventListener("click", () => {
                const current = rating.value || null;
                close();
                extraAction.onClick(current);
            });
        }

        let idleTimer = setTimeout(close, 8000);
        const resetIdle = () => { clearTimeout(idleTimer); idleTimer = setTimeout(close, 8000); };

        const rating = starRating(panel.querySelector(".smx-quickrate__stars"), {
            value: initial,
            label: `${title || "Yapım"} için puanın`,
            onChange: (v) => {
                clearTimeout(idleTimer);
                if (onRate) onRate(v);
                setTimeout(close, 450);
            },
        });
        panel.addEventListener("pointermove", resetIdle);
        panel.addEventListener("keydown", (e) => {
            resetIdle();
            if (e.key === "Escape") close();
        });
        panel.querySelector(".smx-quickrate__skip").addEventListener("click", close);
        panel.querySelector(".smx-stars").focus({ preventScroll: true });

        function close() {
            clearTimeout(idleTimer);
            if (panel.isConnected) panel.remove();
            if (onClose) onClose(rating.value);
        }
        panel._close = close;
        return { close };
    }

    function closeQuickRate() {
        document.querySelectorAll(".smx-quickrate").forEach((p) => (p._close ? p._close() : p.remove()));
    }

    // ------------------------------------------------------------------
    // Yatay kaydırmalı satırlar: ok düğmeleri + klavye
    // ------------------------------------------------------------------
    function initRows(root = document) {
        root.querySelectorAll("[data-smx-row]").forEach((row) => {
            if (row.dataset.smxRowReady) return;
            row.dataset.smxRowReady = "1";
            const track = row.querySelector(".smx-row__track");
            const prev = row.querySelector(".smx-row__nav--prev");
            const next = row.querySelector(".smx-row__nav--next");
            if (!track) return;
            const scrollByPage = (dir) => track.scrollBy({ left: dir * track.clientWidth * 0.85, behavior: "smooth" });
            prev && prev.addEventListener("click", () => scrollByPage(-1));
            next && next.addEventListener("click", () => scrollByPage(1));
            const sync = () => {
                if (prev) prev.disabled = track.scrollLeft <= 4;
                if (next) next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
            };
            track.addEventListener("scroll", sync, { passive: true });
            window.addEventListener("resize", sync);
            sync();
            track.addEventListener("keydown", (e) => {
                if (e.target !== track) return;
                if (e.key === "ArrowRight") { e.preventDefault(); scrollByPage(1); }
                if (e.key === "ArrowLeft") { e.preventDefault(); scrollByPage(-1); }
            });
        });
    }

    document.addEventListener("DOMContentLoaded", () => initRows());

    window.SinePusulaUI = {
        toast, api, handleError, ApiError,
        watch, unwatch, feedback, updateNavCount,
        starRating, ratingLabel, quickRate, closeQuickRate, initRows,
    };
})();
