/*!
 * Activity Feed Card for Home Assistant
 * MIT License. Independent implementation; no code from other cards.
 * A feed of entity changes, calendar events and persistent notifications.
 */
const CARD_VERSION = "1.1.1";
// Reserved for a future optional supporter tier. Nothing is gated today.
const PRO_ENABLED = false;

const DOMAIN_ICONS = {
  binary_sensor: "mdi:checkbox-marked-circle-outline",
  sensor: "mdi:eye",
  light: "mdi:lightbulb",
  switch: "mdi:toggle-switch",
  lock: "mdi:lock",
  cover: "mdi:window-shutter",
  climate: "mdi:thermostat",
  person: "mdi:account",
  device_tracker: "mdi:map-marker",
  media_player: "mdi:play-circle",
  alarm_control_panel: "mdi:shield-home",
};
const BINARY_ICONS = {
  motion: "mdi:motion-sensor",
  door: "mdi:door",
  window: "mdi:window-open",
  occupancy: "mdi:home-account",
  smoke: "mdi:smoke-detector",
  moisture: "mdi:water-alert",
};
const DEFAULTS = {
  title: "Activity",
  max_item_count: 20,
  show_empty: true,
  empty_text: "Nothing to show",
  show_icons: true,
  show_notifications: true,
  more_info_on_tap: true,
  state_color: true,
  days_ahead: 7,
  calendar_refresh_minutes: 5,
  calendar_days_back: 0,
  calendar_time_format: "relative",
  compact_mode: false,
  scrollbars_enabled: true,
};
const TIME_FORMATS = ["relative", "date", "time", "datetime"];

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function relativeTime(date, now = new Date(), locale) {
  const diff = (date.getTime() - now.getTime()) / 1000;
  const abs = Math.abs(diff);
  let rtf;
  try { rtf = new Intl.RelativeTimeFormat(locale || undefined, { numeric: "auto" }); } catch (e) { rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" }); }
  if (abs < 45) return rtf.format(0, "second");
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  return rtf.format(Math.round(diff / 86400), "day");
}

export function formatTime(date, format, now, locale) {
  const loc = locale || undefined;
  const f = (o) => { try { return new Intl.DateTimeFormat(loc, o).format(date); } catch (e) { return new Intl.DateTimeFormat("en", o).format(date); } };
  if (format === "date") return f({ dateStyle: "medium" });
  if (format === "time") return f({ timeStyle: "short" });
  if (format === "datetime") return f({ dateStyle: "medium", timeStyle: "short" });
  return relativeTime(date, now, loc);
}
// All-day events carry a bare YYYY-MM-DD. new Date("2026-11-28") is UTC midnight, which is the
// previous evening west of UTC, so build a local-midnight date instead.
export function parseCalendarStart(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(s);
}

export function formatAllDay(date, format, now, locale) {
  const loc = locale || undefined;
  const f = (o) => { try { return new Intl.DateTimeFormat(loc, o).format(date); } catch (e) { return new Intl.DateTimeFormat("en", o).format(date); } };
  if (format === "time") return "All day";
  if (format === "date" || format === "datetime") return f({ dateStyle: "medium" });
  const a = new Date(now); a.setHours(0, 0, 0, 0);
  const b = new Date(date); b.setHours(0, 0, 0, 0);
  const days = Math.round((b - a) / 86400000);
  let rtf;
  try { rtf = new Intl.RelativeTimeFormat(loc, { numeric: "auto" }); } catch (e) { rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" }); }
  return rtf.format(days, "day");
}

// {{name}} placeholders; looks up each dotted name in the given objects in order.
export function renderTemplate(tpl, ...sources) {
  return String(tpl).replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, key) => {
    for (const src of sources) {
      const v = key.split(".").reduce((o, k) => (o == null ? undefined : o[k]), src);
      if (v !== undefined && v !== null) return typeof v === "object" ? JSON.stringify(v) : String(v);
    }
    return "";
  });
}

export function normalizeConfig(config) {
  if (!config || typeof config !== "object") throw new Error("Invalid configuration");
  const c = { ...DEFAULTS, ...config };
  // Accept the singular key as well as the plural
  let cals = c.calendars ?? c.calendar ?? [];
  if (typeof cals === "string") cals = [cals];
  if (!Array.isArray(cals)) throw new Error("calendars must be a list of calendar entity ids");
  c.calendars = cals;
  const ents = c.entities ?? [];
  if (!Array.isArray(ents)) throw new Error("entities must be a list");
  c.entities = ents.map((e) => {
    if (typeof e === "string") return { entity: e };
    if (e && typeof e.entity === "string") return { ...e };
    throw new Error("Each entity needs an entity id");
  });
  if (c.id_filter) {
    try { c._idRegex = new RegExp(c.id_filter); } catch (e) { throw new Error("id_filter is not a valid regular expression"); }
  }
  c.max_item_count = Math.max(1, Number(c.max_item_count) || DEFAULTS.max_item_count);
  { // 0 = today only (home-feed-card compatible); N = through the end of the day N days from today
    const d = Number(c.days_ahead);
    c.days_ahead = c.days_ahead === undefined || c.days_ahead === null || c.days_ahead === "" || !Number.isFinite(d) ? DEFAULTS.days_ahead : Math.min(365, Math.max(0, Math.floor(d)));
  }
  // home-feed-card names: calendar_days_forward (same meaning as days_ahead) when days_ahead is not set
  if (config.days_ahead === undefined && config.calendar_days_forward !== undefined) {
    const f = Number(config.calendar_days_forward);
    if (Number.isFinite(f)) c.days_ahead = Math.min(365, Math.max(0, Math.floor(f)));
  }
  c.calendar_days_back = Math.min(365, Math.max(0, Math.floor(Number(c.calendar_days_back)) || 0));
  if (!TIME_FORMATS.includes(c.calendar_time_format)) c.calendar_time_format = "relative";
  if (c.notification_filter) {
    try { c._notifRegex = new RegExp(c.notification_filter); } catch (e) { throw new Error("notification_filter is not a valid regular expression"); }
  }
  c.entities = c.entities.map((e) => {
    for (const k of ["exclude_states"]) if (e[k] !== undefined && !Array.isArray(e[k])) throw new Error(`${k} must be a list`);
    if (e.multiple_items && !e.list_attribute) throw new Error("multiple_items needs list_attribute");
    return e;
  });
  if (c.license && !PRO_ENABLED) { /* accepted and ignored: no paid features exist yet */ }
  return c;
}

export class ActivityFeedCard extends HTMLElement {
  constructor() {
    super();
    this._notifications = [];
    this._events = [];
    this._eventsFetchedAt = 0;
    this._history = {};
    this._historyFetchedAt = 0;
    this._sig = "";
    this.attachShadow({ mode: "open" });
  }

  static getStubConfig() {
    return { title: "Activity", entities: [], id_filter: "^binary_sensor\\." };
  }

  static getConfigElement() {
    return document.createElement("activity-feed-card-editor");
  }

  setConfig(config) {
    this._config = normalizeConfig(config);
    this._sig = "";
    this._eventsFetchedAt = 0;
    this._historyFetchedAt = 0;
    if (this._hass) this._update();
  }

  getCardSize() {
    return Math.min(8, 1 + Math.ceil((this._config?.max_item_count ?? 5) / 2));
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (!this._config) return;
    if (first && this._config.show_notifications) this._loadNotifications();
    this._update();
  }

  async _loadNotifications() {
    const h = this._hass;
    try {
      if (h?.connection?.subscribeMessage) {
        this._unsub = await h.connection.subscribeMessage(
          (msg) => this._onNotificationMsg(msg),
          { type: "persistent_notification/subscribe" }
        );
      } else if (h?.callWS) {
        const res = await h.callWS({ type: "persistent_notification/get" });
        this._notifications = Object.values(res || {});
        this._update();
      }
    } catch (e) {
      this._notifError = String(e?.message || e);
    }
  }

  _onNotificationMsg(msg) {
    const map = new Map(this._notifications.map((n) => [n.notification_id, n]));
    if (msg?.type === "current") map.clear();
    const list = msg?.notifications || {};
    for (const [id, n] of Object.entries(list)) map.set(id, n);
    if (msg?.type === "removed") for (const id of Object.keys(list)) map.delete(id);
    this._notifications = [...map.values()];
    this._update();
  }

  connectedCallback() {
    // keep the relative timestamps fresh
    this._tick = setInterval(() => { this._sig = ""; this._update(); }, 60000);
    if (this._tick && this._tick.unref) this._tick.unref();
  }

  disconnectedCallback() {
    clearInterval(this._tick);
    if (typeof this._unsub === "function") { this._unsub(); this._unsub = undefined; }
  }

  async _fetchEvents() {
    const c = this._config;
    if (!c.calendars.length || !this._hass?.callApi) return;
    const now = Date.now();
    if (now - this._eventsFetchedAt < c.calendar_refresh_minutes * 60000) return;
    this._eventsFetchedAt = now;
    const startDay = new Date(now);
    startDay.setHours(0, 0, 0, 0);
    startDay.setDate(startDay.getDate() - c.calendar_days_back);
    const start = (c.calendar_days_back ? startDay : new Date(now)).toISOString();
    const endDay = new Date(now);
    endDay.setHours(24, 0, 0, 0); // local midnight ending today
    endDay.setDate(endDay.getDate() + c.days_ahead);
    const end = endDay.toISOString();
    const out = [];
    await Promise.all(
      c.calendars.map(async (cal) => {
        try {
          const evs = await this._hass.callApi("GET", `calendars/${cal}?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`);
          for (const ev of evs || []) out.push({ ...ev, _calendar: cal });
        } catch (e) { /* one failing calendar must not blank the card */ }
      })
    );
    this._events = out;
    this._sig = "";
    this._update();
  }

  async _fetchHistory() {
    const c = this._config;
    const wanted = c.entities.filter((e) => e.include_history);
    if (!wanted.length || !this._hass?.callApi) return;
    const now = Date.now();
    if (now - this._historyFetchedAt < c.calendar_refresh_minutes * 60000) return;
    this._historyFetchedAt = now;
    const start = new Date(now - 86400000).toISOString();
    await Promise.all(wanted.map(async (cfg) => {
      try {
        const res = await this._hass.callApi("GET", `history/period/${encodeURIComponent(start)}?filter_entity_id=${encodeURIComponent(cfg.entity)}&minimal_response&no_attributes`);
        this._history[cfg.entity] = ((res && res[0]) || []).map((r) => ({ state: r.state, ts: new Date(r.last_changed || r.last_updated) }));
      } catch (e) { /* history is optional; fall back to the current state */ }
    }));
    this._sig = "";
    this._update();
  }

  _label(cfg, st, stateValue) {
    const map = cfg.state_map || this._config.state_map;
    if (map && Object.prototype.hasOwnProperty.call(map, stateValue)) return String(map[stateValue]);
    return null;
  }

  _collect() {
    const c = this._config;
    const h = this._hass;
    const items = [];
    const seen = new Set();
    const add = (cfg) => {
      const st = h.states[cfg.entity];
      if (!st || seen.has(cfg.entity)) return;
      seen.add(cfg.entity);
      const domain = cfg.entity.split(".")[0];
      const dc = st.attributes?.device_class;
      const icon = cfg.icon || st.attributes?.icon || (domain === "binary_sensor" && BINARY_ICONS[dc]) || DOMAIN_ICONS[domain] || (domain === "automation" && "mdi:robot") || "mdi:circle-medium";
      const name = cfg.name || st.attributes?.friendly_name || cfg.entity;
      const tap = cfg.more_info_on_tap ?? c.more_info_on_tap;
      const fmt = TIME_FORMATS.includes(cfg.format) ? cfg.format : "relative";
      const excluded = (cfg.exclude_states || []).map(String);
      const on = (state) => ["on", "open", "unlocked", "home", "playing", "detected"].includes(state);
      const label = (state, sourceSt) => {
        if (cfg.attribute) {
          const v = st.attributes?.[cfg.attribute];
          if (v === undefined || v === null) return "";
          return this._label(cfg, sourceSt, String(v)) ?? String(v);
        }
        const mapped = this._label(cfg, sourceSt, state);
        if (mapped !== null) return mapped;
        return this._stateText({ ...sourceSt, state });
      };
      const text = (state) => {
        const shown = cfg.format_state === false ? "" : label(state, st);
        if (cfg.content_template) {
          return { title: renderTemplate(cfg.content_template, { display_name: name, state: shown, raw_state: state }, st.attributes || {}), text: "" };
        }
        return { title: name, text: shown };
      };
      const push = (ts, state) => {
        if (excluded.includes(String(state))) return;
        const t = text(state);
        items.push({ kind: "entity", ts, title: t.title, text: t.text, icon, entity: cfg.entity, on: on(state), tap, fmt });
      };
      if (cfg.multiple_items) {
        const list = st.attributes?.[cfg.list_attribute];
        if (!Array.isArray(list)) return;
        const max = Math.max(1, Number(cfg.max_items) || 5);
        list.slice(0, max).forEach((it) => {
          const obj = it && typeof it === "object" ? it : { value: it };
          let ts = new Date(st.last_changed);
          const raw = cfg.timestamp_property ? obj[cfg.timestamp_property] : undefined;
          if (raw !== undefined && raw !== null) {
            const d = typeof raw === "number" || /^\d+(\.\d+)?$/.test(String(raw)) ? new Date(Number(raw) * (Number(raw) < 1e11 ? 1000 : 1)) : new Date(raw);
            if (!isNaN(d)) ts = d;
          }
          items.push({ kind: "entity", ts, title: renderTemplate(cfg.content_template || "{{title}}", obj, { display_name: name }), text: "", icon, entity: cfg.entity, on: false, tap, fmt });
        });
        return;
      }
      if (domain === "automation") {
        if (!st.attributes?.last_triggered) return; // never triggered
        const t = text("Triggered");
        items.push({ kind: "entity", ts: new Date(st.attributes.last_triggered), title: t.title, text: cfg.state_map ? t.text : (cfg.content_template ? "" : "Triggered"), icon, entity: cfg.entity, on: true, tap, fmt });
        return;
      }
      if (domain === "sensor" && dc === "timestamp" && !cfg.attribute) {
        const d = new Date(st.state);
        if (!isNaN(d)) { items.push({ kind: "entity", ts: d, title: name, text: "", icon, entity: cfg.entity, on: false, tap, fmt }); return; }
      }
      const hist = cfg.include_history ? this._history[cfg.entity] : null;
      if (hist && hist.length) {
        let rows = hist.filter((r) => r.state !== "unknown" && !isNaN(r.ts) && !excluded.includes(String(r.state)));
        if (cfg.remove_repeats !== false) rows = rows.filter((r, i) => i === 0 || r.state !== rows[i - 1].state);
        rows.sort((x, y) => y.ts - x.ts);
        rows.slice(0, Math.max(1, Number(cfg.max_history) || 3)).forEach((r) => push(r.ts, r.state));
        return;
      }
      push(new Date(st.last_changed), st.state);
    };
    c.entities.forEach(add);
    if (c._idRegex) Object.keys(h.states).filter((id) => c._idRegex.test(id)).sort().forEach((id) => add({ entity: id }));
    if (c.show_notifications) {
      for (const n of this._notifications) {
        if (c._notifRegex && !c._notifRegex.test(String(n.notification_id ?? ""))) continue;
        const hideTitle = c.show_notification_title === false;
        items.push({ kind: "notification", ts: new Date(n.created_at), title: hideTitle ? n.message || n.title || "Notification" : n.title || "Notification", text: hideTitle ? "" : n.message || "", icon: "mdi:bell", on: true, fmt: c.calendar_time_format });
      }
    }
    for (const ev of this._events) {
      const s = ev.start?.dateTime || ev.start?.date || ev.start;
      if (!s) continue;
      const allDay = !ev.start?.dateTime && !!ev.start?.date;
      items.push({ kind: "calendar", allDay, ts: parseCalendarStart(s), title: ev.summary || "Event", text: ev.location || "", icon: "mdi:calendar", on: false, fmt: c.calendar_time_format });
    }
    items.sort((a, b) => b.ts - a.ts);
    return items.slice(0, c.max_item_count);
  }

  _stateText(st) {
    const unit = st.attributes?.unit_of_measurement;
    const s = st.state;
    if (s === "on") return st.attributes?.device_class === "motion" ? "Detected" : "On";
    if (s === "off") return st.attributes?.device_class === "motion" ? "Clear" : "Off";
    return unit ? `${s} ${unit}` : s.charAt(0).toUpperCase() + s.slice(1);
  }

  _update() {
    if (!this._config || !this._hass) return;
    this._fetchEvents();
    this._fetchHistory();
    const items = this._collect();
    const sig = JSON.stringify(items.map((i) => [i.kind, i.title, i.text, +i.ts, i.on])) + (this._config.title || "") + (this._config.compact_mode ? "c" : "");
    if (sig === this._sig) return;
    this._sig = sig;
    this._render(items);
  }

  _render(items) {
    const c = this._config;
    const locale = this._hass.locale?.language || this._hass.language;
    const now = new Date();
    if (!items.length && !c.show_empty) { this.style.display = "none"; this.shadowRoot.innerHTML = ""; return; }
    this.style.display = "";
    const rows = items.map((i, idx) => {
      const color = c.state_color && i.on ? "var(--state-active-color, var(--primary-color, #03a9f4))" : "var(--secondary-text-color, #727272)";
      return `<li class="row ${i.kind}${c.compact_mode ? " compact" : ""}" data-idx="${idx}" ${i.tap ? 'tabindex="0" role="button"' : ""}>
        ${c.show_icons ? `<span class="ico" style="color:${color}"><ha-icon icon="${esc(i.icon)}"></ha-icon></span>` : ""}
        <span class="main"><span class="title">${esc(i.title)}</span>${i.text ? `<span class="text">${esc(i.text)}</span>` : ""}</span>
        <time datetime="${isNaN(i.ts) ? "" : i.ts.toISOString()}">${isNaN(i.ts) ? "" : esc(i.allDay ? formatAllDay(i.ts, i.fmt, now, locale) : formatTime(i.ts, i.fmt, now, locale))}</time>
      </li>`;
    }).join("");
    this.shadowRoot.innerHTML = `<style>
      ha-card{overflow:hidden}
      .head{padding:16px 16px 4px;font-size:var(--ha-card-header-font-size,20px);color:var(--ha-card-header-color,var(--primary-text-color))}
      ul{list-style:none;margin:0;padding:4px 0 8px}
      .row{display:flex;align-items:center;gap:12px;padding:8px 16px;color:var(--primary-text-color)}
      .row[role=button]{cursor:pointer}.row[role=button]:hover{background:var(--secondary-background-color,rgba(127,127,127,.12))}
      .ico{display:inline-flex;--mdc-icon-size:22px;flex:none}
      .main{display:flex;flex-direction:column;flex:1;min-width:0}
      .title{font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .text{font-size:.85em;color:var(--secondary-text-color);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      time{font-size:.8em;color:var(--secondary-text-color);flex:none}
      .row.compact{padding:4px 16px;gap:8px}
      .row.compact .main{flex-direction:row;align-items:baseline;gap:6px}
      .row.compact .text{flex:1;min-width:0}
      ul.scroll{overflow-y:auto}ul.clip{overflow:hidden}
      .empty{padding:16px;color:var(--secondary-text-color)}
    </style>
    <ha-card>${c.title ? `<div class="head">${esc(c.title)}</div>` : ""}
    ${items.length ? `<ul class="${c.scrollbars_enabled === false ? "clip" : "scroll"}"${c.max_height ? ` style="max-height:${esc(c.max_height)}"` : ""}>${rows}</ul>` : `<div class="empty">${esc(c.empty_text)}</div>`}</ha-card>`;
    this.shadowRoot.querySelectorAll(".row[role=button]").forEach((el) => {
      const open = () => {
        const it = items[Number(el.dataset.idx)];
        if (it?.entity) this.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId: it.entity } }));
      };
      el.addEventListener("click", open);
      el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
    });
  }
}

const EDITOR_SCHEMA = [
  { name: "title", selector: { text: {} } },
  { name: "entities", selector: { entity: { multiple: true } } },
  { name: "calendars", selector: { entity: { multiple: true, filter: { domain: "calendar" } } } },
  { name: "id_filter", selector: { text: {} } },
  { name: "max_item_count", selector: { number: { min: 1, max: 100, mode: "box" } } },
  { name: "days_ahead", selector: { number: { min: 0, max: 60, mode: "box" } } },
  { name: "show_notifications", selector: { boolean: {} } },
  { name: "show_icons", selector: { boolean: {} } },
  { name: "state_color", selector: { boolean: {} } },
  { name: "more_info_on_tap", selector: { boolean: {} } },
  { name: "compact_mode", selector: { boolean: {} } },
  { name: "show_empty", selector: { boolean: {} } },
];

// Build the config to emit from the form value: keep entity rows written in object form
// (name, icon, history...), and do not write defaults the user never had in their YAML.
export function mergeEditorValue(orig, value) {
  const out = {};
  for (const [k, v] of Object.entries(value || {})) {
    if (k in orig || (k in DEFAULTS ? v !== DEFAULTS[k] : v !== undefined && v !== "")) out[k] = v;
  }
  if (Array.isArray(value?.entities)) {
    const old = new Map((orig.entities || []).filter((e) => e && typeof e === "object").map((e) => [e.entity, e]));
    out.entities = value.entities.map((id) => old.get(id) || id);
  }
  return out;
}

export class ActivityFeedCardEditor extends HTMLElement {
  setConfig(config) { this._config = config; this._orig = config; this._render(); }
  set hass(h) { this._hass = h; if (this._form) this._form.hass = h; }
  _render() {
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (s) => s.name.replace(/_/g, " ");
      this._form.addEventListener("value-changed", (ev) => {
        ev.stopPropagation();
        const config = mergeEditorValue(this._orig || {}, ev.detail.value);
        this._config = config;
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
      });
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.schema = EDITOR_SCHEMA;
    const cfg = { ...DEFAULTS, ...this._config };
    cfg.entities = (cfg.entities || []).map((e) => (typeof e === "string" ? e : e.entity));
    this._form.data = cfg;
  }
}

if (typeof customElements !== "undefined") {
  if (!customElements.get("activity-feed-card")) customElements.define("activity-feed-card", ActivityFeedCard);
  if (!customElements.get("activity-feed-card-editor")) customElements.define("activity-feed-card-editor", ActivityFeedCardEditor);
  window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === "activity-feed-card")) {
    window.customCards.push({
      type: "activity-feed-card",
      name: "Activity Feed Card",
      description: "A feed of entity changes, calendar events and notifications.",
      preview: false,
    });
  }
  console.info(`%c ACTIVITY-FEED-CARD %c v${CARD_VERSION} `, "color:white;background:#03a9f4;font-weight:700", "color:#03a9f4;background:white");
}
