const MANIFEST_URL = "./fonts-manifest.json";

const FILTERS = [
  { id: "All", label: "All" },
  { id: "Bangla", label: "Bangla" },
  { id: "Latin", label: "Latin" },
  { id: "Display", label: "Display" },
  { id: "Mono", label: "Mono" },
];

const PRESETS = [
  {
    id: "bangla",
    label: "বাংলা যুক্তাক্ষর",
    text: "আমার সোনার বাংলা — ক্ষ, জ্ঞ, ন্ত্র, স্ক্র, কৃষ্ণ, ৳ ১,২৩৪.৫৬",
  },
  {
    id: "pangram",
    label: "English pangram",
    text: "The quick brown fox jumps over the lazy dog. 0123456789",
  },
  {
    id: "ui",
    label: "UI labels",
    text: "Release v1.0.0 · Publish changes · ৳1,234.56",
  },
];

const GENERIC_FAMILIES = new Set(["serif", "sans-serif", "monospace", "system-ui", "cursive", "fantasy"]);
const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const BANGLA_RANGE = /[\u0980-\u09FF]/;

const state = {
  manifest: null,
  fonts: [],
  filtered: [],
  activeFilter: "All",
  query: "",
  testerFontId: null,
  activePreset: null,
  drawerFontId: null,
  drawerOpen: false,
  lastFocus: null,
  snackbarTimer: 0,
};

const copyTimers = new WeakMap();
const originalButtonMarkup = new WeakMap();

const els = {
  filterChips: document.getElementById("filter-chips"),
  libraryCount: document.getElementById("library-count"),
  resultsStatus: document.getElementById("results-status"),
  searchInput: document.getElementById("search-input"),
  searchClear: document.getElementById("search-clear"),
  fontGrid: document.getElementById("font-grid"),
  emptyState: document.getElementById("empty-state"),
  errorState: document.getElementById("error-state"),
  errorMessage: document.getElementById("error-message"),
  presetChips: document.getElementById("preset-chips"),
  testerFont: document.getElementById("tester-font"),
  testerText: document.getElementById("tester-text"),
  testerSize: document.getElementById("tester-size"),
  testerSizeValue: document.getElementById("tester-size-value"),
  testerPreview: document.getElementById("tester-preview"),
  testerMeta: document.getElementById("tester-meta"),
  testerHowto: document.getElementById("tester-howto"),
  drawerLayer: document.getElementById("drawer-layer"),
  drawer: document.getElementById("drawer"),
  drawerTitle: document.getElementById("drawer-title"),
  drawerSubtitle: document.getElementById("drawer-subtitle"),
  drawerBody: document.getElementById("drawer-body"),
  drawerClose: document.getElementById("drawer-close"),
  snackbar: document.getElementById("snackbar"),
};

const initialSkeleton = els.fontGrid.innerHTML;
const initialEmptyTitle = els.emptyState.querySelector("h3")?.textContent || "";
const initialEmptyText = els.emptyState.querySelector("p")?.textContent || "";

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
}

function icon(name, extraClass = "") {
  return `<svg class="icon${extraClass ? ` ${extraClass}` : ""}" aria-hidden="true" focusable="false"><use href="#i-${name}"></use></svg>`;
}

function isReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getFont(fontId) {
  return state.fonts.find((font) => font.id === fontId) || null;
}

function usesBangla(font) {
  return Array.isArray(font.scripts) && font.scripts.includes("Bangla");
}

function containsBangla(text) {
  return BANGLA_RANGE.test(text);
}

function formatKb(kb) {
  if (!Number.isFinite(Number(kb))) return "\u2014";
  const value = Number(kb);
  if (value >= 1000) return `${(value / 1024).toFixed(2)} MB`;
  return `${value.toFixed(1)} KB`;
}

function fontStack(font) {
  const names = [font.familyName, ...(Array.isArray(font.fallbackFamilies) ? font.fallbackFamilies : []), font.generic || "sans-serif"];
  const seen = new Set();
  const output = [];
  for (const rawName of names) {
    if (!rawName) continue;
    const name = String(rawName).trim();
    const generic = GENERIC_FAMILIES.has(name);
    const key = generic ? name : name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(generic ? name : `"${name.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`);
  }
  return output.join(", ");
}

function cssFamilyRule(font) {
  return `font-family: ${fontStack(font)};`;
}

function displayWeight(style) {
  if (!style) return 400;
  if (Array.isArray(style.weightRange) && style.weightRange.length === 2) {
    const [min, max] = style.weightRange;
    return min <= 400 && 400 <= max ? 400 : min;
  }
  return Number(style.weight) || 400;
}

function applyFace(element, font, style) {
  element.style.fontFamily = fontStack(font);
  if (style) {
    element.style.fontWeight = String(displayWeight(style));
    element.style.fontStyle = style.style || "normal";
  }
}

function updateStats(manifest) {
  const values = {
    fonts: String(manifest.stats?.fontCount ?? 0),
    styles: String(manifest.stats?.styleCount ?? 0),
    size: formatKb(manifest.stats?.totalWoff2Kb),
    tag: manifest.cdn?.latestTag || manifest.fonts?.find((font) => font.tagVerified)?.tag || "\u2014",
  };
  for (const node of document.querySelectorAll("[data-stat]")) {
    const key = node.dataset.stat;
    if (key in values) node.textContent = values[key];
  }
}

function loadFontStylesheet(font) {
  return new Promise((resolve) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = font.cssUrl;
    link.dataset.fontStylesheet = font.slug;
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(false), 6000);
    link.addEventListener("load", () => finish(true), { once: true });
    link.addEventListener("error", () => finish(false), { once: true });
    document.head.append(link);
  });
}

async function warmFonts() {
  if (!("fonts" in document)) return;
  const loads = [];
  for (const font of state.fonts) {
    for (const style of font.styles) {
      const weight = displayWeight(style);
      const styleBase = String(style.style || "normal").split(/\s+/)[0];
      const prefix = styleBase === "normal" ? "" : `${styleBase} `;
      const spec = `${prefix}${weight} 1em "${font.familyName}"`;
      loads.push(document.fonts.load(spec, "Aa আমার সোনার বাংলা ১২৩").catch(() => []));
    }
  }
  await Promise.all(loads);
  await document.fonts.ready;
}

function filterCounts() {
  const counts = {};
  for (const filter of FILTERS) {
    counts[filter.id] =
      filter.id === "All" ? state.fonts.length : state.fonts.filter((font) => font.tags.includes(filter.id)).length;
  }
  return counts;
}

function renderFilters() {
  const counts = filterCounts();
  els.filterChips.innerHTML = FILTERS.map(
    (filter) =>
      `<button class="chip" type="button" data-filter="${esc(filter.id)}" aria-pressed="${
        state.activeFilter === filter.id
      }">${esc(filter.label)}<span class="chip-count">${counts[filter.id]}</span></button>`,
  ).join("");
}

function getFilteredFonts() {
  const tokens = state.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return state.fonts.filter((font) => {
    if (state.activeFilter !== "All" && !font.tags.includes(state.activeFilter)) return false;
    if (!tokens.length) return true;
    const haystack = [
      font.name,
      font.familyName,
      font.slug,
      font.designer,
      font.foundry,
      font.description,
      ...(font.scripts || []),
      ...(font.tags || []),
      ...(font.styles || []).map((style) => `${style.weightLabel} ${style.styleLabel} ${style.label}`),
    ]
      .join(" ")
      .toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

function fontCardTemplate(font) {
  const bangla = usesBangla(font);
  const weightLabels = [...new Set(font.styles.map((style) => style.weightLabel))];
  const styleLabels = [
    ...new Set(font.styles.filter((style) => style.style !== "normal").map((style) => style.styleLabel)),
  ];
  const pills = [
    ...weightLabels.map((label) => `<span class="pill pill--weight">${esc(label)}</span>`),
    ...styleLabels.map((label) => `<span class="pill pill--style">${esc(label)}</span>`),
  ].join("");

  return `
    <article class="font-card" data-font-card="${esc(font.id)}">
      <div class="font-card-top">
        <div class="font-title-wrap">
          <h3 class="font-name">${esc(font.name)}</h3>
          <p class="font-family-code">${esc(font.familyName)}</p>
        </div>
        <span class="script-tag">${esc(font.scripts[0] || "Font")}</span>
      </div>

      <div class="specimen" lang="${bangla ? "bn" : "en"}">
        <p class="specimen-large">${esc(font.preview.large)}</p>
        <p class="specimen-small">${esc(font.preview.small)}</p>
      </div>

      <p class="font-description">${esc(font.description)}</p>

      <div class="font-meta-row">
        <div class="pill-row">${pills}</div>
        <span class="file-size">${formatKb(font.totalKb)}</span>
      </div>

      <div class="font-card-actions">
        <button class="btn btn--tonal btn--small" type="button" data-action="try" data-font="${esc(font.id)}">${icon("type")}Try it</button>
        <button class="btn btn--text btn--small" type="button" data-action="howto" data-font="${esc(font.id)}">${icon("code")}How to use</button>
        <a class="icon-btn" href="${esc(font.cssUrl)}" target="_blank" rel="noopener" aria-label="Open ${esc(font.name)} CSS on jsDelivr" title="Open CSS on jsDelivr">${icon("external")}</a>
      </div>
    </article>`;
}

function renderLibrary() {
  const filtered = getFilteredFonts();
  state.filtered = filtered;

  els.libraryCount.textContent = `${state.fonts.length} ${state.fonts.length === 1 ? "family" : "families"}`;
  els.fontGrid.setAttribute("aria-busy", "false");

  const emptyTitle = els.emptyState.querySelector("h3");
  const emptyText = els.emptyState.querySelector("p");
  if (emptyTitle && emptyText) {
    if (state.fonts.length === 0) {
      emptyTitle.textContent = "No tagged fonts yet.";
      emptyText.textContent = "Push a v* release tag that contains a font folder, then rerun the deploy workflow.";
    } else {
      emptyTitle.textContent = initialEmptyTitle;
      emptyText.textContent = initialEmptyText;
    }
  }

  if (filtered.length === 0) {
    els.fontGrid.innerHTML = "";
    els.fontGrid.hidden = true;
    els.emptyState.hidden = false;
  } else {
    els.emptyState.hidden = true;
    els.fontGrid.hidden = false;
    els.fontGrid.innerHTML = filtered.map(fontCardTemplate).join("");

    for (const card of els.fontGrid.querySelectorAll("[data-font-card]")) {
      const font = getFont(card.dataset.fontCard);
      if (!font) continue;
      card.classList.add(usesBangla(font) ? "font-card--bangla" : "font-card--latin");
      for (const node of card.querySelectorAll(".specimen-large, .specimen-small")) {
        applyFace(node, font, font.styles[0]);
      }
    }
  }

  const total = state.fonts.length;
  const shown = filtered.length;
  const trimmedQuery = state.query.trim();
  const parts = [];
  if (total === 0) {
    parts.push("No tagged fonts in this release yet.");
  } else if (shown === 0) {
    if (trimmedQuery) {
      parts.push(
        `No results for \u201c${trimmedQuery}\u201d${state.activeFilter !== "All" ? ` in ${state.activeFilter}` : ""}`,
      );
    } else {
      parts.push("No fonts match those filters.");
    }
  } else {
    parts.push(`Showing ${shown} of ${total} ${total === 1 ? "font" : "fonts"}`);
    if (state.activeFilter !== "All") parts.push(state.activeFilter);
    if (trimmedQuery) parts.push(`\u201c${trimmedQuery}\u201d`);
  }
  els.resultsStatus.textContent = parts.join(" \u00b7 ");
}

function syncPresetButtons() {
  for (const button of els.presetChips.querySelectorAll("[data-preset]")) {
    button.setAttribute("aria-pressed", String(button.dataset.preset === state.activePreset));
  }
}

function applyPreset(presetId, { updateText = true } = {}) {
  const preset = PRESETS.find((item) => item.id === presetId);
  if (!preset) return;
  state.activePreset = preset.id;
  if (updateText) els.testerText.value = preset.text;
  syncPresetButtons();
  updateTester();
}

function populateTester() {
  if (state.fonts.length === 0) {
    els.testerFont.innerHTML = `<option value="">No tagged fonts</option>`;
    els.testerFont.disabled = true;
    els.testerText.disabled = true;
    els.testerSize.disabled = true;
    els.testerHowto.disabled = true;
    els.testerMeta.textContent = "Waiting for a tagged font";
    els.testerPreview.textContent = "No tagged fonts available yet.";
    els.testerPreview.classList.add("is-placeholder");
    return;
  }

  els.testerFont.disabled = false;
  els.testerText.disabled = false;
  els.testerSize.disabled = false;
  els.testerHowto.disabled = false;
  els.testerFont.innerHTML = state.fonts
    .map((font) => `<option value="${esc(font.id)}">${esc(font.name)} \u00b7 ${esc(font.scripts.join(" / "))}</option>`)
    .join("");

  const initial = state.fonts.find((font) => usesBangla(font)) || state.fonts[0];
  state.testerFontId = initial.id;
  els.testerFont.value = initial.id;

  if (!els.testerText.value) {
    const preset = PRESETS.find((item) => item.id === (usesBangla(initial) ? "bangla" : "pangram")) || PRESETS[0];
    state.activePreset = preset.id;
    els.testerText.value = preset.text;
  } else {
    state.activePreset = PRESETS.find((item) => item.text === els.testerText.value)?.id || null;
  }
  syncPresetButtons();
  updateTester();
}

function updateTester() {
  const font = getFont(state.testerFontId) || state.fonts[0];
  if (!font) return;

  const primary = font.styles[0];
  const size = Number(els.testerSize.value) || 48;
  const rawText = els.testerText.value;
  const hasText = rawText.trim().length > 0;
  const banglaText = containsBangla(rawText);

  els.testerPreview.textContent = hasText ? rawText : "Start typing to preview\u2026";
  els.testerPreview.classList.toggle("is-placeholder", !hasText);
  els.testerPreview.lang = banglaText ? "bn" : "en";
  applyFace(els.testerPreview, font, primary);
  els.testerPreview.style.fontSize = `${size}px`;
  els.testerPreview.style.lineHeight = banglaText ? "1.65" : "1.35";

  els.testerSizeValue.textContent = `${size} px`;
  const min = Number(els.testerSize.min) || 20;
  const max = Number(els.testerSize.max) || 112;
  els.testerSize.style.setProperty("--range-progress", `${((size - min) / (max - min)) * 100}%`);
  els.testerMeta.textContent = `${font.familyName} \u00b7 ${primary.weightLabel}${
    primary.style !== "normal" ? ` \u00b7 ${primary.styleLabel}` : ""
  }`;
}

function useInTester(fontId) {
  const font = getFont(fontId);
  if (!font) return;
  state.testerFontId = font.id;
  els.testerFont.value = font.id;

  const currentText = els.testerText.value;
  const matchesPreset = !currentText.trim() || PRESETS.some((preset) => preset.text === currentText);
  if (matchesPreset) {
    const preferred = PRESETS.find((preset) => preset.id === (usesBangla(font) ? "bangla" : "pangram")) || PRESETS[0];
    state.activePreset = preferred.id;
    els.testerText.value = preferred.text;
    syncPresetButtons();
  }

  updateTester();
  document.getElementById("tester")?.scrollIntoView({
    behavior: isReducedMotion() ? "auto" : "smooth",
    block: "start",
  });
}

function resetFilters() {
  state.query = "";
  state.activeFilter = "All";
  els.searchInput.value = "";
  els.searchClear.hidden = true;
  renderFilters();
  renderLibrary();
  els.searchInput.focus();
}

function renderDrawer(font) {
  const primary = font.styles[0];
  const linkTag = `<link rel="stylesheet" href="${font.cssUrl}">`;
  const preloadTag = `<link rel="preload" href="${primary.cdnUrl}" as="font" type="font/woff2" crossorigin>`;
  const familyRule = cssFamilyRule(font);
  const licenseName = font.license?.name || "License";
  const licenseHref = font.license?.url || font.license?.cdnUrl || "";
  const licenseMarkup = licenseHref
    ? `<a href="${esc(licenseHref)}" target="_blank" rel="noopener">${esc(licenseName)}${icon("external", "icon--small")}</a>`
    : esc(licenseName);

  const styleRows = font.styles
    .map(
      (style) => `
        <div class="download-row">
          <span class="download-icon">${icon("download")}</span>
          <div class="download-info">
            <span class="download-file">${esc(style.file)}</span>
            <span class="download-sub">${esc(style.weightLabel)}${
              style.style !== "normal" ? ` \u00b7 ${esc(style.styleLabel)}` : ""
            } \u00b7 ${formatKb(style.kb)}</span>
          </div>
          <a class="icon-btn" href="${esc(style.cdnUrl)}" download="${esc(style.file)}" target="_blank" rel="noopener" aria-label="Download ${esc(style.file)} (${esc(style.label)})" title="Download ${esc(style.file)}">${icon("download")}</a>
        </div>`,
    )
    .join("");

  const tagPills = font.tags.map((tag) => `<span class="pill">${esc(tag)}</span>`).join("");

  els.drawerBody.innerHTML = `
    <div class="drawer-summary">
      <p class="drawer-summary-text">${esc(font.description)}</p>
      <dl class="meta-grid">
        <div><dt>Designer</dt><dd>${esc(font.designer)}</dd></div>
        <div><dt>Release</dt><dd><code>${esc(font.tag)}</code> / ${esc(font.version)}</dd></div>
        <div><dt>License</dt><dd>${licenseMarkup}</dd></div>
        <div><dt>Tags</dt><dd><div class="pill-row">${tagPills}</div></dd></div>
      </dl>
    </div>

    <section class="drawer-step">
      <div class="step-head"><span class="step-index">01</span><h3>Add the stylesheet</h3></div>
      <p class="step-help">Paste this into your <code>&lt;head&gt;</code>. It loads the family from jsDelivr at the pinned <code>${esc(font.tag)}</code> release.</p>
      <div class="code-box">
        <pre><code>${esc(linkTag)}</code></pre>
        <button class="icon-btn" type="button" data-copy="${esc(linkTag)}" data-copy-label="Stylesheet link tag" aria-label="Copy stylesheet link tag" title="Copy stylesheet link tag">${icon("copy")}</button>
      </div>
    </section>

    <section class="drawer-step">
      <div class="step-head"><span class="step-index">02</span><h3>Set the font family</h3></div>
      <p class="step-help">Use this rule in your CSS, then set the matching weight and style shown above if the family has more than one face.</p>
      <div class="code-box">
        <pre><code>${esc(familyRule)}</code></pre>
        <button class="icon-btn" type="button" data-copy="${esc(familyRule)}" data-copy-label="font-family rule" aria-label="Copy CSS font-family rule" title="Copy CSS font-family rule">${icon("copy")}</button>
      </div>
    </section>

    <section class="drawer-step">
      <div class="step-head"><span class="step-index">03</span><h3>Download files</h3></div>
      <p class="step-help">Download one WOFF2 style at a time, or grab the primary .woff2 with the button below. Every file comes from the same pinned release.</p>
      <div class="download-list">${styleRows}</div>
      <div class="drawer-actions">
        <a class="btn btn--filled" href="${esc(primary.cdnUrl)}" download="${esc(primary.file)}" target="_blank" rel="noopener">${icon("download")}Download .woff2</a>
        <a class="btn btn--outlined" href="${esc(font.source)}" target="_blank" rel="noopener">${icon("external")}View source</a>
      </div>
    </section>

    <section class="drawer-step">
      <div class="step-head"><span class="step-index">04</span><h3>Preload above the fold</h3></div>
      <p class="step-help">Optional. Preload only the font used in the first viewport, then let other styles load on demand.</p>
      <div class="code-box">
        <pre><code>${esc(preloadTag)}</code></pre>
        <button class="icon-btn" type="button" data-copy="${esc(preloadTag)}" data-copy-label="Preload tag" aria-label="Copy preload tag" title="Copy preload tag">${icon("copy")}</button>
      </div>
    </section>

    <p class="drawer-footnote">All links use the pinned <code>@${esc(font.tag)}</code> tag. Keep production pages off moving branch URLs.</p>
  `;
}

function openDrawer(fontId) {
  const font = getFont(fontId) || getFont(state.testerFontId) || state.fonts[0];
  if (!font) return;

  state.drawerFontId = font.id;
  state.lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  renderDrawer(font);
  els.drawerTitle.textContent = `Use ${font.name}`;
  els.drawerSubtitle.textContent = `${font.familyName} \u00b7 ${font.version} \u00b7 ${font.license?.name || "Open-source license"}`;
  els.drawerBody.scrollTop = 0;

  els.drawerLayer.hidden = false;
  document.body.classList.add("drawer-open");
  void els.drawerLayer.offsetWidth;
  els.drawerLayer.classList.add("is-open");
  state.drawerOpen = true;

  window.setTimeout(() => {
    if (state.drawerOpen) els.drawerClose.focus({ preventScroll: true });
  }, 40);
}

function closeDrawer() {
  if (!state.drawerOpen) return;
  state.drawerOpen = false;
  els.drawerLayer.classList.remove("is-open");
  document.body.classList.remove("drawer-open");

  const delay = isReducedMotion() ? 0 : 280;
  window.setTimeout(() => {
    if (!state.drawerOpen) els.drawerLayer.hidden = true;
  }, delay);

  if (state.lastFocus && document.contains(state.lastFocus)) {
    state.lastFocus.focus({ preventScroll: true });
  }
  state.lastFocus = null;
}

function trapDrawerFocus(event) {
  const focusable = [...els.drawer.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter(
    (node) => node.getClientRects().length > 0,
  );
  if (!focusable.length) {
    event.preventDefault();
    els.drawer.focus();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;
  if (event.shiftKey && (active === first || !els.drawer.contains(active))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || !els.drawer.contains(active))) {
    event.preventDefault();
    first.focus();
  }
}

function showToast(message) {
  els.snackbar.textContent = message;
  els.snackbar.classList.add("is-visible");
  window.clearTimeout(state.snackbarTimer);
  state.snackbarTimer = window.setTimeout(() => {
    els.snackbar.classList.remove("is-visible");
  }, 2400);
}

function fallbackCopy(text) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "-1000px";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  area.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to execCommand below.
    }
  }
  return fallbackCopy(text);
}

async function handleCopyButton(button) {
  const text = button.dataset.copy || "";
  const label = button.dataset.copyLabel || "Text";
  const ok = await copyText(text);

  if (!ok) {
    showToast(`Could not copy the ${label.toLowerCase()}. Select the text and copy it manually.`);
    return;
  }

  showToast(`${label} copied to clipboard`);
  if (!originalButtonMarkup.has(button)) originalButtonMarkup.set(button, button.innerHTML);
  button.innerHTML = icon("check");
  button.classList.add("is-copied");
  window.clearTimeout(copyTimers.get(button));
  copyTimers.set(
    button,
    window.setTimeout(() => {
      button.innerHTML = originalButtonMarkup.get(button) || icon("copy");
      button.classList.remove("is-copied");
      originalButtonMarkup.delete(button);
    }, 1800),
  );
}

function showLoadError(error) {
  console.error("Font Gallery could not load the manifest:", error);
  els.fontGrid.hidden = true;
  els.emptyState.hidden = true;
  els.errorState.hidden = false;
  els.resultsStatus.textContent = "Fonts could not load.";
  els.libraryCount.textContent = "Unavailable";
  els.fontGrid.setAttribute("aria-busy", "false");
  els.errorMessage.textContent = `Serve this folder over HTTP and check fonts-manifest.json. (${error.message})`;
}

async function loadManifest() {
  els.errorState.hidden = true;
  els.emptyState.hidden = true;
  els.fontGrid.hidden = false;
  els.fontGrid.innerHTML = initialSkeleton;
  els.fontGrid.setAttribute("aria-busy", "true");
  els.resultsStatus.textContent = "Loading fonts\u2026";
  els.libraryCount.textContent = "Loading fonts";

  try {
    const response = await fetch(MANIFEST_URL, { cache: "no-cache" });
    if (!response.ok) throw new Error(`Manifest request failed with HTTP ${response.status}`);
    const manifest = await response.json();
    if (!manifest || manifest.schemaVersion !== 1 || !Array.isArray(manifest.fonts)) {
      throw new Error("Unexpected manifest format");
    }

    state.manifest = manifest;
    state.fonts = manifest.fonts.filter((font) => font.tagVerified !== false);
    updateStats(manifest);

    try {
      const cssResults = await Promise.all(state.fonts.map((font) => loadFontStylesheet(font)));
      state.fonts.forEach((font, index) => {
        if (!cssResults[index]) console.warn(`Font Gallery: stylesheet did not load for ${font.name} (${font.cssUrl})`);
      });
    } catch (error) {
      console.warn("Font Gallery: one or more font stylesheets could not be loaded.", error);
    }

    populateTester();
    renderFilters();
    renderLibrary();

    await warmFonts();
  } catch (error) {
    showLoadError(error);
  }
}

function handleDocumentClick(event) {
  const copyButton = event.target.closest("[data-copy]");
  if (copyButton) {
    handleCopyButton(copyButton);
    return;
  }

  const actionTarget = event.target.closest("[data-action]");
  if (!actionTarget) return;
  const action = actionTarget.dataset.action;

  if (action === "howto") {
    const requested = actionTarget.dataset.font;
    openDrawer(requested === "current" ? state.testerFontId : requested);
  } else if (action === "try") {
    useInTester(actionTarget.dataset.font);
  } else if (action === "close-drawer") {
    closeDrawer();
  } else if (action === "reset-filters") {
    resetFilters();
  } else if (action === "retry-load") {
    loadManifest();
  }
}

function handleDocumentKeydown(event) {
  if (state.drawerOpen) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeDrawer();
      return;
    }
    if (event.key === "Tab") trapDrawerFocus(event);
    return;
  }

  const target = event.target;
  const isTyping =
    target instanceof HTMLElement &&
    (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);

  if (event.key === "/" && !isTyping && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    els.searchInput.focus();
    return;
  }

  if (event.key === "Escape" && document.activeElement === els.searchInput && els.searchInput.value) {
    event.preventDefault();
    els.searchClear.click();
  }
}

function bindEvents() {
  els.searchInput.addEventListener("input", () => {
    state.query = els.searchInput.value;
    els.searchClear.hidden = state.query.length === 0;
    renderLibrary();
  });

  els.searchClear.addEventListener("click", () => {
    state.query = "";
    els.searchInput.value = "";
    els.searchClear.hidden = true;
    renderLibrary();
    els.searchInput.focus();
  });

  els.filterChips.addEventListener("click", (event) => {
    const button = event.target.closest("[data-filter]");
    if (!button) return;
    state.activeFilter = button.dataset.filter;
    renderFilters();
    renderLibrary();
    const replacement = els.filterChips.querySelector(`[data-filter="${state.activeFilter}"]`);
    replacement?.focus();
  });

  els.presetChips.addEventListener("click", (event) => {
    const button = event.target.closest("[data-preset]");
    if (!button) return;
    const presetId = button.dataset.preset;
    if (state.activePreset === presetId) {
      state.activePreset = null;
      syncPresetButtons();
      return;
    }
    applyPreset(presetId);
  });

  els.testerFont.addEventListener("change", () => {
    state.testerFontId = els.testerFont.value;
    updateTester();
  });

  els.testerText.addEventListener("input", () => {
    state.activePreset = null;
    syncPresetButtons();
    updateTester();
  });

  els.testerSize.addEventListener("input", updateTester);

  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("keydown", handleDocumentKeydown);
}

bindEvents();
loadManifest();
