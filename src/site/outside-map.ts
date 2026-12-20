import './core/session';
import { requiredControl, requiredElement } from './core/dom';
import { render, h, shallowReactive } from 'vue';
import FieldOptions from './components/FieldOptions.vue';

// #region 01-input

    // ═══════════════════════════════════════════════════════════
    // DATA (LKAB Kiruna Archive Simplified)
    // ═══════════════════════════════════════════════════════════
    const {DOCS, FIELD_META} = window.KirunaOutsideData;

    const MONTH_SHORT: Record<number,string> = {0:"YEAR",1:"JAN",2:"FEB",3:"MAR",4:"APR",5:"MAY",6:"JUN",7:"JUL",8:"AUG",9:"SEP",10:"OCT",11:"NOV",12:"DEC"};
    const MONTH_FULL: Record<number,string> = {0:"—",1:"January",2:"February",3:"March",4:"April",5:"May",6:"June",7:"July",8:"August",9:"September",10:"October",11:"November",12:"December"};

    function outsideImageBackground(docIdx: number) {
      const id = String(docIdx).padStart(3, '0');
      return 'background-image:url(previews/outside-' + id + '.webp),linear-gradient(90deg,var(--g5) 0%,var(--g4) 45%,var(--g5) 100%);background-size:cover,cover;background-position:center,center;animation:none;';
    }

    const allDocs = [...DOCS].sort((a,b) => a.sk - b.sk);

    const byYear: Record<string, OutsideDoc[]> = {};
    allDocs.forEach(d => { (byYear[d.year] = byYear[d.year]||[]).push(d); });
    const ALL_YEARS = Object.keys(byYear).sort();

    type View = 'expanded' | 'collapsed';
    interface OutsideState {
      filter: string;
      yIdx: number;
      dir: number;
      view: View;
      prevView: View | null;
      activeDocIdx: number | null;
      ovField: string | null;
      pendingCardFocus: number | null;
      pendingGalleryArrival: number | null;
      suppressCardEntranceOnce: boolean;
    }
    const S = shallowReactive<OutsideState>({
      filter:"All", yIdx:0, dir:1, view:"expanded", prevView:null,
      activeDocIdx:null, ovField:null, pendingCardFocus:null,
      pendingGalleryArrival:null, suppressCardEntranceOnce:false
    });

    function init() {
      buildFilter();
      requiredElement('toggle-btn').addEventListener("click", () => {
        const nextView = S.view === "collapsed" ? "expanded" : "collapsed";
        setView(nextView);
        update();
      });
      document.addEventListener("keydown", onKey);

      initTimelineDrag();
      initTimelineWheel();
      initCardDrag();
      initCardNav();
      initCardsWheel();
      initOverviewWheel();
      initZoneHovers();
      syncControls();
      // Workspace supplies the selected document on load. Skip the default cards.
      if (!window.frameElement?.closest('.workspace-arrival')) update();
    }

    // ─── Timeline scrub ──────────────────────────────
    function initTimelineDrag() {
      const row = document.querySelector<HTMLElement>(".track-row");
      if(!row)return;
      let mouseDragging = false, touchActive = false, rect: DOMRect | null = null;

      function yearAtX(x: number) {
        const years = filteredYears();
        if (!years.length || !rect) return 0;
        const p = Math.max(0, Math.min(1, x / rect.width));
        return Math.round(p * (years.length - 1));
      }

      function handleMouseDrag(x: number) {
        if (!mouseDragging || !rect) return;
        let targetIdx = yearAtX(x - rect.left);
        if (targetIdx !== S.yIdx) {
          S.dir = targetIdx > S.yIdx ? 1 : -1;
          S.yIdx = targetIdx;
          S.activeDocIdx = null;
          update();
        }
      }

      row.addEventListener("mousedown", e => {
        if ((e.target as HTMLElement).closest<HTMLElement>(".node")) return;
        rect = row.getBoundingClientRect();
        mouseDragging = true; row.classList.add("dragging");
        handleMouseDrag(e.clientX);
        e.preventDefault();
      });
      window.addEventListener("mousemove", e => handleMouseDrag(e.clientX));
      window.addEventListener("mouseup", () => { mouseDragging = false; if (!touchActive) row.classList.remove("dragging"); });

      // ── Touch: step-by-step scrub (one year per STEP_PX pixels) ──
      let touchLastX = 0, touchAccum = 0, touchStartX = 0, touchMoved = false;
      const STEP_PX = 28;

      row.addEventListener("touchstart", e => {
        rect = row.getBoundingClientRect();
        touchLastX = e.touches[0].clientX;
        touchStartX = touchLastX;
        touchAccum = 0;
        touchMoved = false;
        touchActive = true; row.classList.add("dragging");
        e.preventDefault();
      }, { passive: false });

      row.addEventListener("touchmove", e => {
        if (!touchActive) return;
        const x = e.touches[0].clientX;
        touchAccum += x - touchLastX;
        touchLastX = x;
        if (Math.abs(x - touchStartX) > 8) touchMoved = true;
        const steps = Math.trunc(touchAccum / STEP_PX);
        if (steps !== 0) {
          touchAccum -= steps * STEP_PX;
          const years = filteredYears();
          const newIdx = Math.max(0, Math.min(years.length - 1, S.yIdx + steps));
          if (newIdx !== S.yIdx) {
            S.dir = steps > 0 ? 1 : -1;
            S.yIdx = newIdx;
            S.activeDocIdx = null;
            update();
          }
        }
        e.preventDefault();
      }, { passive: false });

      row.addEventListener("touchend", e => {
        if (touchActive && !touchMoved && rect) {
          const x = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0].clientX : touchStartX;
          const targetIdx = yearAtX(x - rect.left);
          if (targetIdx !== S.yIdx) {
            S.dir = targetIdx > S.yIdx ? 1 : -1;
            S.yIdx = targetIdx;
            S.activeDocIdx = null;
            update();
          }
        }
        touchActive = false; touchAccum = 0; touchMoved = false; if (!mouseDragging) row.classList.remove("dragging");
      });
      row.addEventListener("touchcancel", () => { touchActive = false; touchAccum = 0; touchMoved = false; row.classList.remove("dragging"); });
    }

    function initTimelineWheel() {
      const wrap = document.querySelector<HTMLElement>(".timeline-wrap");
      if(!wrap)return;
      let accumDelta = 0;
      let lastChange = 0;
      const THRESHOLD = 90;   // px to accumulate before stepping
      const MIN_GAP = 160;    // ms minimum between steps
      const PER_EVENT_CAP = 24; // clamp individual wheel event delta

      wrap.addEventListener("wheel", e => {
        const raw = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (!raw) return; e.preventDefault();
        accumDelta += Math.sign(raw) * Math.min(Math.abs(raw), PER_EVENT_CAP);
        const now = Date.now();
        if (Math.abs(accumDelta) >= THRESHOLD && now - lastChange >= MIN_GAP) {
          const direction = accumDelta > 0 ? 1 : -1;
          accumDelta = 0; lastChange = now;
          const years = filteredYears();
          if (direction > 0 && S.yIdx < years.length - 1) {
            S.dir = 1; S.yIdx++; S.activeDocIdx = null; update();
          } else if (direction < 0 && S.yIdx > 0) {
            S.dir = -1; S.yIdx--; S.activeDocIdx = null; update();
          }
        }
      }, { passive: false });
    }

    // ─── Card Viewport Logic ───────────────────────────
    function initCardDrag() {
      const vp = requiredElement("cards-vp");
      let drag: {front:HTMLElement | null;x:number;y:number;left:number;top:number;axis:'x' | 'y' | null} | null = null;

      vp.addEventListener("mousedown", e => {
        if (e.button !== 0) return;
        const front = (e.target as HTMLElement).closest<HTMLElement>(".card-front");
        drag = { front, x: e.clientX, y: e.clientY, left: vp.scrollLeft, top: front?.scrollTop??0, axis: null };
        vp.classList.add("dragging");
        document.body.style.userSelect = "none";
      });
      window.addEventListener("mousemove", e => {
        if (!drag) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.axis) {
          if (Math.hypot(dx, dy) <= 5) return;
          drag.axis = drag.front && Math.abs(dy) > Math.abs(dx) ? "y" : "x";
        }
        if (drag.axis === "y" && drag.front) drag.front.scrollTop = drag.top - dy;
        else vp.scrollLeft = drag.left - dx;
      });
      function endDrag() {
        if (!drag) return;
        drag = null;
        vp.classList.remove("dragging");
        document.body.style.userSelect = "";
      }
      window.addEventListener("mouseup", endDrag);
      window.addEventListener("blur", endDrag);
      vp.addEventListener("scroll", checkCardViewportStates, {passive: true});
    }

    function scrollOneCard(direction: number) {
      const vp = requiredElement("cards-vp");
      const card = vp.querySelector<HTMLElement>(".event-card");
      if (!card) return;
      const step = card.offsetWidth + parseFloat(getComputedStyle(vp).columnGap);
      vp.scrollBy({ left: direction * step, behavior: "smooth" });
    }

    function initCardNav() {
      requiredElement('nav-left').addEventListener("click", () => scrollOneCard(-1));
      requiredElement('nav-right').addEventListener("click", () => scrollOneCard(1));
    }

    // New Dual Side Mask & Arrow Sync
    function checkCardViewportStates() {
      if (S.view !== "expanded") return;
      const vp = requiredElement("cards-vp");
      const leftBtn = requiredControl('nav-left', HTMLButtonElement);
      const rightBtn = requiredControl('nav-right', HTMLButtonElement);

      const scrollL = vp.scrollLeft;
      const maxScroll = vp.scrollWidth - vp.clientWidth;

      // 1. Arrow Visibility
      scrollL > 10 ? leftBtn.classList.remove("hidden") : leftBtn.classList.add("hidden");
      scrollL < maxScroll - 10 && maxScroll > 0 ? rightBtn.classList.remove("hidden") : rightBtn.classList.add("hidden");

      // 2. Dual Side Gradient Masking
      // We calculate percentage for CSS mask-image
      const maskRange = 80; // pixels for fade
      const leftFade = Math.min(maskRange, scrollL);
      const rightFade = Math.min(maskRange, maxScroll - scrollL);

      vp.style.setProperty("--mask-left", `${(leftFade / vp.clientWidth) * 100}%`);
      vp.style.setProperty("--mask-right", `${100 - (rightFade / vp.clientWidth) * 100}%`);
    }

    function buildFilter() {
      const btn  = requiredControl('yb-filter-btn', HTMLButtonElement);
      const drop = requiredElement("yf-dropdown");

      function rebuildOptions() {
        render(h(FieldOptions, { selected: S.filter, fields: FIELD_META, onChoose: applyFilter }), drop);
      }

      function applyFilter(f: string) {
        S.filter = f; S.yIdx = 0; S.dir = 0; S.activeDocIdx = null;
        btn.classList.remove("open"); drop.classList.remove("open");
        syncFilterBtn();
        rebuildOptions();
        update();
      }

      function toggle(e: MouseEvent) {
        e.stopPropagation();
        const opening = !drop.classList.contains("open");
        btn.classList.toggle("open", opening);
        drop.classList.toggle("open", opening);
        if (opening) rebuildOptions();
      }

      btn.addEventListener("click", toggle);
      document.addEventListener("click", e => {
        if (!requiredElement("yb-filter").contains(e.target as Node)) {
          btn.classList.remove("open"); drop.classList.remove("open");
        }
      });

      syncFilterBtn();
      rebuildOptions();
    }

    function syncFilterBtn() {
      const dot   = document.getElementById("yf-dot");
      const label = document.getElementById("yf-label");
      if (!dot || !label) return;
      if (S.filter === "All") {
        dot.style.background = "var(--g4)";
        label.textContent = "All fields";
      } else {
        dot.style.background = FIELD_META[S.filter].color;
        label.textContent = S.filter;
      }
    }

    function filteredYears() {
      if (S.filter === "All") return ALL_YEARS;
      return ALL_YEARS.filter(yr => byYear[yr].some(d => d.field === S.filter));
    }

    function docsForYear(yr: string) {
      const docs = byYear[yr] || [];
      return S.filter === "All" ? docs : docs.filter(d => d.field === S.filter);
    }

    function getOutsideHudState() {
      const years = filteredYears();
      if (!years.length) {
        return {
          startYear: null,
          endYear: null,
          count: 0,
          activeYear: null,
          activeCount: 0,
          filter: S.filter,
          view: S.view
        };
      }
      const activeIndex = Math.max(0, Math.min(S.yIdx, years.length - 1));
      const activeYear = years[activeIndex];
      const count = years.reduce((sum, yr) => sum + docsForYear(yr).length, 0);
      return {
        startYear: Number(years[0]),
        endYear: Number(years[years.length - 1]),
        count,
        activeYear: Number(activeYear),
        activeCount: docsForYear(activeYear).length,
        filter: S.filter,
        view: S.view
      };
    }

    function notifyOutsideHudChange() {
      try {
        if (window.parent && typeof window.parent.refreshTimeline2Hud === "function") {
          window.parent.refreshTimeline2Hud(getOutsideHudState());
        }
      } catch (err) {}
    }

    window.getOutsideHudState = getOutsideHudState;

    function syncControls() {
      syncFilterBtn();
      requiredElement("main-area").dataset.view = S.view;
      requiredElement('toggle-btn').dataset.view = S.view;
      requiredElement("toggle-label").textContent = S.view === "collapsed" ? "Expand cards" : "Collapse cards";
      const fieldBar = document.getElementById("field-bar");
      if (fieldBar) fieldBar.style.display = S.view === "collapsed" ? "flex" : "none";
    }

    function setView(view: View) {
      S.prevView = S.view;
      S.view = view;
      window.parent.parent.KirunaRoutes?.update('timeline2',{
        source:'outside',view:view==='expanded'?'cards':'overview',year:Number(filteredYears()[S.yIdx])||null,event:S.activeDocIdx??null
      });
      syncControls();
    }

// #endregion

// #region 02-interactions
    // ─── Interaction Logic ──────────────────────────────────
    function openOverviewEvent(doc: OutsideDoc) {
      S.activeDocIdx = doc.idx; // Persistent selection
      S.pendingCardFocus = doc.idx;
      setView("expanded");
      update();
    }

    function applyCardFocus() {
      const vp = requiredElement("cards-vp");
      if (S.pendingCardFocus != null) {
        const docIdx = S.pendingCardFocus;
        const card = vp.querySelector<HTMLElement>(`[data-doc-idx="${docIdx}"]`);
        S.pendingCardFocus = null;
        if (card) {
          requestAnimationFrame(() => {
            centerOutsideDocCard(docIdx, S.pendingGalleryArrival === docIdx ? "auto" : "smooth");
          });
        }
      }
    }

    function centerOutsideDocCard(docIdx: number, behavior: ScrollBehavior = "smooth") {
      const vp = document.getElementById("cards-vp");
      const card = vp ? vp.querySelector<HTMLElement>(`[data-doc-idx="${Number(docIdx)}"]`) : null;
      if (!vp || !card) return false;
      vp.querySelectorAll<HTMLElement>(".event-card.is-active").forEach(el => {
        if (el !== card) el.classList.remove("is-active");
      });
      card.classList.add("is-active");
      S.activeDocIdx = Number(docIdx);
      const target = card.offsetLeft + (card.offsetWidth / 2) - (vp.clientWidth / 2);
      vp.scrollTo({ left: Math.max(0, target), behavior });
      return true;
    }

    function scheduleOutsideGalleryArrivalFlip(docIdx: number) {
      const targetIdx = Number(docIdx);
      let completed = false;
      const reveal = () => {
        if (completed) return true;
        const vp = requiredElement("cards-vp");
        const card = vp ? vp.querySelector<HTMLElement>(`[data-doc-idx="${targetIdx}"]`) : null;
        if (!card) return false;
        completed = true;
        vp.querySelectorAll<HTMLElement>(".event-card.flipped").forEach(el => {
          if (el !== card) el.classList.remove("flipped");
        });
        card.classList.add("is-active", "flipped");
        centerOutsideDocCard(targetIdx, "auto");
        setTimeout(() => {
          const currentVp = document.getElementById("cards-vp");
          const currentCard = currentVp ? currentVp.querySelector<HTMLElement>(`[data-doc-idx="${targetIdx}"]`) : card;
          if (currentCard) {
            currentCard.classList.remove("flipped");
            currentCard.classList.add("is-active");
          }
          S.activeDocIdx = targetIdx;
          if (S.pendingGalleryArrival === targetIdx) S.pendingGalleryArrival = null;
        }, 760);
        return true;
      };
      [120, 320, 620, 920].forEach(delay => {
        setTimeout(() => {
          reveal();
        }, delay);
      });
    }

    let _prevYear: string | null = null;

    function update(fromWorkspace = false) {
      const years = filteredYears();
      if (S.yIdx >= years.length) S.yIdx = 0;
      const activeYear = years[S.yIdx] || null;
      const docs = activeYear ? docsForYear(activeYear) : [];

      // Synchronize user-driven year changes without overwriting a pending deep link on initialization.
      if (_prevYear !== null) {
        const routes = window.parent.parent.KirunaRoutes;
        const route = routes?.parse(new URL(window.parent.parent.location.href));
        if (route?.page === 'timeline2' && route.source === 'outside') {
          routes.update('timeline2', {year: activeYear ? Number(activeYear) : null, event: S.activeDocIdx ?? null});
        }
      }

      // Reset field filter when year changes
      if (activeYear !== _prevYear) {
        S.ovField = null;
        _prevYear = activeYear;
      }

      syncControls();
      renderTimeline(years, S.yIdx);

      // Animate yb-year number smoothly
      const ybYear = requiredElement("yb-year");
      const nextYr = activeYear || "—";
      if (fromWorkspace) {
        ybYear.textContent = nextYr;
      } else if (ybYear.textContent !== nextYr) {
        ybYear.style.opacity = "0";
        ybYear.style.transform = "translateY(3px)";
        requestAnimationFrame(() => requestAnimationFrame(() => {
          ybYear.textContent = nextYr;
          ybYear.style.opacity = "1";
          ybYear.style.transform = "translateY(0)";
        }));
      }

      setYearStats(docs);
      setWatermark(activeYear, fromWorkspace);
      renderDensity(activeYear, years, fromWorkspace);

      if (S.view === "collapsed") {
        const animateRows = (S.prevView === "expanded" && S.view === "collapsed");
        renderOverview(activeYear, docs, animateRows, fromWorkspace);
      } else {
        const cardDir = (S.prevView === "collapsed" && S.view === "expanded") ? "fromEvents" : S.dir;
        renderCards(docs, cardDir);
      }

      notifyOutsideHudChange();
    }

// #endregion

// #region 03-rendering
    // ─── Rendering ──────────────────────────────────────────
    let _tlYearsKey: string | null = null;

    function renderTimeline(years: string[], activeIdx: number) {
      const nr     = requiredElement("nodes-row");
      const labels = requiredElement("year-labels");
      const yearsKey = years.join(",");

      const maxCount = Math.max(1, ...ALL_YEARS.map(y => (byYear[y]||[]).length));

      // Rebuild DOM only when the year list changes (e.g. filter change)
      if (yearsKey !== _tlYearsKey) {
        _tlYearsKey = yearsKey;

        nr.innerHTML = "";
        labels.innerHTML = "";

        years.forEach((yr, i) => {
          // Geometric tick node — height proportional to event count
          const btn = document.createElement("button");
          btn.className = "node";
          btn.dataset.i = String(i);
          const count = (byYear[yr] || []).length;
          const baseH = count === 0 ? 4 : Math.max(5, Math.round(5 + (count / maxCount) * 28));
          btn.dataset.baseH = String(baseH);
          btn.style.height = baseH + "px";
          btn.onclick = () => { S.dir = i > S.yIdx ? 1 : -1; S.yIdx = i; S.activeDocIdx = null; update(); };
          nr.appendChild(btn);

          // Year label — percentage-positioned so it adapts to any container width
          const lbl = document.createElement("div");
          lbl.className = "yr-lbl";
          lbl.dataset.i = String(i);
          lbl.textContent = yr.slice(2); // "2004" → "04"
          const n = years.length;
          lbl.style.left = (n > 1 ? i / (n - 1) * 100 : 50) + '%';
          lbl.style.top  = '2px';
          lbl.style.cursor = 'pointer';
          lbl.onclick = () => { S.dir = i > S.yIdx ? 1 : -1; S.yIdx = i; S.activeDocIdx = null; update(); };
          labels.appendChild(lbl);
        });
      }

      // Update tick heights and active state
      Array.from(nr.children as HTMLCollectionOf<HTMLElement>).forEach((btn, i) => {
        const isActive = i === activeIdx;
        const wasActive = btn.classList.contains("active");
        const baseH = Number(btn.dataset.baseH) || 6;
        if (isActive && !wasActive) {
          btn.className = "node active";
          btn.style.height = "36px";
        } else if (!isActive && wasActive) {
          btn.className = "node";
          btn.style.height = baseH + "px";
        }
      });

      // Update label visibility — always show active year; hide milestone if too close to active
      Array.from(labels.children).forEach((lbl, i) => {
        lbl.className = (i === activeIdx) ? "yr-lbl active" : "yr-lbl";
      });
    }

    function renderOverview(activeYear: string | null, docs: OutsideDoc[], animated = false, fromWorkspace = false) {
      const panel = requiredElement("overview-panel"); panel.innerHTML = "";
      const fieldBarRow = document.getElementById("field-comp-row");
      if (fieldBarRow) fieldBarRow.innerHTML = "";

      if (!docs.length) { panel.innerHTML = `<div class="empty-state">No matches</div>`; return; }

      const counts: Record<string,number> = {}; docs.forEach(d => counts[d.field] = (counts[d.field]||0)+1);
      const sorted = Object.entries(counts).sort((a,b)=>b[1]-a[1]);

      // Field composition bar with click-to-filter — rendered into fixed field-bar
      const barHTML = sorted.map(([f,n]) => {
        const isA = S.ovField === f, isDim = S.ovField && !isA;
        return `<div class="cat-seg${isA?' seg-active':''}${isDim?' seg-dim':''}" data-field="${window.KirunaText.escape(f)}" style="flex:${n};background:${FIELD_META[f].color}" title="${window.KirunaText.escape(f)}: ${n}"></div>`;
      }).join("");
      const lgHTML = sorted.map(([f,n]) => {
        const isA = S.ovField === f, isDim = S.ovField && !isA;
        return `<span class="cat-lg-item${isA?' lg-active':''}${isDim?' lg-dim':''}" data-field="${window.KirunaText.escape(f)}"><span class="cat-lg-dot" style="background:${FIELD_META[f].color}"></span><span>${window.KirunaText.escape(f)}</span><span class="cat-lg-num">${n}</span></span>`;
      }).join("");
      if (fieldBarRow) {
        fieldBarRow.innerHTML = `
          <div class="ov-section-title ov-section-title--inline">Field</div>
          <div class="cat-bar">${barHTML}</div>
          <div class="cat-legend">${lgHTML}</div>`;

        const toggleField = (f: string) => {
          S.ovField = (S.ovField === f) ? null : f;
          renderOverview(activeYear, docs);
        };
        fieldBarRow.querySelectorAll<HTMLElement>(".cat-seg").forEach(el => el.onclick = () => toggleField(el.dataset.field??''));
        fieldBarRow.querySelectorAll<HTMLElement>(".cat-lg-item").forEach(el => el.onclick = () => toggleField(el.dataset.field??''));
      }

      // Event list — filtered by S.ovField if set
      const visible = S.ovField ? docs.filter(d => d.field === S.ovField) : docs;
      const list = document.createElement("div"); list.className = "ov-event-list";
      visible.forEach((d, i) => {
        const row = document.createElement("button");
        row.className = "ov-event-row" + (S.activeDocIdx === d.idx ? " is-active" : "");
        row.dataset.docIdx = String(d.idx);
        row.innerHTML = `
          <div class="ov-ev-date">${MONTH_SHORT[d.month]} · ${d.year}</div>
          <div class="ov-ev-field"><span class="ov-ev-field-dot" style="background:${FIELD_META[d.field].color}"></span><span>${window.KirunaText.escape(d.field)}</span></div>
          <div class="ov-ev-title">${window.KirunaText.escape(d.title)}</div>
          <span class="ov-ev-actor">${window.KirunaText.escape(d.actor)}</span><span class="ov-ev-link">Open</span>
          <button class="ov-ev-gallery" data-outside-idx="${d.idx}">View in Gallery <span class="icon-out" aria-hidden="true"></span></button>`;
        if (d.imported) row.querySelector(".ov-ev-gallery")?.remove();
        if (fromWorkspace) {
          row.style.opacity = "1";
          if (d.idx === S.activeDocIdx) row.classList.add("workspace-target");
        } else if (animated) {
          const delay = Math.min(i, 12) * 0.045;
          row.style.animation = `rowEnter .42s var(--ease-spring) ${delay}s both`;
        } else {
          row.style.animation = `rowEnter .38s var(--ease-spring) both`;
        }
        row.onclick = () => openOverviewEvent(d);
        // View in Gallery button — open gallery without navigating to card view
        const galleryBtn = row.querySelector<HTMLElement>(".ov-ev-gallery");
        if (galleryBtn) {
          galleryBtn.onclick = (e) => {
            e.stopPropagation();
            try { window.parent.parent.openGalleryItem("outside", d.idx); } catch(err) {}
          };
        }
        list.appendChild(row);
      });
      panel.appendChild(list);
    }

    let _cardsExitTimer: ReturnType<typeof setTimeout> | null = null;
    let _cardsQueued: {docs:OutsideDoc[];dir:number | 'fromEvents'} | null = null;

    function renderCards(docs: OutsideDoc[], dir: number | 'fromEvents') {
      const vp = requiredElement("cards-vp");
      // If no existing cards, inject immediately
      if (S.suppressCardEntranceOnce || !vp.children.length || dir === 0 || dir === "fromEvents") {
        _injectCards(vp, docs, dir);
        return;
      }
      // Queue the next render; if exit already running, just update the queue
      _cardsQueued = { docs, dir };
      if (_cardsExitTimer) return;

      // Animate current cards out
      const exitAnim = dir > 0 ? "exitLeft" : "exitRight";
      Array.from(vp.children as HTMLCollectionOf<HTMLElement>).forEach((c, i) => {
        c.style.pointerEvents = "none";
        c.style.animation = `${exitAnim} .16s var(--ease) ${Math.min(i,4)*0.01}s both`;
      });
      _cardsExitTimer = setTimeout(() => {
        _cardsExitTimer = null;
        const next = _cardsQueued || { docs, dir };
        _cardsQueued = null;
        _injectCards(vp, next.docs, next.dir);
      }, 200);
    }

    function _injectCards(vp: HTMLElement, docs: OutsideDoc[], dir: number | 'fromEvents') {
      const suppressEntrance = !!S.suppressCardEntranceOnce;
      vp.classList.toggle("gallery-arrival-prep", suppressEntrance);
      vp.innerHTML = "";
      vp.scrollLeft = 0;
      const anim = dir === "fromEvents" ? "enterSlideIn" : dir > 0 ? "enterRight" : dir < 0 ? "enterLeft" : "enterFade";

      // Cards with a month label (month > 0) go left, sorted Jan→Dec.
      // Cards with no month (month === 0) go right, preserving original order.
      const withMonth    = docs.filter(d => d.month > 0).sort((a, b) => a.month - b.month);
      const withoutMonth = docs.filter(d => d.month === 0);
      docs = [...withMonth, ...withoutMonth];

      docs.forEach((doc, i) => {
        const card = document.createElement("div");
        card.className = "event-card" + (S.activeDocIdx === doc.idx ? " is-active" : "") + (S.pendingGalleryArrival === doc.idx ? " flipped" : "");
        card.dataset.docIdx = String(doc.idx);
        const staggerDelay = dir === "fromEvents" ? Math.min(i, 10) * 0.055 : Math.min(i, 8) * 0.025;
        if (suppressEntrance) {
          card.style.animation = "none";
          card.style.opacity = "1";
          card.style.transform = "none";
        } else {
          card.style.animation = `${anim} .38s var(--ease-spring) ${staggerDelay}s both`;
        }

        const fm = FIELD_META[doc.field];
        card.style.setProperty("--field-color", fm.color);
        card.innerHTML = `
          <div class="card-flip-inner">
            <div class="card-front">
              <div class="card-head">
                <div class="card-head-top">
                  <span class="card-head-left"><span class="card-field-dot"></span><span class="card-mo-day">${MONTH_FULL[doc.month]}</span></span>
                  <span class="card-index">№ ${String(doc.idx).padStart(3,"0")}</span>
                </div>
              </div>
              <div class="card-body">
                <div class="card-pills"><span class="pill pill-field">${window.KirunaText.escape(doc.field)}</span><span class="pill pill-label">${window.KirunaText.escape(doc.label)}</span></div>
                <div class="card-title">${window.KirunaText.escape(doc.title)}</div>
                <div class="card-actor"><span>${window.KirunaText.escape(doc.actor)}</span></div>
                <div class="${doc.desc ? "card-desc" : "card-no-desc"}">${window.KirunaText.escape(doc.desc || "")}</div>
              </div>
            </div>
            <div class="card-back">
              <button class="card-back-close" title="Close">✕</button>
              <div class="card-back-img" style="${doc.imported?'':outsideImageBackground(doc.idx)}"></div>
              <div class="card-back-title">${window.KirunaText.escape(doc.title)}</div>
              <button class="card-back-btn">View in Gallery <span class="icon-out" aria-hidden="true"></span></button>
            </div>
          </div>`;

        if (doc.imported) card.querySelector('.card-back-btn')?.remove();
        let startX = 0, startY = 0;
        card.onmousedown  = (e) => { startX = e.clientX; startY = e.clientY; card.classList.add("is-pressing"); };
        card.onmouseleave = ()  => card.classList.remove("is-pressing");
        card.onmouseup    = ()  => card.classList.remove("is-pressing");
        card.ontouchstart = (e) => { startX = e.touches[0].clientX; startY = e.touches[0].clientY; card.classList.add("is-pressing"); };
        card.ontouchend = card.ontouchcancel = ()  => card.classList.remove("is-pressing");
        card.onclick = (e) => {
          if (doc.imported) return;
          if (Math.hypot(e.clientX - startX, e.clientY - startY) > 5) return;
          // If clicking the gallery button on back, let it handle itself
          if ((e.target as HTMLElement).closest<HTMLElement>(".card-back-btn")) return;
          card.classList.remove("is-pressing");
          // If already flipped, flip back; otherwise flip all and flip this
          if (card.classList.contains("flipped")) {
            card.classList.remove("flipped", "is-active");
            S.activeDocIdx = null;
          } else {
            vp.querySelectorAll<HTMLElement>(".event-card").forEach(c => { c.classList.remove("is-active", "flipped"); });
            card.classList.add("is-active", "flipped");
            S.activeDocIdx = doc.idx;
          }
        };
        // View in Gallery
        const galleryBtn = card.querySelector<HTMLElement>(".card-back-btn");
        if (galleryBtn) galleryBtn.onclick = (e) => {
          e.stopPropagation();
          try { window.parent.parent.openGalleryItem("outside", doc.idx); } catch(err) {}
        };
        vp.appendChild(card);
      });

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          applyCardFocus();
          checkCardViewportStates();
          if (suppressEntrance) {
            requestAnimationFrame(() => {
              vp.classList.remove("gallery-arrival-prep");
              S.suppressCardEntranceOnce = false;
            });
          }
        });
      });
    }

    function setYearStats(docs: OutsideDoc[]) {
      const el = requiredElement("yb-stats");
      if (!docs.length) { el.innerHTML = ""; return; }
      const fields = new Set(docs.map(d => d.field)).size;
      const actors = new Set(docs.map(d => d.actor)).size;
      el.innerHTML = `
        <span class="yb-stat"><span class="yb-stat-num">${docs.length}</span><span class="yb-stat-lbl">documents</span></span>
        <span class="yb-stat"><span class="yb-stat-num">${fields}</span><span class="yb-stat-lbl">fields</span></span>
        <span class="yb-stat"><span class="yb-stat-num">${actors}</span><span class="yb-stat-lbl">actors</span></span>`;
    }

    let _wmYear: string | null = null;
    function setWatermark(yr: string | null, instant = false) {
      if (yr === _wmYear) return;
      _wmYear = yr;
      const wm = requiredElement("watermark");
      if(instant) { wm.textContent = yr || ""; return; }
      wm.style.opacity = "0";
      setTimeout(() => { wm.textContent = yr || ""; wm.style.opacity = "1"; }, 120);
    }

    function renderDensity(activeYear: string | null, activeYears: string[], instant = false) {
      const chart = requiredElement("density-chart"); chart.innerHTML = "";
      const counts = ALL_YEARS.map(yr => ({ yr, n: docsForYear(yr).length }));
      const maxN = Math.max(1, ...counts.map(c => c.n));
      // Bubble size: min 4px diameter for 0 events, max 36px for maxN
      const MIN_D = 4, MAX_D = 36;

      counts.forEach(({yr, n}) => {
        const bw = document.createElement("div");
        bw.className = "density-bubble-wrap" + (yr === activeYear ? " active" : "") + (!activeYears.includes(yr) ? " dim" : "");
        if (instant) bw.classList.add("instant");
        const d = n === 0 ? MIN_D : Math.round(MIN_D + (n / maxN) * (MAX_D - MIN_D));
        bw.innerHTML = `<div class="density-bubble" style="width:${d}px;height:${d}px"></div><div class="density-tooltip">${yr} · ${n} events</div>`;
        bw.onclick = () => {
          const idx = activeYears.indexOf(yr);
          if (idx >= 0) { S.dir = idx > S.yIdx ? 1 : -1; S.yIdx = idx; S.activeDocIdx = null; update(); }
        };
        chart.appendChild(bw);
      });

      // Drag-to-scrub on density-wrap
      initDensityDrag();
    }

// #endregion

// #region 04-keyboard
    // ─── Focus tracking for keyboard zones ─────────────────
    // Zones: "timeline" | "cards" | "events" | "none"
    let _kbZone = "timeline";

    function setKbZone(zone: string) {
      _kbZone = zone;
      // Visual feedback
      document.querySelector<HTMLElement>(".density-wrap")?.classList.remove("kb-focus");
      requiredElement("cards-container").classList.toggle("kb-focus", zone === "cards");
      const op = document.getElementById("overview-panel");
      if (op) op.classList.toggle("kb-focus", zone === "events");
    }

    // Mouse-enter sets zone
    function initZoneHovers() {
      document.querySelector<HTMLElement>(".timeline-wrap")?.addEventListener("mouseenter", () => setKbZone("timeline"));
      document.querySelector<HTMLElement>(".density-wrap")?.addEventListener("mouseenter", () => setKbZone("none"));
      requiredElement("cards-container").addEventListener("mouseenter", () => setKbZone("cards"));
      requiredElement("overview-panel").addEventListener("mouseenter", () => setKbZone("events"));
    }

    function onKey(e: KeyboardEvent) {
      const years = filteredYears();
      const key = e.key;

      // ── Timeline zone: left/right navigate years ──
      if (_kbZone === "timeline") {
        if (key === "ArrowRight" && S.yIdx < years.length - 1) { S.dir = 1; S.yIdx++; S.activeDocIdx = null; update(); e.preventDefault(); }
        else if (key === "ArrowLeft" && S.yIdx > 0) { S.dir = -1; S.yIdx--; S.activeDocIdx = null; update(); e.preventDefault(); }
        return;
      }

      // ── Cards zone: left/right scroll cards viewport ──
      if (_kbZone === "cards" && S.view === "expanded") {
        if (key === "ArrowRight") { scrollOneCard(1); e.preventDefault(); }
        else if (key === "ArrowLeft") { scrollOneCard(-1); e.preventDefault(); }
        return;
      }

      // ── Events (overview) zone: up/down scroll list ──
      if (_kbZone === "events" && S.view === "collapsed") {
        const panel = requiredElement("overview-panel");
        if (key === "ArrowDown") { panel.scrollBy({ top: 80, behavior: "smooth" }); e.preventDefault(); }
        else if (key === "ArrowUp") { panel.scrollBy({ top: -80, behavior: "smooth" }); e.preventDefault(); }
        return;
      }
    }

    // ─── Density drag-to-scrub ──────────────────────────────
    let _densityDragInit = false;
    function initDensityDrag() {
      if (_densityDragInit) return;
      _densityDragInit = true;
      const wrap = document.querySelector<HTMLElement>(".density-wrap");
      if(!wrap)return;
      let dragging = false;
      let accumD = 0, lastStep = 0;
      const STEP_PX = 28, MIN_GAP = 140;

      wrap.addEventListener("mousedown", e => {
        if ((e.target as HTMLElement).closest<HTMLElement>(".density-bubble-wrap")) return; // clicks handled by onclick
        dragging = true; accumD = 0;
        wrap.classList.add("dragging");
        e.preventDefault();
      });
      window.addEventListener("mousemove", e => {
        if (!dragging) return;
        accumD += e.movementX;
        const now = Date.now();
        if (Math.abs(accumD) >= STEP_PX && now - lastStep >= MIN_GAP) {
          const dir = accumD < 0 ? 1 : -1;
          accumD = 0; lastStep = now;
          stepYear(dir);
        }
      });
      window.addEventListener("mouseup", () => { dragging = false; wrap.classList.remove("dragging"); });

    }

    function stepYear(dir: number) {
      const years = filteredYears();
      if (dir > 0 && S.yIdx < years.length - 1) { S.dir = 1; S.yIdx++; S.activeDocIdx = null; update(); }
      else if (dir < 0 && S.yIdx > 0) { S.dir = -1; S.yIdx--; S.activeDocIdx = null; update(); }
    }

    function initOverviewWheel() {
      const panel = requiredElement("overview-panel");
      panel.addEventListener("wheel", e => {
        if (S.view !== "collapsed") return;
        const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        if (!delta) return;
        e.preventDefault();
        panel.scrollBy({ top: delta });
      }, { passive: false });
    }

    function initCardsWheel() {
      const container = requiredElement("cards-container");
      const vp = requiredElement("cards-vp");
      container.addEventListener("wheel", e => {
        if (S.view !== "expanded") return;
        if (document.documentElement.classList.contains("embedded-phone")) return;
        const front = (e.target as HTMLElement).closest<HTMLElement>(".card-front");
        // Keep vertical trackpad and wheel motion inside a long card, even at its edges.
        if (front && front.scrollHeight > front.clientHeight && Math.abs(e.deltaY) > Math.abs(e.deltaX)) return;
        const delta = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (!delta) return;
        e.preventDefault();
        vp.scrollBy({ left: delta });
      }, { passive: false });
    }

    window.getOutsideSearchIndex = function() {
      return allDocs.map(doc => ({
        idx: doc.idx,
        title: doc.title,
        actor: doc.actor,
        field: doc.field,
        label: doc.label,
        desc: doc.desc || "",
        year: Number(doc.year),
        rawDate: doc.rawDate,
        color: FIELD_META[doc.field] ? FIELD_META[doc.field].color : "#86868b"
      }));
    };

    function selectOutsideDoc(docIdx: number) {
      const target = allDocs.find(doc => doc.idx === Number(docIdx));
      if (!target) return null;

      S.filter = "All";
      S.ovField = null;

      const years = filteredYears();
      const targetYear = String(target.year);
      const targetYearIdx = Math.max(0, years.indexOf(targetYear));

      S.dir = targetYearIdx >= S.yIdx ? 1 : -1;
      S.yIdx = targetYearIdx;
      S.activeDocIdx = target.idx;
      return target;
    }

    window.openOutsideDocSearch = function(docIdx, fromWorkspace = false) {
      const target = selectOutsideDoc(docIdx);
      if (!target) {
        if (fromWorkspace) update();
        return false;
      }

      setView("collapsed");
      update(fromWorkspace);

      const positionRow = () => {
        const panel = document.getElementById("overview-panel");
        const row = panel ? panel.querySelector<HTMLElement>(`[data-doc-idx="${target.idx}"]`) : null;
        if (row) {
          if (fromWorkspace) window.parent.parent.showWorkspaceReturn?.(row);
          row.scrollIntoView({ block: "center", behavior: fromWorkspace ? "instant" : "smooth" });
        }
      };
      if (fromWorkspace) positionRow();
      else requestAnimationFrame(positionRow);

      return true;
    };

    window.applyOutsideYearRoute = function(year, view) {
      S.filter = 'All';
      const idx = filteredYears().indexOf(String(year));
      if (idx >= 0) S.yIdx = idx;
      S.activeDocIdx = null;
      S.ovField = null;
      setView(view === 'cards' ? 'expanded' : 'collapsed');
      update();
    };

    window.openOutsideCards = function() {
      setView("expanded");
      update();
    };

    /* Gallery → Outside Map: go straight to the expanded card view. */
    window.openOutsideDocFromGallery = function(docIdx) {
      const target = selectOutsideDoc(docIdx);
      if (!target) return false;
      S.pendingCardFocus = target.idx;
      S.pendingGalleryArrival = target.idx;
      S.suppressCardEntranceOnce = true;

      setView("expanded");
      update();
      scheduleOutsideGalleryArrivalFlip(target.idx);

      return true;
    };

    init();

// #endregion
