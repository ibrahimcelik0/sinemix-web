// SinePusula - Klasik Posterli Kart (Grid) + Seçilebilir Çubuk (Bar) Görünümü,
// Sayfa Başına 20 Yapım Numaralı Sayfalama ve Film/Dizi Talep Sistemi
document.addEventListener("DOMContentLoaded", () => {
    const mainNavbar = document.getElementById("mainNavbar");
    const isAuthenticated = mainNavbar?.dataset.authenticated === "true";

    const toastEl = document.getElementById("toastNotification");
    const navWatchlistBadge = document.getElementById("navWatchlistBadge");
    const searchClearBtn = document.getElementById("searchClearBtn");
    const clearWatchlistBtn = document.getElementById("clearWatchlistBtn");

    // Misafir Modu: Yalnızca o anki sayfa yaşam döngüsünde (JS belleğinde) tutulur
    let guestWatchlist = [];

    let toastTimer = null;
    function showToast(message, opts) {
        if (window.SinePusulaUI) {
            window.SinePusulaUI.toast(message, opts || {});
            return;
        }
        if (!toastEl) return;
        toastEl.textContent = message;
        toastEl.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            toastEl.hidden = true;
        }, 3200);
    }

    function updateCounters(newCount) {
        if (navWatchlistBadge && typeof newCount === "number") {
            navWatchlistBadge.textContent = String(newCount);
        }
        if (clearWatchlistBtn && typeof newCount === "number") {
            clearWatchlistBtn.hidden = newCount === 0;
        }
    }

    function escapeHtml(str) {
        const d = document.createElement("div");
        d.textContent = str || "";
        return d.innerHTML;
    }

    // -------------------------------------------------------------------------
    // Kart "İzledim" durumu yardımcıları (partials/card_actions.html ile aynı yapı)
    // -------------------------------------------------------------------------
    function starsValue(rating) {
        return (Number(rating) / 2).toLocaleString("tr-TR");
    }

    function starsText(rating) {
        return rating ? `★ ${starsValue(rating)}` : "☆ Puan ver";
    }

    function ribbonText(rating) {
        return `✓ İzlendi${rating ? ` · ★ ${starsValue(rating)}` : ""}`;
    }

    function cardActionsHtml(item, watched, rating) {
        const t = escapeHtml(item.title || "");
        return `
            <div class="card-actions">
                <button type="button" class="card-watch-confirm-btn${watched ? " is-watched-confirmed" : ""}"
                        aria-pressed="${watched ? "true" : "false"}"
                        aria-label="${t}: ${watched ? "izlendi, işareti kaldırmak için tıkla" : "izledim olarak işaretle"}">
                    ${watched ? "✓ İzlendi" : "✓ İzledim"}
                </button>
                <button type="button" class="card-rate-btn" ${watched ? "" : "hidden"}
                        aria-label="${t} için puanını ${rating ? "değiştir" : "ver"}">${starsText(rating)}</button>
            </div>
            <div class="card-quickrate-anchor"></div>`;
    }

    function setCardWatchedState(card, watched, rating) {
        const r = watched && rating ? Number(rating) : null;
        const title = card.dataset.title || "";
        card.classList.toggle("is-in-watchlist", watched);
        card.dataset.inWatchlist = watched ? "true" : "false";
        card.dataset.userRating = r ? String(r) : "";

        const ribbon = card.querySelector(".watched-ribbon");
        if (ribbon) {
            ribbon.hidden = !watched;
            ribbon.textContent = ribbonText(r);
        }
        const btn = card.querySelector(".card-watch-confirm-btn");
        if (btn) {
            btn.classList.toggle("is-watched-confirmed", watched);
            btn.setAttribute("aria-pressed", watched ? "true" : "false");
            btn.setAttribute("aria-label", `${title}: ${watched ? "izlendi, işareti kaldırmak için tıkla" : "izledim olarak işaretle"}`);
            btn.textContent = watched ? "✓ İzlendi" : "✓ İzledim";
        }
        const rateBtn = card.querySelector(".card-rate-btn");
        if (rateBtn) {
            rateBtn.hidden = !watched;
            rateBtn.textContent = starsText(r);
            rateBtn.setAttribute("aria-label", `${title} için puanını ${r ? "değiştir" : "ver"}`);
        }
    }

    function getDefaultTodayDate2026() {
        const now = new Date();
        let y = now.getFullYear();
        if (y < 2020 || y > 2026) y = 2026;
        const m = String(now.getMonth() + 1).padStart(2, "0");
        const d = String(now.getDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
    }

    const TR_MONTHS_CLIENT = [
        "", "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
        "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
    ];

    function formatTurkishDateRangeClient(startRaw, endRaw) {
        const fallback = getDefaultTodayDate2026();
        let s = (startRaw || fallback).trim();
        let e = (endRaw || s).trim();
        if (e < s) {
            const tmp = s;
            s = e;
            e = tmp;
        }
        const sp = s.split("-");
        const ep = e.split("-");
        if (sp.length < 3 || ep.length < 3) return s;

        const sy = parseInt(sp[0], 10);
        const sm = parseInt(sp[1], 10);
        const sd = parseInt(sp[2], 10);
        const ey = parseInt(ep[0], 10);
        const em = parseInt(ep[1], 10);
        const ed = parseInt(ep[2], 10);

        const sMonth = TR_MONTHS_CLIENT[sm] || "";
        const eMonth = TR_MONTHS_CLIENT[em] || "";

        if (s === e) return `${sd} ${sMonth} ${sy}`;
        if (sy === ey && sm === em) return `${sd}–${ed} ${sMonth} ${sy}`;
        if (sy === ey) return `${sd} ${sMonth} – ${ed} ${eMonth} ${sy}`;
        return `${sd} ${sMonth} ${sy} – ${ed} ${eMonth} ${ey}`;
    }

    // =========================================================================
    // 1. Transparan (Glassmorphism) "Neden Önerildi?" Modal Yönetimi
    // =========================================================================
    const whyModal = document.getElementById("whyRecommendedModal");
    const closeWhyModalBtn = document.getElementById("closeWhyModalBtn");
    const whyModalPoster = document.getElementById("whyModalPoster");
    const whyModalTypeBadge = document.getElementById("whyModalTypeBadge");
    const whyModalScoreBadge = document.getElementById("whyModalScoreBadge");
    const whyModalTitle = document.getElementById("whyModalTitle");
    const whyModalSummary = document.getElementById("whyModalSummary");
    const whyModalSourcesSection = document.getElementById("whyModalSourcesSection");
    const whyModalSourcesList = document.getElementById("whyModalSourcesList");
    const whyModalGenresSection = document.getElementById("whyModalGenresSection");
    const whyModalGenresList = document.getElementById("whyModalGenresList");
    const whyModalKeywordsSection = document.getElementById("whyModalKeywordsSection");
    const whyModalKeywordsList = document.getElementById("whyModalKeywordsList");

    function openWhyRecommendedModal(card) {
        if (!whyModal || !card) return;

        const title = card.dataset.title || "";
        const mediaType = card.dataset.mediaType || "movie";
        const poster = card.dataset.poster || "";
        const matchScore = card.dataset.matchScore || "90";
        const whySummary = card.dataset.why || "";

        let matchedGenres = [];
        let matchedKeywords = [];
        let seedSources = [];

        try {
            matchedGenres = JSON.parse(card.dataset.matchedGenres || "[]");
        } catch (_) {}
        try {
            matchedKeywords = JSON.parse(card.dataset.matchedKeywords || "[]");
        } catch (_) {}
        try {
            seedSources = JSON.parse(card.dataset.seedSources || "[]");
        } catch (_) {}

        if (whyModalPoster) {
            whyModalPoster.src = poster;
            whyModalPoster.alt = title;
        }
        if (whyModalTypeBadge) {
            whyModalTypeBadge.textContent = mediaType === "tv" ? "DİZİ" : "FİLM";
            whyModalTypeBadge.className = `media-badge-type ${mediaType}`;
        }
        if (whyModalScoreBadge) {
            whyModalScoreBadge.textContent = `%${matchScore} Eşleşme Skoru`;
        }
        if (whyModalTitle) {
            whyModalTitle.textContent = title;
        }
        if (whyModalSummary) {
            whyModalSummary.textContent = whySummary;
        }

        if (whyModalSourcesList && whyModalSourcesSection) {
            whyModalSourcesList.innerHTML = "";
            whyModalSourcesSection.hidden = false;
            if (seedSources.length > 0) {
                seedSources.forEach((src) => {
                    const pill = document.createElement("span");
                    pill.className = "modal-reason-pill source-pill";
                    pill.textContent = `${src.title} (${src.rating}/10 puan verdin)`;
                    whyModalSourcesList.appendChild(pill);
                });
            } else {
                const pill = document.createElement("span");
                pill.className = "modal-reason-pill source-pill";
                pill.textContent = "İzleme listendeki yüksek puan profilin";
                whyModalSourcesList.appendChild(pill);
            }
        }

        if (whyModalGenresList && whyModalGenresSection) {
            whyModalGenresList.innerHTML = "";
            if (matchedGenres.length > 0) {
                whyModalGenresSection.hidden = false;
                matchedGenres.forEach((g) => {
                    const pill = document.createElement("span");
                    pill.className = "modal-reason-pill genre-pill";
                    pill.textContent = `✓ ${g}`;
                    whyModalGenresList.appendChild(pill);
                });
            } else {
                whyModalGenresSection.hidden = true;
            }
        }

        if (whyModalKeywordsList && whyModalKeywordsSection) {
            whyModalKeywordsList.innerHTML = "";
            if (matchedKeywords.length > 0) {
                whyModalKeywordsSection.hidden = false;
                matchedKeywords.forEach((kw) => {
                    const pill = document.createElement("span");
                    pill.className = "modal-reason-pill kw-pill-tag";
                    pill.textContent = `#${kw}`;
                    whyModalKeywordsList.appendChild(pill);
                });
            } else {
                whyModalKeywordsSection.hidden = true;
            }
        }

        whyModal._returnFocus = document.activeElement;
        whyModal.hidden = false;
        if (closeWhyModalBtn) closeWhyModalBtn.focus();
    }

    function closeWhyRecommendedModal() {
        if (!whyModal || whyModal.hidden) return;
        whyModal.hidden = true;
        const back = whyModal._returnFocus;
        if (back && back.isConnected) back.focus();
    }

    // Satırlı öneri ekranı (recs.js) aynı modalı kullanır
    window.SinePusulaOpenWhy = openWhyRecommendedModal;

    if (closeWhyModalBtn) closeWhyModalBtn.addEventListener("click", closeWhyRecommendedModal);
    if (whyModal) {
        whyModal.addEventListener("click", (event) => {
            if (event.target === whyModal) closeWhyRecommendedModal();
        });
    }

    // =========================================================================
    // 1.B Düzenli "İzledim" Onay Ekranı (1–5 Puan + Yalnızca Filmler İçin Tarih)
    // =========================================================================
    const watchDateModal = document.getElementById("movieWatchDateModal");
    const closeWatchDateModalBtn = document.getElementById("closeWatchDateModalBtn");
    const watchDateCancelBtn = document.getElementById("watchDateCancelBtn");
    const watchDateRemoveBtn = document.getElementById("watchDateRemoveBtn");
    const watchDateModalPoster = document.getElementById("watchDateModalPoster");
    const watchDateModalKicker = document.getElementById("watchDateModalKicker");
    const watchDateModalTitle = document.getElementById("watchDateModalTitle");
    const watchDateModalRatingPill = document.getElementById("watchDateModalRatingPill");
    const watchDateStarGrid = document.getElementById("watchDateStarGrid");
    const watchDateStarMeaning = document.getElementById("watchDateStarMeaning");
    const watchDateDateSection = document.getElementById("watchDateDateSection");
    const watchDatePickerStep = document.getElementById("watchDatePickerStep");
    const watchDateChooseYesBtn = document.getElementById("watchDateChooseYesBtn");
    const watchDateChooseNoBtn = document.getElementById("watchDateChooseNoBtn");
    const watchDateModalStartInput = document.getElementById("watchDateModalStartInput");
    const watchDateModalPreviewText = document.getElementById("watchDateModalPreviewText");
    const watchDateConfirmSaveBtn = document.getElementById("watchDateConfirmSaveBtn");

    let activeWatchDateResolver = null;
    let modalWantsDate = false;
    let modalIsMovie = true;
    let modalInWatchlist = false;
    let modalSelectedStar = 0;

    function formatFiveScaleFromTen(rating10) {
        const val = Number(rating10) || 0;
        if (!val) return "";
        const five = Math.round((val / 2) * 10) / 10;
        return Number.isInteger(five) ? String(five) : String(five);
    }

    function updateWatchDateModalPreview() {
        if (!watchDateModalPreviewText) return;
        const dVal = (watchDateModalStartInput?.value || getDefaultTodayDate2026()).trim();
        watchDateModalPreviewText.textContent = formatTurkishDateRangeClient(dVal, dVal);
    }

    const STAR_LABELS = {
        1: "1 / 5 — Beğenmedim",
        2: "2 / 5 — İdare Eder",
        3: "3 / 5 — İyi",
        4: "4 / 5 — Çok İyi",
        5: "5 / 5 — Başyapıt",
    };

    function renderWatchDateStars(previewStar = 0) {
        const activeStar = previewStar || modalSelectedStar;
        if (watchDateStarGrid) {
            watchDateStarGrid.querySelectorAll(".wd-star-btn").forEach((btn) => {
                const s = parseInt(btn.dataset.star || "0", 10);
                const filled = s <= modalSelectedStar;
                const hovered = previewStar > 0 && s <= previewStar;
                btn.classList.toggle("is-filled", previewStar === 0 && filled);
                btn.classList.toggle("is-hovered", hovered);
                btn.setAttribute("aria-pressed", String(s === modalSelectedStar));
            });
        }
        if (watchDateStarMeaning) {
            watchDateStarMeaning.textContent = activeStar ? STAR_LABELS[activeStar] : "Yıldız seç";
            watchDateStarMeaning.classList.toggle("has-value", Boolean(activeStar));
        }
    }

    function setWatchDateModalStar(star) {
        const num = parseInt(String(star || 0), 10);
        modalSelectedStar = num >= 1 && num <= 5 ? num : 0;
        renderWatchDateStars(0);
        if (watchDateModalRatingPill) {
            watchDateModalRatingPill.textContent = modalSelectedStar
                ? `${modalSelectedStar} / 5 Yıldız`
                : "Puan seçilmedi";
        }
    }

    function setWatchDateModalMode(wantsDate) {
        modalWantsDate = Boolean(modalIsMovie && wantsDate);
        if (watchDateChooseNoBtn) {
            watchDateChooseNoBtn.classList.toggle("is-selected", !modalWantsDate);
            watchDateChooseNoBtn.setAttribute("aria-pressed", String(!modalWantsDate));
        }
        if (watchDateChooseYesBtn) {
            watchDateChooseYesBtn.classList.toggle("is-selected", modalWantsDate);
            watchDateChooseYesBtn.setAttribute("aria-pressed", String(modalWantsDate));
        }
        if (watchDatePickerStep) {
            watchDatePickerStep.hidden = !modalWantsDate;
        }
        if (watchDateConfirmSaveBtn) {
            if (modalInWatchlist) {
                watchDateConfirmSaveBtn.textContent = modalWantsDate ? "Tarihle Güncelle" : "Güncelle";
            } else {
                watchDateConfirmSaveBtn.textContent = modalWantsDate ? "Tarihle Ekle" : "Listeye Ekle";
            }
        }
        if (modalWantsDate) {
            updateWatchDateModalPreview();
        }
    }

    function finishWatchDateModal(result) {
        if (watchDateModal) watchDateModal.hidden = true;
        if (activeWatchDateResolver) {
            const resolver = activeWatchDateResolver;
            activeWatchDateResolver = null;
            resolver(result);
        }
    }

    function promptMovieWatchDate({
        title,
        posterPath,
        rating = 0,
        mediaType = "movie",
        inWatchlist = false,
        existingStart = "",
        existingEnd = "",
    }) {
        if (!watchDateModal) {
            const fallbackStar = rating ? Math.max(1, Math.min(5, Math.round(Number(rating) / 2))) : 4;
            return Promise.resolve({
                cancelled: false,
                removeRequested: false,
                starRating: fallbackStar,
                rating10: fallbackStar * 2,
                hasWatchedDate: false,
                startDate: "",
                endDate: "",
            });
        }

        if (activeWatchDateResolver) {
            finishWatchDateModal({
                cancelled: true,
                removeRequested: false,
                starRating: 0,
                rating10: 0,
                hasWatchedDate: false,
                startDate: "",
                endDate: "",
            });
        }

        modalIsMovie = mediaType !== "tv";
        modalInWatchlist = Boolean(inWatchlist);
        const defaultToday = getDefaultTodayDate2026();
        const hasExisting = Boolean(modalIsMovie && existingStart);
        const initDate = (existingStart || existingEnd || defaultToday).trim();

        const parsedRating = Number(rating);
        const initStar = Number.isFinite(parsedRating) && parsedRating > 0
            ? Math.max(1, Math.min(5, Math.round(parsedRating / 2)))
            : 0;

        if (watchDateModalPoster) {
            watchDateModalPoster.src = posterPath || "/static/img/no-poster.svg";
            watchDateModalPoster.alt = title || "";
        }
        if (watchDateModalKicker) {
            const typeLabel = modalIsMovie ? "FİLM" : "DİZİ";
            watchDateModalKicker.textContent = modalInWatchlist
                ? `${typeLabel} • İZLEDİM`
                : `${typeLabel} • LİSTEYE EKLE`;
        }
        if (watchDateModalTitle) {
            watchDateModalTitle.textContent = title || (modalIsMovie ? "Film" : "Dizi");
        }
        if (watchDateDateSection) {
            watchDateDateSection.hidden = !modalIsMovie;
        }
        if (watchDateRemoveBtn) {
            watchDateRemoveBtn.hidden = !modalInWatchlist;
        }
        if (watchDateModalStartInput) watchDateModalStartInput.value = initDate;
        updateWatchDateModalPreview();

        setWatchDateModalStar(initStar);
        setWatchDateModalMode(hasExisting);
        watchDateModal.hidden = false;

        return new Promise((resolve) => {
            activeWatchDateResolver = resolve;
        });
    }

    if (watchDateStarGrid) {
        watchDateStarGrid.querySelectorAll(".wd-star-btn").forEach((btn) => {
            const s = parseInt(btn.dataset.star || "0", 10);
            btn.addEventListener("mouseenter", () => renderWatchDateStars(s));
            btn.addEventListener("focus", () => renderWatchDateStars(s));
            btn.addEventListener("click", () => setWatchDateModalStar(s));
        });
        watchDateStarGrid.addEventListener("mouseleave", () => renderWatchDateStars(0));
        watchDateStarGrid.addEventListener("focusout", (e) => {
            if (!watchDateStarGrid.contains(e.relatedTarget)) renderWatchDateStars(0);
        });
    }

    if (watchDateChooseYesBtn) {
        watchDateChooseYesBtn.addEventListener("click", () => {
            setWatchDateModalMode(true);
            watchDateModalStartInput?.focus();
        });
    }

    if (watchDateChooseNoBtn) {
        watchDateChooseNoBtn.addEventListener("click", () => {
            setWatchDateModalMode(false);
        });
    }

    if (watchDateConfirmSaveBtn) {
        watchDateConfirmSaveBtn.addEventListener("click", () => {
            if (!modalSelectedStar) {
                if (watchDateStarGrid) {
                    watchDateStarGrid.classList.remove("needs-rating-pulse");
                    void watchDateStarGrid.offsetWidth;
                    watchDateStarGrid.classList.add("needs-rating-pulse");
                }
                showToast("Lütfen 1 ile 5 arasında bir puan seçin.");
                return;
            }

            const rating10 = modalSelectedStar * 2;
            if (!modalIsMovie || !modalWantsDate) {
                finishWatchDateModal({
                    cancelled: false,
                    starRating: modalSelectedStar,
                    rating10,
                    hasWatchedDate: false,
                    startDate: "",
                    endDate: "",
                });
                return;
            }
            const chosenDate = (watchDateModalStartInput?.value || getDefaultTodayDate2026()).trim();
            finishWatchDateModal({
                cancelled: false,
                starRating: modalSelectedStar,
                rating10,
                hasWatchedDate: true,
                startDate: chosenDate,
                endDate: chosenDate,
            });
        });
    }

    if (watchDateModalStartInput) {
        watchDateModalStartInput.addEventListener("change", updateWatchDateModalPreview);
    }

    if (closeWatchDateModalBtn) {
        closeWatchDateModalBtn.addEventListener("click", () => {
            finishWatchDateModal({ cancelled: true, starRating: 0, rating10: 0, hasWatchedDate: false, startDate: "", endDate: "" });
        });
    }

    if (watchDateCancelBtn) {
        watchDateCancelBtn.addEventListener("click", () => {
            finishWatchDateModal({ cancelled: true, removeRequested: false, starRating: 0, rating10: 0, hasWatchedDate: false, startDate: "", endDate: "" });
        });
    }

    if (watchDateRemoveBtn) {
        watchDateRemoveBtn.addEventListener("click", () => {
            finishWatchDateModal({ cancelled: false, removeRequested: true, starRating: 0, rating10: 0, hasWatchedDate: false, startDate: "", endDate: "" });
        });
    }

    if (watchDateModal) {
        watchDateModal.addEventListener("click", (event) => {
            if (event.target === watchDateModal) {
                finishWatchDateModal({ cancelled: true, starRating: 0, rating10: 0, hasWatchedDate: false, startDate: "", endDate: "" });
            }
        });
    }

    // =========================================================================
    // 1.C Listeden Çıkarma Onay Ekranı ("Çıkartmak istediğine emin misin?")
    // =========================================================================
    const removeConfirmModal = document.getElementById("removeWatchlistConfirmModal");
    const closeRemoveConfirmModalBtn = document.getElementById("closeRemoveConfirmModalBtn");
    const removeConfirmMessage = document.getElementById("removeConfirmMessage");
    const removeConfirmCancelBtn = document.getElementById("removeConfirmCancelBtn");
    const removeConfirmApproveBtn = document.getElementById("removeConfirmApproveBtn");

    let activeRemoveConfirmResolver = null;

    function finishRemoveConfirmModal(confirmed) {
        if (removeConfirmModal) removeConfirmModal.hidden = true;
        if (activeRemoveConfirmResolver) {
            const resolver = activeRemoveConfirmResolver;
            activeRemoveConfirmResolver = null;
            resolver(Boolean(confirmed));
        }
    }

    function confirmRemoveFromWatchlist(itemTitle) {
        if (!removeConfirmModal) {
            return Promise.resolve(window.confirm(`"${itemTitle}" yapımını izleme listenden çıkarmak istediğine emin misin?`));
        }
        if (activeRemoveConfirmResolver) {
            finishRemoveConfirmModal(false);
        }
        if (removeConfirmMessage) {
            const cleanTitle = (itemTitle || "Bu yapım").trim();
            removeConfirmMessage.textContent = `"${cleanTitle}" yapımını izleme listenden çıkarmak istediğine emin misin?`;
        }
        removeConfirmModal.hidden = false;
        removeConfirmCancelBtn?.focus();

        return new Promise((resolve) => {
            activeRemoveConfirmResolver = resolve;
        });
    }

    if (removeConfirmApproveBtn) {
        removeConfirmApproveBtn.addEventListener("click", () => finishRemoveConfirmModal(true));
    }
    if (removeConfirmCancelBtn) {
        removeConfirmCancelBtn.addEventListener("click", () => finishRemoveConfirmModal(false));
    }
    if (closeRemoveConfirmModalBtn) {
        closeRemoveConfirmModalBtn.addEventListener("click", () => finishRemoveConfirmModal(false));
    }
    if (removeConfirmModal) {
        removeConfirmModal.addEventListener("click", (event) => {
            if (event.target === removeConfirmModal) finishRemoveConfirmModal(false);
        });
    }

    // =========================================================================
    // 2. Görünüm Seçici: Klasik Posterli Kart (Grid) vs. Seçilebilir Çubuk (Bar)
    // =========================================================================
    const viewModeSwitcher = document.getElementById("viewModeSwitcher");
    const activeGrid =
        document.getElementById("discoverGrid") ||
        document.getElementById("watchlistGrid") ||
        document.getElementById("recommendationsGrid");
    const liveRecsGrid = document.getElementById("liveRecommendationsGrid");

    let currentViewMode = "grid"; // Varsayılan: Klasik Posterli Kart (Grid)

    function applyViewMode(mode) {
        currentViewMode = mode === "bar" ? "bar" : "grid";
        [activeGrid, liveRecsGrid].forEach((grid) => {
            if (!grid) return;
            grid.classList.toggle("view-grid", currentViewMode === "grid");
            grid.classList.toggle("view-bar", currentViewMode === "bar");
        });

        if (viewModeSwitcher) {
            viewModeSwitcher.querySelectorAll(".view-mode-btn").forEach((btn) => {
                btn.classList.toggle("active", btn.dataset.viewMode === currentViewMode);
            });
        }
    }

    if (viewModeSwitcher) {
        viewModeSwitcher.querySelectorAll(".view-mode-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
                applyViewMode(btn.dataset.viewMode || "grid");
            });
        });
    }

    // =========================================================================
    // 3. Misafir Modu Bellek İçi Öneri Hesaplama ve Kart Çizimi
    // =========================================================================
    function syncGuestWatchlistSessionStorage() {
        try {
            sessionStorage.setItem("sinepusula_guest_watchlist", JSON.stringify(guestWatchlist));
        } catch (_) {}
    }

    function upsertGuestWatchlistItem(itemObj) {
        const idx = guestWatchlist.findIndex(
            (x) => Number(x.tmdb_id) === Number(itemObj.tmdb_id) && x.media_type === itemObj.media_type
        );
        if (idx >= 0) {
            guestWatchlist[idx] = { ...guestWatchlist[idx], ...itemObj };
        } else {
            guestWatchlist.unshift(itemObj);
        }
        syncGuestWatchlistSessionStorage();
        updateCounters(guestWatchlist.length);
    }

    function syncDiscoverCardsWithGuestWatchlist() {
        if (isAuthenticated) return;
        const lookup = new Map(
            guestWatchlist.map((i) => [`${i.media_type}_${i.tmdb_id}`, i.user_rating ? Number(i.user_rating) : null])
        );

        document.querySelectorAll(".media-card").forEach((card) => {
            const key = `${card.dataset.mediaType || "movie"}_${card.dataset.tmdbId}`;
            if (lookup.has(key)) {
                setCardWatchedState(card, true, lookup.get(key) || null);
            } else {
                setCardWatchedState(card, false, null);
            }
        });
    }

    function buildRecommendationCardElement(item) {
        const article = document.createElement("article");
        article.className = "media-card recommendation-card";
        article.dataset.tmdbId = String(item.tmdb_id);
        article.dataset.mediaType = item.media_type;
        article.dataset.title = item.title;
        article.dataset.year = String(item.release_year || "");
        article.dataset.poster = item.poster_path;
        article.dataset.matchScore = String(item.match_score);
        article.dataset.why = item.why_recommended || "";
        article.dataset.genres = JSON.stringify(item.genres || []);
        article.dataset.matchedGenres = JSON.stringify(item.matched_genres || []);
        article.dataset.keywords = JSON.stringify(item.keywords || []);
        article.dataset.matchedKeywords = JSON.stringify(item.matched_keywords || []);
        article.dataset.seedSources = JSON.stringify(item.seed_sources || []);

        const matchedSet = new Set(item.matched_genres || []);
        const genreTagsHtml = (item.genres || [])
            .slice(0, 2)
            .map((g) => `<span class="genre-tag ${matchedSet.has(g) ? "matched" : ""}">${escapeHtml(g)}</span>`)
            .join("");

        const badgeTone = item.match_score >= 85 ? "high-match" : item.match_score >= 70 ? "mid-match" : "";
        const badgeText = item.match_badge_text || `%${item.match_score} Uyum`;

        article.innerHTML = `
            <div class="media-poster-wrap">
                <span class="media-badge-type ${escapeHtml(item.media_type)}">
                    ${item.media_type === "tv" ? "DİZİ" : "FİLM"}
                </span>
                <div class="match-score-badge ${badgeTone}">
                    ${escapeHtml(badgeText)}
                </div>
                <div class="watched-ribbon" hidden>${ribbonText(null)}</div>
                <a href="/detail/${escapeHtml(item.media_type)}/${item.tmdb_id}" class="poster-link">
                    <img src="${escapeHtml(item.poster_path || '/static/img/no-poster.svg')}" alt="${escapeHtml(item.title)}" loading="lazy" onerror="this.onerror=null;this.src='/static/img/no-poster.svg';">
                </a>
            </div>
            <div class="media-card-body">
                <div class="media-meta-row">
                    <span class="tmdb-score">${escapeHtml(String(item.vote_average))}</span>
                    <span class="card-year-inline">${escapeHtml(String(item.release_year || ""))}</span>
                    <div class="genre-tags">${genreTagsHtml}</div>
                </div>
                <h3 class="media-title">
                    <a href="/detail/${escapeHtml(item.media_type)}/${item.tmdb_id}">${escapeHtml(item.title)}</a>
                </h3>
                <p class="media-overview">${escapeHtml(item.overview || "")}</p>
                <button type="button" class="why-modal-trigger-btn" aria-haspopup="dialog">
                    <span class="sparkle-icon"></span>
                    <span>Neden Önerildi?</span>
                    <span class="why-score-pill">%${item.match_score} Uyum</span>
                </button>
                ${cardActionsHtml(item, false, null)}
            </div>
        `;
        article.dataset.inWatchlist = "false";
        article.dataset.userRating = "";
        return article;
    }

    function applyRecommendationsPagePayload(data) {
        const recs = data.recommendations || [];
        const profile = data.profile || {};
        const watchlistEmpty = Boolean(data.watchlist_empty);

        const recsGrid = document.getElementById("recommendationsGrid");
        const recsEmptyBox = document.getElementById("recsEmptyStateBox");
        const recsProfileCard = document.getElementById("recsProfileSummaryCard");
        const favGenresEl = document.getElementById("recsFavoriteGenresChips");
        const formatChipEl = document.getElementById("recsFormatAffinityChip");
        const statusPill = document.getElementById("recsEngineStatusPill");

        if (!recsGrid) return;

        recsGrid.innerHTML = "";
        recs.forEach((item) => {
            recsGrid.appendChild(buildRecommendationCardElement(item));
        });
        bindMediaCardEvents(recsGrid);

        if (recsEmptyBox) recsEmptyBox.hidden = recs.length > 0;
        if (recsProfileCard) recsProfileCard.hidden = watchlistEmpty || recs.length === 0;

        if (favGenresEl) {
            const posHtml = (profile.favorite_genres || [])
                .map((g) => `<span class="taste-chip positive">${escapeHtml(g.name)} <small>+${g.weight}</small></span>`)
                .join("");
            const negHtml = (profile.disliked_genres || [])
                .map((g) => `<span class="taste-chip negative">${escapeHtml(g.name)} <small>${g.weight}</small></span>`)
                .join("");
            favGenresEl.innerHTML = posHtml + negHtml;
        }

        if (formatChipEl && profile.preferred_format_label) {
            formatChipEl.innerHTML = `<span class="taste-chip keyword">${escapeHtml(profile.preferred_format_label)}</span>`;
        }

        if (statusPill && !watchlistEmpty && profile.preferred_format_label) {
            statusPill.innerHTML = `<span class="status-dot live"></span> Dinamik Ağırlıklı Algoritma • <strong>${escapeHtml(profile.preferred_format_label)}</strong>`;
        }

        currentPage = 1;
        updateSegmentedCounts();
        applySegmentedTabFilter();
    }

    async function refreshAuthenticatedRecommendations() {
        if (!document.getElementById("recommendationsGrid")) return;
        try {
            const res = await fetch("/api/recommendations");
            if (!res.ok) return;
            const data = await res.json();
            applyRecommendationsPagePayload(data);
        } catch (err) {
            console.error("Öneri listesi yenileme hatası:", err);
        }
    }

    async function refreshGuestRecommendationsPreview(scrollToSection = false) {
        try {
            const res = await fetch("/api/recommendations/preview", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ watchlist: guestWatchlist }),
            });
            if (!res.ok) return;
            const data = await res.json();
            const recs = data.recommendations || [];
            const profile = data.profile || {};

            const liveSection = document.getElementById("liveGuestRecommendationsSection");
            const liveChips = document.getElementById("liveProfileChips");

            if (liveSection && liveRecsGrid) {
                if (guestWatchlist.length === 0 || recs.length === 0) {
                    liveSection.hidden = true;
                    liveRecsGrid.innerHTML = "";
                } else {
                    liveSection.hidden = false;
                    liveRecsGrid.innerHTML = "";
                    recs.slice(0, 5).forEach((item) => {
                        liveRecsGrid.appendChild(buildRecommendationCardElement(item));
                    });
                    bindMediaCardEvents(liveRecsGrid);

                    if (liveChips) {
                        liveChips.innerHTML = (profile.favorite_genres || [])
                            .slice(0, 4)
                            .map((g) => `<span class="taste-chip positive">${escapeHtml(g.name)} <small>+${g.weight}</small></span>`)
                            .join("");
                    }

                    if (scrollToSection) {
                        liveSection.scrollIntoView({ behavior: "smooth", block: "start" });
                    }
                }
            }

            applyRecommendationsPagePayload(data);
        } catch (err) {
            console.error("Misafir öneri hesaplama hatası:", err);
        }
    }

    // =========================================================================
    // 4. Kart Etkileşimleri (1-10 Puan Verme, Silme, Neden Önerildi Modal)
    // =========================================================================
    function bindMediaCardEvents(rootContainer) {
        if (!rootContainer) return;

        rootContainer.querySelectorAll(".media-card").forEach((card) => {
            if (card.dataset.bound === "true") return;
            card.dataset.bound = "true";

            const tmdbId = parseInt(card.dataset.tmdbId || "0", 10);
            const mediaType = card.dataset.mediaType || "movie";
            const title = card.dataset.title || "";
            const posterPath = card.dataset.poster || "";

            let genres = [];
            let keywords = [];
            try {
                genres = JSON.parse(card.dataset.genres || "[]");
            } catch (_) {}
            try {
                keywords = JSON.parse(card.dataset.keywords || "[]");
            } catch (_) {}

            const whyBtn = card.querySelector(".why-modal-trigger-btn");
            if (whyBtn) {
                whyBtn.addEventListener("click", () => {
                    openWhyRecommendedModal(card);
                });
            }

            const confirmWatchBtn = card.querySelector(".card-watch-confirm-btn");
            const rateBtn = card.querySelector(".card-rate-btn");
            const quickRateAnchor = card.querySelector(".card-quickrate-anchor") || card.querySelector(".media-card-body");
            const savedDateMetaEl = card.querySelector(".card-saved-date-meta");
            const cardItem = { tmdb_id: tmdbId, media_type: mediaType, title, poster_path: posterPath };
            const UI = window.SinePusulaUI;

            // Sunucu/misafir listesine kaydet (rating: null => puanlanmadı)
            async function persistWatch(rating, extra = {}) {
                if (!isAuthenticated) {
                    upsertGuestWatchlistItem({
                        ...cardItem,
                        user_rating: rating,
                        genres,
                        keywords,
                        has_watched_date: Boolean(extra.has_watched_date),
                        watch_start_date: extra.watch_start_date || "",
                        watch_end_date: extra.watch_end_date || "",
                        watched_at: extra.watched_at || "",
                    });
                    refreshGuestRecommendationsPreview(false);
                    return { stats: { total: guestWatchlist.length } };
                }
                const data = await UI.api("/api/watchlist", {
                    method: "POST",
                    body: { ...cardItem, user_rating: rating, genres, keywords, ...extra },
                });
                if (data.stats) {
                    updateCounters(data.stats.total);
                    const recsCountEl = document.getElementById("recsWatchlistCountText");
                    if (recsCountEl) recsCountEl.textContent = String(data.stats.total);
                }
                if (data.item && savedDateMetaEl && mediaType === "movie") {
                    savedDateMetaEl.hidden = !(data.item.has_watched_date && data.item.watched_date_label);
                    if (!savedDateMetaEl.hidden) savedDateMetaEl.textContent = `${data.item.watched_date_label}`;
                }
                return data;
            }

            async function persistUnwatch() {
                if (!isAuthenticated) {
                    guestWatchlist = guestWatchlist.filter(
                        (x) => !(Number(x.tmdb_id) === tmdbId && x.media_type === mediaType)
                    );
                    syncGuestWatchlistSessionStorage();
                    updateCounters(guestWatchlist.length);
                    refreshGuestRecommendationsPreview(false);
                    return;
                }
                const data = await UI.api(`/api/watchlist/${mediaType}/${tmdbId}`, { method: "DELETE" });
                if (data.stats) updateCounters(data.stats.total);
            }

            function notifyChange(action) {
                card.dispatchEvent(new CustomEvent("smx:card-watch", { bubbles: true, detail: { card, item: cardItem, action } }));
            }

            async function saveRating(rating, extra = {}) {
                const prev = Number(card.dataset.userRating || 0) || null;
                setCardWatchedState(card, true, rating);
                try {
                    await persistWatch(rating, extra);
                    if (rating) {
                        showToast(`Puanın kaydedildi: ${UI.ratingLabel(rating)}`, { variant: "success" });
                    }
                    notifyChange("rate");
                } catch (err) {
                    setCardWatchedState(card, true, prev);
                    UI.handleError(err);
                }
            }

            async function askWatchDate(currentRating) {
                const decision = await promptMovieWatchDate({
                    mediaType,
                    title,
                    posterPath,
                    rating: currentRating || 0,
                    existingStart: card.dataset.watchStart || "",
                    existingEnd: card.dataset.watchEnd || "",
                });
                if (decision.cancelled) return;
                const finalRating = decision.rating10 || currentRating;
                if (decision.hasWatchedDate) {
                    const startDate = (decision.startDate || getDefaultTodayDate2026()).trim();
                    const endDate = (decision.endDate || startDate).trim();
                    card.dataset.watchStart = startDate;
                    card.dataset.watchEnd = endDate;
                    await saveRating(finalRating, {
                        has_watched_date: true,
                        watch_start_date: startDate,
                        watch_end_date: endDate,
                        watched_at: endDate,
                    });
                    showToast(`İzleme tarihi kaydedildi: ${formatTurkishDateRangeClient(startDate, endDate)}`, { variant: "success" });
                } else if (finalRating && finalRating !== currentRating) {
                    await saveRating(finalRating, { has_watched_date: false });
                }
            }

            function openQuickRate() {
                if (!quickRateAnchor) return;
                UI.quickRate(quickRateAnchor, {
                    title,
                    initial: Number(card.dataset.userRating || 0) || null,
                    onRate: (v) => saveRating(v),
                    onClose: () => notifyChange("quickrate-closed"),
                    extraAction: mediaType === "movie" && isAuthenticated
                        ? { label: "Tarih ekle", onClick: (current) => askWatchDate(current) }
                        : null,
                });
            }

            // Tek tıkla "İzledim" (puanlama sonradan ve isteğe bağlı) / tekrar tıklayınca işareti kaldır
            if (confirmWatchBtn) {
                confirmWatchBtn.addEventListener("click", async () => {
                    if (confirmWatchBtn.dataset.busy) return;
                    confirmWatchBtn.dataset.busy = "1";
                    const watched = card.dataset.inWatchlist === "true";
                    const prevRating = Number(card.dataset.userRating || 0) || null;

                    try {
                        if (!watched) {
                            setCardWatchedState(card, true, null);
                            try {
                                await persistWatch(null);
                            } catch (err) {
                                setCardWatchedState(card, false, null);
                                UI.handleError(err);
                                return;
                            }
                            notifyChange("watch");
                            openQuickRate();
                            showToast(`"${title}" izlendi olarak işaretlendi.`, {
                                variant: "success",
                                actionLabel: "Geri al",
                                onAction: async () => {
                                    UI.closeQuickRate();
                                    setCardWatchedState(card, false, null);
                                    try {
                                        await persistUnwatch();
                                        notifyChange("unwatch");
                                    } catch (err) {
                                        setCardWatchedState(card, true, null);
                                        UI.handleError(err);
                                    }
                                },
                            });
                        } else {
                            UI.closeQuickRate();
                            setCardWatchedState(card, false, null);
                            try {
                                await persistUnwatch();
                            } catch (err) {
                                setCardWatchedState(card, true, prevRating);
                                UI.handleError(err);
                                return;
                            }
                            notifyChange("unwatch");
                            showToast(`"${title}" izlediklerinden çıkarıldı.`, {
                                actionLabel: "Geri al",
                                onAction: async () => {
                                    setCardWatchedState(card, true, prevRating);
                                    try {
                                        await persistWatch(prevRating);
                                        notifyChange("watch");
                                    } catch (err) {
                                        setCardWatchedState(card, false, null);
                                        UI.handleError(err);
                                    }
                                },
                            });
                        }
                    } finally {
                        delete confirmWatchBtn.dataset.busy;
                    }
                });
            }

            if (rateBtn) {
                rateBtn.addEventListener("click", openQuickRate);
            }

            const removeBtn = card.querySelector(".remove-watchlist-btn");
            if (removeBtn) {
                removeBtn.addEventListener("click", async () => {
                    const ok = await confirmRemoveFromWatchlist(title);
                    if (!ok) return;

                    const prevRating = Number(card.dataset.userRating || 0) || null;
                    const parent = card.parentNode;
                    const nextSibling = card.nextSibling;
                    card.hidden = true;
                    try {
                        await persistUnwatch();
                    } catch (err) {
                        card.hidden = false;
                        UI.handleError(err);
                        return;
                    }
                    card.remove();
                    updateSegmentedCounts();
                    applySegmentedTabFilter();
                    showToast(`"${title}" izleme listenden çıkarıldı.`, {
                        actionLabel: "Geri al",
                        onAction: async () => {
                            try {
                                await persistWatch(prevRating);
                                parent.insertBefore(card, nextSibling);
                                card.hidden = false;
                                updateSegmentedCounts();
                                applySegmentedTabFilter();
                            } catch (err) {
                                UI.handleError(err);
                            }
                        },
                    });
                });
            }
        });
    }

    bindMediaCardEvents(document);

    document.addEventListener("smx:watchlist-changed", (e) => {
        const { item, rating, action } = e.detail || {};
        if (!item) return;
        document.querySelectorAll(`.media-card[data-tmdb-id="${item.tmdb_id}"][data-media-type="${item.media_type}"]`)
            .forEach((card) => setCardWatchedState(card, action === "watch", rating || null));
    });

    // =========================================================================
    // 5. Sayfa Başına 20 Film Numaralı Sayfalama (Page Switcher: 1, 2, 3...)
    // =========================================================================
    const segmentedControl = document.getElementById("mediaSegmentedControl");
    const tabEmptyState =
        document.getElementById("tabEmptyState") ||
        document.getElementById("discoverEmptyState");
    const watchlistQuickSearchInput = document.getElementById("watchlistQuickSearchInput");
    const numberedPaginationBar = document.getElementById("numberedPaginationBar");

    let currentMediaFilter = "ALL";
    let quickSearchQuery = "";
    const PAGE_SIZE = 20; // Ana sayfada ve listelerde sayfa başına tam 20 yapım
    let currentPage = 1;

    function updateSegmentedCounts() {
        if (!segmentedControl || !activeGrid) return;
        const allCards = Array.from(activeGrid.querySelectorAll(".media-card"));
        const movieCount = allCards.filter((c) => c.dataset.mediaType === "movie").length;
        const tvCount = allCards.filter((c) => c.dataset.mediaType === "tv").length;

        const allBadge = segmentedControl.querySelector('[data-count-for="ALL"]');
        const movieBadge = segmentedControl.querySelector('[data-count-for="movie"]');
        const tvBadge = segmentedControl.querySelector('[data-count-for="tv"]');

        if (allBadge) allBadge.textContent = String(allCards.length);
        if (movieBadge) movieBadge.textContent = String(movieCount);
        if (tvBadge) tvBadge.textContent = String(tvCount);
    }

    function renderNumberedPagination(totalMatched) {
        if (!numberedPaginationBar) return;
        const totalPages = Math.ceil(totalMatched / PAGE_SIZE);

        if (totalPages <= 1) {
            numberedPaginationBar.hidden = true;
            numberedPaginationBar.innerHTML = "";
            return;
        }

        numberedPaginationBar.hidden = false;
        numberedPaginationBar.innerHTML = "";

        const prevBtn = document.createElement("button");
        prevBtn.type = "button";
        prevBtn.className = "page-nav-btn";
        prevBtn.textContent = "← Önceki";
        prevBtn.disabled = currentPage <= 1;
        prevBtn.addEventListener("click", () => {
            if (currentPage > 1) {
                currentPage -= 1;
                applySegmentedTabFilter(true);
            }
        });
        numberedPaginationBar.appendChild(prevBtn);

        // Akıllı sayfa numarası aralığı (1 ... 4 5 6 ... 22)
        const maxButtons = 7;
        let startPage = Math.max(1, currentPage - 3);
        let endPage = Math.min(totalPages, startPage + maxButtons - 1);
        if (endPage - startPage < maxButtons - 1) {
            startPage = Math.max(1, endPage - maxButtons + 1);
        }

        if (startPage > 1) {
            const firstBtn = document.createElement("button");
            firstBtn.type = "button";
            firstBtn.className = "page-nav-btn";
            firstBtn.textContent = "1";
            firstBtn.addEventListener("click", () => {
                currentPage = 1;
                applySegmentedTabFilter(true);
            });
            numberedPaginationBar.appendChild(firstBtn);
        }

        for (let p = startPage; p <= endPage; p++) {
            const pageBtn = document.createElement("button");
            pageBtn.type = "button";
            pageBtn.className = `page-nav-btn ${p === currentPage ? "active" : ""}`;
            pageBtn.textContent = String(p);
            pageBtn.addEventListener("click", () => {
                currentPage = p;
                applySegmentedTabFilter(true);
            });
            numberedPaginationBar.appendChild(pageBtn);
        }

        if (endPage < totalPages) {
            const lastBtn = document.createElement("button");
            lastBtn.type = "button";
            lastBtn.className = "page-nav-btn";
            lastBtn.textContent = String(totalPages);
            lastBtn.addEventListener("click", () => {
                currentPage = totalPages;
                applySegmentedTabFilter(true);
            });
            numberedPaginationBar.appendChild(lastBtn);
        }

        const nextBtn = document.createElement("button");
        nextBtn.type = "button";
        nextBtn.className = "page-nav-btn";
        nextBtn.textContent = "Sonraki →";
        nextBtn.disabled = currentPage >= totalPages;
        nextBtn.addEventListener("click", () => {
            if (currentPage < totalPages) {
                currentPage += 1;
                applySegmentedTabFilter(true);
            }
        });
        numberedPaginationBar.appendChild(nextBtn);

        const summary = document.createElement("span");
        summary.className = "page-summary-label";
        summary.textContent = `Sayfa ${currentPage} / ${totalPages} (${totalMatched} yapım)`;
        numberedPaginationBar.appendChild(summary);
    }

    function applySegmentedTabFilter(scrollTop = false) {
        if (!activeGrid) return;
        const cards = Array.from(activeGrid.querySelectorAll(".media-card"));
        const cleanQuick = quickSearchQuery.trim().toLowerCase();

        const matchingCards = [];
        cards.forEach((card) => {
            const cType = card.dataset.mediaType || "movie";
            const cTitle = (card.dataset.title || "").toLowerCase();
            const matchesType = currentMediaFilter === "ALL" || cType === currentMediaFilter;
            const matchesQuick = !cleanQuick || cTitle.includes(cleanQuick);

            if (matchesType && matchesQuick) {
                matchingCards.push(card);
            } else {
                card.style.display = "none";
            }
        });

        const totalMatched = matchingCards.length;
        const totalPages = Math.max(1, Math.ceil(totalMatched / PAGE_SIZE));
        if (currentPage > totalPages) currentPage = totalPages;
        if (currentPage < 1) currentPage = 1;

        const startIdx = (currentPage - 1) * PAGE_SIZE;
        const endIdx = startIdx + PAGE_SIZE;

        matchingCards.forEach((card, idx) => {
            card.style.display = idx >= startIdx && idx < endIdx ? "" : "none";
        });

        renderNumberedPagination(totalMatched);

        if (tabEmptyState) {
            const isDiscoverGrid = activeGrid.id === "discoverGrid";
            if (isDiscoverGrid) {
                tabEmptyState.hidden = totalMatched > 0;
            } else if (cards.length > 0) {
                tabEmptyState.hidden = totalMatched > 0;
            }
        }

        const searchBarRequestBtn = document.getElementById("searchBarRequestBtn");
        if (searchBarRequestBtn) {
            const discoverInputEl = document.getElementById("discoverSearchInput");
            const hasSearchQuery = Boolean(discoverInputEl && discoverInputEl.value.trim().length > 0);
            searchBarRequestBtn.hidden = !(totalMatched === 0 && (hasSearchQuery || cards.length === 0));
        }

        if (scrollTop) {
            window.scrollTo({ top: 0, behavior: "smooth" });
            document.getElementById("silverScreenViewport")?.scrollTo({ top: 0, behavior: "smooth" });
        }
    }

    if (segmentedControl) {
        segmentedControl.querySelectorAll(".segment-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
                currentMediaFilter = btn.dataset.mediaFilter || "ALL";
                currentPage = 1;
                segmentedControl.querySelectorAll(".segment-btn").forEach((b) => {
                    const isActive = b === btn;
                    b.classList.toggle("active", isActive);
                    b.setAttribute("aria-selected", String(isActive));
                });
                applySegmentedTabFilter(false);
            });
        });
    }

    if (watchlistQuickSearchInput) {
        watchlistQuickSearchInput.addEventListener("input", (e) => {
            quickSearchQuery = e.target.value;
            currentPage = 1;
            applySegmentedTabFilter(false);
        });
    }

    // İlk yüklemede 20'lik sayfalamayı uygula
    applySegmentedTabFilter(false);

    // =========================================================================
    // 6. Listeyi Sıfırla (Clear)
    // =========================================================================
    async function triggerClearWatchlist() {
        if (!isAuthenticated) {
            guestWatchlist = [];
            updateCounters(0);
            syncDiscoverCardsWithGuestWatchlist();
            await refreshGuestRecommendationsPreview(false);
            showToast("Geçici liste sıfırlandı.");
            return;
        }

        try {
            const res = await fetch("/api/watchlist/clear", {
                method: "POST",
                headers: { Accept: "application/json" },
            });
            if (res.ok) {
                showToast("İzleme listeniz sıfırlandı.");
                setTimeout(() => window.location.reload(), 380);
            }
        } catch (err) {
            console.error("Liste sıfırlama hatası:", err);
        }
    }

    if (clearWatchlistBtn) {
        clearWatchlistBtn.addEventListener("click", triggerClearWatchlist);
    }

    const scrollToGuestRecsBtn = document.getElementById("scrollToGuestRecsBtn");
    if (scrollToGuestRecsBtn) {
        scrollToGuestRecsBtn.addEventListener("click", async () => {
            if (guestWatchlist.length === 0) {
                showToast("Öneri hesaplamak için önce listeden birkaç film veya diziye puan verin.");
            } else {
                await refreshGuestRecommendationsPreview(true);
            }
        });
    }

    // =========================================================================
    // 7. Keşfet Canlı Arama (Unified Search & Filter Bar)
    // =========================================================================
    const discoverGrid = document.getElementById("discoverGrid");
    const discoverSearchInput = document.getElementById("discoverSearchInput");
    const discoverGenreSelect = document.getElementById("discoverGenreSelect");
    const discoverSortSelect = document.getElementById("discoverSortSelect");

    if (discoverGrid) {
        const discoverState = {
            q: "",
            genre: "ALL",
            sortBy: "popularity",
        };

        let searchTimer = null;

        function renderDiscoverCards(items) {
            discoverGrid.innerHTML = "";

            items.forEach((item) => {
                const article = document.createElement("article");
                article.className = `media-card ${item.in_watchlist ? "is-in-watchlist" : ""}`;
                article.dataset.tmdbId = String(item.tmdb_id);
                article.dataset.mediaType = item.media_type;
                article.dataset.title = item.title;
                article.dataset.poster = item.poster_path;
                article.dataset.genres = JSON.stringify(item.genres || []);
                article.dataset.keywords = JSON.stringify(item.keywords || []);

                const genreTagsHtml = (item.genres || [])
                    .slice(0, 2)
                    .map((g) => `<span class="genre-tag">${escapeHtml(g)}</span>`)
                    .join("");

                const watched = Boolean(item.in_watchlist);
                const userRating = watched && item.user_rating ? Number(item.user_rating) : null;
                article.dataset.inWatchlist = watched ? "true" : "false";
                article.dataset.userRating = userRating ? String(userRating) : "";

                article.innerHTML = `
                    <div class="media-poster-wrap">
                        <span class="media-badge-type ${escapeHtml(item.media_type)}">
                            ${item.media_type === "tv" ? "DİZİ" : "FİLM"}
                        </span>
                        <span class="media-badge-year">${escapeHtml(String(item.release_year || ""))}</span>
                        <div class="watched-ribbon" ${watched ? "" : "hidden"}>${ribbonText(userRating)}</div>
                        <a href="/detail/${escapeHtml(item.media_type)}/${item.tmdb_id}" class="poster-link">
                            <img src="${escapeHtml(item.poster_path || '/static/img/no-poster.svg')}" alt="${escapeHtml(item.title)}" loading="lazy" onerror="this.onerror=null;this.src='/static/img/no-poster.svg';">
                        </a>
                    </div>
                    <div class="media-card-body">
                        <div class="media-meta-row">
                            <span class="tmdb-score">${escapeHtml(String(item.vote_average))}</span>
                            <span class="card-year-inline">${escapeHtml(String(item.release_year || ""))}</span>
                            <div class="genre-tags">${genreTagsHtml}</div>
                        </div>
                        <h3 class="media-title">
                            <a href="/detail/${escapeHtml(item.media_type)}/${item.tmdb_id}">${escapeHtml(item.title)}</a>
                        </h3>
                        <p class="media-overview">${escapeHtml(item.overview || "")}</p>
                        ${cardActionsHtml(item, watched, userRating)}
                    </div>
                `;
                discoverGrid.appendChild(article);
            });

            currentPage = 1;
            bindMediaCardEvents(discoverGrid);
            syncDiscoverCardsWithGuestWatchlist();
            updateSegmentedCounts();
            applySegmentedTabFilter(false);
        }

        async function fetchDiscoverItems() {
            const params = new URLSearchParams();
            if (discoverState.q.trim()) params.set("q", discoverState.q.trim());
            if (discoverState.genre !== "ALL") params.set("genre", discoverState.genre);
            params.set("sort_by", discoverState.sortBy);

            try {
                const data = await window.SinePusulaUI.api(`/api/catalog/search?${params.toString()}`);
                renderDiscoverCards(data.items || []);
                document.dispatchEvent(new CustomEvent("smx:search-results", {
                    detail: { q: discoverState.q, items: data.items || [] },
                }));
            } catch (err) {
                document.dispatchEvent(new CustomEvent("smx:search-error", { detail: { message: err.message } }));
            }
        }

        function scheduleDiscoverSearch() {
            clearTimeout(searchTimer);
            document.dispatchEvent(new CustomEvent("smx:search-start"));
            searchTimer = setTimeout(fetchDiscoverItems, 300);
        }

        if (discoverSearchInput) {
            discoverSearchInput.addEventListener("input", (e) => {
                discoverState.q = e.target.value;
                if (searchClearBtn) searchClearBtn.hidden = discoverState.q.length === 0;
                scheduleDiscoverSearch();
            });
        }

        if (searchClearBtn) {
            searchClearBtn.addEventListener("click", () => {
                discoverState.q = "";
                if (discoverSearchInput) discoverSearchInput.value = "";
                searchClearBtn.hidden = true;
                scheduleDiscoverSearch();
            });
        }

        if (discoverGenreSelect) {
            discoverGenreSelect.addEventListener("change", (e) => {
                discoverState.genre = e.target.value;
                scheduleDiscoverSearch();
            });
        }

        if (discoverSortSelect) {
            discoverSortSelect.addEventListener("change", (e) => {
                discoverState.sortBy = e.target.value;
                scheduleDiscoverSearch();
            });
        }
    }

    // =========================================================================
    // 8. "Film / Dizi Talep Et" Modal & Form Yönetimi (data/requests.json)
    // =========================================================================
    const requestModal = document.getElementById("contentRequestModal");
    const closeRequestModalBtn = document.getElementById("closeRequestModalBtn");
    const contentRequestForm = document.getElementById("contentRequestForm");
    const reqUsernameInput = document.getElementById("reqUsernameInput");
    const reqEmailInput = document.getElementById("reqEmailInput");
    const reqTitleInput = document.getElementById("reqTitleInput");
    const reqTypeSelect = document.getElementById("reqTypeSelect");
    const reqYearInput = document.getElementById("reqYearInput");
    const reqNoteInput = document.getElementById("reqNoteInput");
    const requestFeedbackAlert = document.getElementById("requestFeedbackAlert");
    const submitRequestBtn = document.getElementById("submitRequestBtn");

    function openRequestModal() {
        if (!requestModal) return;
        if (requestFeedbackAlert) requestFeedbackAlert.hidden = true;
        if (reqUsernameInput && !reqUsernameInput.value && reqUsernameInput.dataset.defaultVal) {
            reqUsernameInput.value = reqUsernameInput.dataset.defaultVal;
        }
        if (reqEmailInput && !reqEmailInput.value && reqEmailInput.dataset.defaultVal) {
            reqEmailInput.value = reqEmailInput.dataset.defaultVal;
        }
        // Eğer arama kutusunda bir metin varsa otomatik olarak talep başlığına doldur
        if (reqTitleInput && discoverSearchInput && discoverSearchInput.value.trim()) {
            reqTitleInput.value = discoverSearchInput.value.trim();
        }
        requestModal.hidden = false;
        reqTitleInput?.focus();
    }

    function closeRequestModal() {
        if (requestModal) requestModal.hidden = true;
    }

    document.querySelectorAll(".open-request-modal-btn").forEach((btn) => {
        btn.addEventListener("click", openRequestModal);
    });

    if (closeRequestModalBtn) {
        closeRequestModalBtn.addEventListener("click", closeRequestModal);
    }

    if (requestModal) {
        requestModal.addEventListener("click", (e) => {
            if (e.target === requestModal) closeRequestModal();
        });
    }

    if (contentRequestForm) {
        contentRequestForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const titleVal = (reqTitleInput?.value || "").trim();
            const usernameVal = (reqUsernameInput?.value || "").trim();
            const emailVal = (reqEmailInput?.value || "").trim();
            if (!titleVal || !usernameVal || !emailVal) return;

            if (submitRequestBtn) {
                submitRequestBtn.disabled = true;
                submitRequestBtn.textContent = "Gönderiliyor...";
            }

            try {
                const res = await fetch("/api/requests", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        title: titleVal,
                        media_type: reqTypeSelect?.value || "Film",
                        year: reqYearInput?.value || "",
                        note: reqNoteInput?.value || "",
                        requester_username: usernameVal,
                        requester_email: emailVal,
                    }),
                });

                const data = await res.json();
                if (res.ok && data.status === "ok") {
                    if (requestFeedbackAlert) {
                        requestFeedbackAlert.textContent = `✓ ${data.message}`;
                        requestFeedbackAlert.hidden = false;
                    }
                    showToast(`${data.message}`);
                    contentRequestForm.reset();
                    if (reqUsernameInput && reqUsernameInput.dataset.defaultVal) {
                        reqUsernameInput.value = reqUsernameInput.dataset.defaultVal;
                    }
                    if (reqEmailInput && reqEmailInput.dataset.defaultVal) {
                        reqEmailInput.value = reqEmailInput.dataset.defaultVal;
                    }
                    setTimeout(() => {
                        closeRequestModal();
                    }, 1500);
                } else if (data.error && requestFeedbackAlert) {
                    requestFeedbackAlert.textContent = `${data.error}`;
                    requestFeedbackAlert.hidden = false;
                }
            } catch (err) {
                console.error("Talep gönderme hatası:", err);
            } finally {
                if (submitRequestBtn) {
                    submitRequestBtn.disabled = false;
                    submitRequestBtn.textContent = "Talebi Gönder";
                }
            }
        });
    }

    // =========================================================================
    // 9. Sinematik İçerik Detay Sayfası (/detail/<media_type>/<int:tmdb_id>) Mantığı
    // =========================================================================
    const detailRoot = document.getElementById("detailPageRoot");
    if (detailRoot) {
        const tmdbId = parseInt(detailRoot.dataset.tmdbId || "0", 10);
        const mediaType = detailRoot.dataset.mediaType || "movie";
        const title = detailRoot.dataset.title || "";
        const posterPath = detailRoot.dataset.poster || "";
        const trailerKey = detailRoot.dataset.trailerKey || "";

        let genres = [];
        let keywords = [];
        try {
            genres = JSON.parse(detailRoot.dataset.genres || "[]");
        } catch (_) {}
        try {
            keywords = JSON.parse(detailRoot.dataset.keywords || "[]");
        } catch (_) {}

        const saveBtn = document.getElementById("detailSaveWatchlistBtn");
        const saveBtnLabel = document.getElementById("detailWatchBtnLabel");
        const iconCheck = document.getElementById("detailWatchBtnIconCheck");
        const sinepusulaScoreBadge = document.getElementById("detailSinepusulaScoreBadge");
        const watchedRibbon = document.getElementById("detailWatchedRibbon");
        const userRatingVal = document.getElementById("detailUserRatingVal");
        const ratePromptLabel = document.getElementById("detailRatePromptLabel");

        function syncDetailWatchUI(inList, rating10 = 0, dateLabel = "") {
            const starTxt = rating10 ? formatFiveScaleFromTen(rating10) : "";
            detailRoot.dataset.inWatchlist = inList ? "true" : "false";
            detailRoot.dataset.userRating = inList && rating10 ? String(rating10) : "";

            if (saveBtn) {
                saveBtn.classList.toggle("is-watched-confirmed", inList);
            }
            if (saveBtnLabel) {
                saveBtnLabel.textContent = inList ? "İzledim" : "Listeye Ekle";
            } else if (saveBtn) {
                saveBtn.textContent = inList ? "İzledim" : "Listeye Ekle";
            }
            if (iconCheck) {
                if (inList) {
                    iconCheck.removeAttribute("hidden");
                } else {
                    iconCheck.setAttribute("hidden", "");
                }
            }

            if (watchedRibbon) watchedRibbon.hidden = !inList;
            if (sinepusulaScoreBadge) {
                sinepusulaScoreBadge.hidden = !(inList && starTxt);
            }
            if (userRatingVal && starTxt) {
                userRatingVal.textContent = starTxt;
            }
            if (ratePromptLabel) {
                if (inList && mediaType === "movie" && dateLabel) {
                    ratePromptLabel.textContent = `İzlenme Tarihi: ${dateLabel}`;
                    ratePromptLabel.hidden = false;
                } else {
                    ratePromptLabel.textContent = "";
                    ratePromptLabel.hidden = true;
                }
            }
        }

        let selectedRating = null;
        if (detailRoot.dataset.inWatchlist === "true" && detailRoot.dataset.userRating) {
            selectedRating = parseInt(detailRoot.dataset.userRating, 10) || null;
        }

        // Misafir modunda detay sayfası açıldığında geçici listede varsa senkronize et
        if (!isAuthenticated) {
            const guestMatch = guestWatchlist.find(
                (x) => Number(x.tmdb_id) === tmdbId && x.media_type === mediaType
            );
            if (guestMatch && guestMatch.user_rating) {
                selectedRating = Number(guestMatch.user_rating);
                const guestDateLabel = (mediaType === "movie" && guestMatch.has_watched_date && guestMatch.watch_start_date)
                    ? formatTurkishDateRangeClient(guestMatch.watch_start_date, guestMatch.watch_end_date)
                    : "";
                syncDetailWatchUI(true, selectedRating, guestDateLabel);
            }
        }

        async function saveDetailRating(ratingToSave, dateOptions = null) {
            if (!ratingToSave) return;

            selectedRating = ratingToSave;
            const starTxt = formatFiveScaleFromTen(ratingToSave);
            const wantsDate = Boolean(mediaType === "movie" && dateOptions && dateOptions.hasWatchedDate);
            const chosenStart = wantsDate ? (dateOptions.startDate || getDefaultTodayDate2026()).trim() : "";
            const chosenEnd = wantsDate ? (dateOptions.endDate || chosenStart).trim() : "";
            const displayDateLabel = wantsDate ? formatTurkishDateRangeClient(chosenStart, chosenEnd) : "";
            const toastDatePart = displayDateLabel ? ` • ${displayDateLabel}` : "";

            detailRoot.dataset.hasWatchedDate = wantsDate ? "true" : "false";
            detailRoot.dataset.watchStart = chosenStart;
            detailRoot.dataset.watchEnd = chosenEnd;

            if (!isAuthenticated) {
                upsertGuestWatchlistItem({
                    tmdb_id: tmdbId,
                    media_type: mediaType,
                    title: title,
                    poster_path: posterPath,
                    user_rating: ratingToSave,
                    has_watched_date: wantsDate,
                    watch_start_date: chosenStart,
                    watch_end_date: chosenEnd,
                    watched_at: chosenEnd,
                    genres: genres,
                    keywords: keywords,
                });
                syncDetailWatchUI(true, ratingToSave, displayDateLabel);
                showToast(`"${title}" (${starTxt}/5${toastDatePart}) izledim olarak işaretlendi.`);
                return;
            }

            try {
                const res = await fetch("/api/watchlist", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        tmdb_id: tmdbId,
                        media_type: mediaType,
                        title: title,
                        poster_path: posterPath,
                        user_rating: ratingToSave,
                        has_watched_date: wantsDate,
                        watch_start_date: chosenStart,
                        watch_end_date: chosenEnd,
                        watched_at: chosenEnd,
                        genres: genres,
                        keywords: keywords,
                    }),
                });
                if (!res.ok) return;
                const data = await res.json();

                const finalDateLabel = (mediaType === "movie" && data.item && data.item.has_watched_date && data.item.watched_date_label)
                    ? data.item.watched_date_label
                    : displayDateLabel;

                syncDetailWatchUI(true, ratingToSave, finalDateLabel);
                if (data.stats) updateCounters(data.stats.total);
                showToast(`"${title}" (${starTxt}/5${toastDatePart}) kaydedildi.`);
            } catch (err) {
                console.error("Detay sayfası kayıt hatası:", err);
            }
        }

        async function removeDetailFromWatchlist() {
            const ok = await confirmRemoveFromWatchlist(title);
            if (!ok) return;

            selectedRating = null;

            if (!isAuthenticated) {
                guestWatchlist = guestWatchlist.filter(
                    (x) => !(Number(x.tmdb_id) === tmdbId && x.media_type === mediaType)
                );
                detailRoot.dataset.hasWatchedDate = "false";
                detailRoot.dataset.watchStart = "";
                detailRoot.dataset.watchEnd = "";
                syncDetailWatchUI(false, 0, "");
                updateCounters(guestWatchlist.length);
                showToast(`"${title}" geçici listeden çıkarıldı.`);
                return;
            }

            try {
                const res = await fetch(`/api/watchlist/${mediaType}/${tmdbId}`, {
                    method: "DELETE",
                });
                if (!res.ok) return;
                const data = await res.json();

                detailRoot.dataset.hasWatchedDate = "false";
                detailRoot.dataset.watchStart = "";
                detailRoot.dataset.watchEnd = "";
                syncDetailWatchUI(false, 0, "");
                if (data.stats) updateCounters(data.stats.total);
                showToast(`"${title}" izleme listenden çıkarıldı.`);
            } catch (err) {
                console.error("Detay sayfası silme hatası:", err);
            }
        }

        async function openDetailWatchModal() {
            const currentlyInList = detailRoot.dataset.inWatchlist === "true";
            const decision = await promptMovieWatchDate({
                mediaType,
                title,
                posterPath,
                rating: selectedRating || 0,
                inWatchlist: currentlyInList,
                existingStart: (mediaType === "movie" && detailRoot.dataset.hasWatchedDate === "true")
                    ? (detailRoot.dataset.watchStart || "")
                    : "",
                existingEnd: (mediaType === "movie" && detailRoot.dataset.hasWatchedDate === "true")
                    ? (detailRoot.dataset.watchEnd || "")
                    : "",
            });
            if (decision.cancelled) return;
            if (decision.removeRequested) {
                await removeDetailFromWatchlist();
                return;
            }
            if (!decision.rating10) return;
            await saveDetailRating(decision.rating10, decision);
        }

        // Listeye Ekle / İzledim butonu ve sağ üstteki SinePusula Puanım rozeti aynı ekranı açar
        if (saveBtn) {
            saveBtn.addEventListener("click", openDetailWatchModal);
        }
        if (sinepusulaScoreBadge) {
            sinepusulaScoreBadge.addEventListener("click", openDetailWatchModal);
        }

        const openTrailerBtn = document.getElementById("openTrailerModalBtn");
        const closeTrailerBtn = document.getElementById("closeTrailerModalBtn");
        const trailerModal = document.getElementById("trailerModal");
        const trailerIframe = document.getElementById("trailerYoutubeIframe");
        let closeTrailerTimer = null;

        function openTrailerModal() {
            if (!trailerModal) return;
            clearTimeout(closeTrailerTimer);
            if (trailerIframe && trailerKey) {
                trailerIframe.src = `https://www.youtube.com/embed/${trailerKey}?autoplay=1&rel=0`;
            }
            trailerModal.classList.remove("is-closing");
            trailerModal.hidden = false;
            void trailerModal.offsetWidth;
            requestAnimationFrame(() => {
                document.body.classList.add("is-trailer-open");
                trailerModal.classList.add("is-open");
            });
        }

        function closeTrailerModal() {
            if (!trailerModal || trailerModal.hidden) return;
            clearTimeout(closeTrailerTimer);
            if (trailerIframe) {
                trailerIframe.src = "";
            }
            document.body.classList.remove("is-trailer-open");
            trailerModal.classList.remove("is-open");
            trailerModal.classList.add("is-closing");
            closeTrailerTimer = setTimeout(() => {
                trailerModal.hidden = true;
                trailerModal.classList.remove("is-closing");
            }, 240);
        }

        if (openTrailerBtn) openTrailerBtn.addEventListener("click", openTrailerModal);
        if (closeTrailerBtn) closeTrailerBtn.addEventListener("click", closeTrailerModal);
        if (trailerModal) {
            trailerModal.addEventListener("click", (e) => {
                if (e.target === trailerModal) closeTrailerModal();
            });
        }
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && trailerModal && !trailerModal.hidden) {
                closeTrailerModal();
            }
        });
    }

    // =========================================================================
    // 10. Üyelere Özel "Günün Vaktine Özel Film" Vitrini & Anında Yedek Öneriye Geçiş
    // =========================================================================
    const timeSlotMemberCard = document.getElementById("timeSlotMemberCard");
    if (timeSlotMemberCard && isAuthenticated) {
        const tsStarsHost = document.getElementById("timeSlotStars");
        const tsMarkWatchedBtn = document.getElementById("timeSlotMarkWatchedBtn");
        // Puan isteğe bağlı: seçilmezse null gönderilir
        const tsStars = tsStarsHost && window.SinePusulaUI
            ? window.SinePusulaUI.starRating(tsStarsHost, { value: null, label: "Günün seansı filmi için puanın" })
            : null;

        function applyNewTimeSlotMoviePayload(showcase) {
            if (!showcase || !showcase.movie) return;
            const m = showcase.movie;

            timeSlotMemberCard.dataset.tmdbId = String(m.tmdb_id);
            timeSlotMemberCard.dataset.title = m.title || "";
            timeSlotMemberCard.dataset.poster = m.poster_path || "";
            timeSlotMemberCard.dataset.genres = JSON.stringify(m.genres || []);
            timeSlotMemberCard.dataset.keywords = JSON.stringify(m.keywords || []);

            const fallbackBanner = document.getElementById("timeSlotFallbackBanner");
            const fallbackText = document.getElementById("timeSlotFallbackNoticeText");
            if (fallbackBanner) {
                fallbackBanner.hidden = !showcase.is_fallback;
            }
            if (fallbackText && showcase.fallback_notice) {
                fallbackText.textContent = showcase.fallback_notice;
            }

            const backdropBg = document.getElementById("timeSlotBackdropBg");
            if (backdropBg) {
                backdropBg.style.backgroundImage = `url('${m.backdrop_path || m.poster_path || "/static/img/no-poster.svg"}')`;
            }

            const posterLink = document.getElementById("timeSlotPosterLink");
            const titleLink = document.getElementById("timeSlotTitleLink");
            const detailBtn = document.getElementById("timeSlotDetailBtn");
            const detailUrl = `/detail/movie/${m.tmdb_id}`;
            if (posterLink) posterLink.href = detailUrl;
            if (titleLink) {
                titleLink.href = detailUrl;
                titleLink.textContent = m.title || "";
            }
            if (detailBtn) detailBtn.href = detailUrl;

            const posterImg = document.getElementById("timeSlotPosterImg");
            if (posterImg) {
                posterImg.src = m.poster_path || "/static/img/no-poster.svg";
                posterImg.alt = m.title || "";
            }

            const scoreEl = document.getElementById("timeSlotScoreText");
            if (scoreEl) scoreEl.textContent = `${m.vote_average} / 10`;

            const yearEl = document.getElementById("timeSlotYearText");
            if (yearEl) yearEl.textContent = `${m.release_year}`;

            const genresRow = document.getElementById("timeSlotGenresRow");
            if (genresRow) {
                genresRow.innerHTML = (m.genres || [])
                    .map((g) => `<span class="detail-genre-pill matched">${escapeHtml(g)}</span>`)
                    .join("");
            }

            const overviewEl = document.getElementById("timeSlotOverviewText");
            if (overviewEl) overviewEl.textContent = m.overview || "";

            const whyHeadlineEl = document.getElementById("timeSlotWhyHeadline");
            if (whyHeadlineEl) whyHeadlineEl.textContent = m.why_watch_headline || "";

            const whyListEl = document.getElementById("timeSlotWhyList");
            if (whyListEl) {
                whyListEl.innerHTML = (m.why_watch_points || [])
                    .map((pt) => `<li>${escapeHtml(pt)}</li>`)
                    .join("");
            }
        }

        if (tsMarkWatchedBtn) {
            tsMarkWatchedBtn.addEventListener("click", async () => {
                const tmdbId = parseInt(timeSlotMemberCard.dataset.tmdbId || "0", 10);
                const title = timeSlotMemberCard.dataset.title || "";
                const posterPath = timeSlotMemberCard.dataset.poster || "";
                if (!tmdbId) return;

                let genres = [];
                let keywords = [];
                try {
                    genres = JSON.parse(timeSlotMemberCard.dataset.genres || "[]");
                } catch (_) {}
                try {
                    keywords = JSON.parse(timeSlotMemberCard.dataset.keywords || "[]");
                } catch (_) {}

                const rating = tsStars && tsStars.value ? tsStars.value : null;
                const UI = window.SinePusulaUI;
                tsMarkWatchedBtn.disabled = true;
                tsMarkWatchedBtn.setAttribute("aria-busy", "true");
                tsMarkWatchedBtn.textContent = "Kaydediliyor…";

                try {
                    const data = await UI.api("/api/watchlist", {
                        method: "POST",
                        body: {
                            tmdb_id: tmdbId,
                            media_type: "movie",
                            title,
                            poster_path: posterPath,
                            user_rating: rating,
                            genres,
                            keywords,
                        },
                    });
                    if (data.stats) {
                        updateCounters(data.stats.total);
                        const recsCountEl = document.getElementById("recsWatchlistCountText");
                        if (recsCountEl) recsCountEl.textContent = String(data.stats.total);
                    }

                    showToast(`"${title}" izlendi olarak işaretlendi. Sıradaki seans filmin getirildi.`, {
                        variant: "success",
                        actionLabel: "Geri al",
                        onAction: async () => {
                            try {
                                const d = await UI.api(`/api/watchlist/movie/${tmdbId}`, { method: "DELETE" });
                                if (d.stats) updateCounters(d.stats.total);
                                showToast(`"${title}" izlediklerinden çıkarıldı.`);
                            } catch (err) {
                                UI.handleError(err);
                            }
                        },
                    });

                    const newShowcase = await UI.api("/api/recommendations/time-slot-movie");
                    applyNewTimeSlotMoviePayload(newShowcase);
                    if (tsStars) tsStars.set(0);
                } catch (err) {
                    UI.handleError(err);
                } finally {
                    tsMarkWatchedBtn.disabled = false;
                    tsMarkWatchedBtn.removeAttribute("aria-busy");
                    tsMarkWatchedBtn.textContent = "✓ İzledim";
                }
            });
        }
    }

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            if (whyModal && !whyModal.hidden) closeWhyRecommendedModal();
            if (requestModal && !requestModal.hidden) closeRequestModal();
            if (watchDateModal && !watchDateModal.hidden) {
                finishWatchDateModal({ cancelled: true, starRating: 0, rating10: 0, hasWatchedDate: false, startDate: "", endDate: "" });
            }
            if (removeConfirmModal && !removeConfirmModal.hidden) {
                finishRemoveConfirmModal(false);
            }
        }
    });
});
