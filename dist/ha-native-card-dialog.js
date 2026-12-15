function m(e) {
  return JSON.parse(JSON.stringify(e));
}
function w() {
  return document.querySelector("body > home-assistant");
}
function y() {
  return w()?.shadowRoot?.querySelector("hui-dialog-edit-card") ?? null;
}
function P(e, o) {
  try {
    const n = e?._dirtySlices?.get("__default__")?.initial;
    if (n && typeof n == "object")
      return m(n);
    if (e?._params?.cardConfig)
      return m(e._params.cardConfig);
  } catch {
  }
  return m(o);
}
function _(e, o) {
  if (!e || !o) return;
  const n = (r = 0) => {
    try {
      const s = e._dirtySlices?.get("__default__");
      if (!s) {
        r < 8 && requestAnimationFrame(() => n(r + 1));
        return;
      }
      s.initial = m(o);
      const t = e._effectiveNormalize;
      s.normalizedInitial = typeof t == "function" ? t(m(o)) : m(o), e._publishContext?.();
    } catch {
    }
  };
  requestAnimationFrame(() => n(0));
}
function b(e) {
  const o = e?.views, n = o?.[0]?.sections?.[0]?.cards;
  return Array.isArray(n) ? n : Array.isArray(o?.[0]?.cards) ? o[0].cards : [];
}
function D(e, o, n) {
  const r = w();
  if (!r) return;
  const s = {
    ...e,
    cardConfig: o
  };
  setTimeout(() => {
    r.dispatchEvent(
      new CustomEvent("show-dialog", {
        bubbles: !0,
        composed: !0,
        detail: {
          dialogTag: "hui-dialog-edit-card",
          dialogImport: () => Promise.resolve(),
          dialogParams: s
        }
      })
    ), requestAnimationFrame(() => {
      const t = y();
      t && t._params !== s && typeof t.showDialog == "function" && t.showDialog(s), _(y(), n);
    });
  }, 30);
}
function C(e, o, n, r, s) {
  const t = y();
  if (!t || typeof t.showDialog != "function")
    return s(), !1;
  let d = !1, f;
  const a = Object.prototype.hasOwnProperty.call(t, "closeDialog"), p = t.closeDialog, l = () => {
    t.closeDialog === c && (a ? t.closeDialog = p : delete t.closeDialog);
  }, i = () => {
    d || (d = !0, f !== void 0 && (window.clearTimeout(f), f = void 0), l(), t.removeEventListener("dialog-closed", g), window.removeEventListener("dialog-closed", g, !0), s(), D(o, r(), n));
  };
  function c(...u) {
    return l(), (typeof p == "function" ? p.apply(this, u) : !0) === !1 ? (t.closeDialog = c, !1) : (f === void 0 && (f = window.setTimeout(() => {
      !d && !t?._params && i();
    }, 450)), !0);
  }
  const g = (u) => {
    (u.detail?.dialog === "hui-dialog-edit-card" || u.target === t || typeof u.composedPath == "function" && u.composedPath().includes(t)) && i();
  };
  return t.showDialog(e), t.closeDialog = c, t.addEventListener("dialog-closed", g), window.addEventListener("dialog-closed", g, !0), !0;
}
async function E(e, o, n, r, s) {
  const t = w();
  if (!t) return null;
  const d = {
    type: "grid",
    cards: m(o)
  }, f = {
    config: {
      views: [
        {
          path: "m3e-popup-editor",
          title: "M3E Pop-up",
          sections: [d]
        }
      ]
    },
    editMode: !0,
    saveConfig: s
  }, a = customElements.get("hui-section") ? document.createElement("hui-section") : null;
  if ((!!(a && "path" in a) || !!(customElements.get("hui-view") && !a)) && customElements.get("hui-view")) {
    const i = document.createElement("hui-view");
    i.style.display = "none", i.hass = e, i.index = 0, i.lovelace = f;
    const c = ["views", 0, "sections", 0, "cards"], g = n === "ll-edit-card" && typeof r == "number" ? [...c, r] : c;
    t.appendChild(i);
    try {
      return i.dispatchEvent(
        new CustomEvent(n, {
          bubbles: !0,
          composed: !0,
          detail: { path: g }
        })
      ), () => {
        i.isConnected && i.remove();
      };
    } catch {
      return i.remove(), null;
    } finally {
      i.remove();
    }
  }
  if (!a) return null;
  a.style.display = "none", a.hass = e, a.index = 0, a.viewIndex = 0, a.config = d, a.lovelace = f, t.appendChild(a);
  const l = () => {
    a.isConnected && a.remove();
  };
  try {
    typeof a._initializeConfig == "function" && await a._initializeConfig(), a.updateComplete && await a.updateComplete;
    const i = a._layoutElement;
    if (!i)
      return l(), null;
    const c = n === "ll-edit-card" && typeof r == "number" ? { path: [0, 0, r] } : void 0;
    return i.dispatchEvent(
      new CustomEvent(n, {
        bubbles: !0,
        composed: !0,
        detail: c
      })
    ), l;
  } catch {
    return l(), null;
  }
}
async function x(e) {
  const o = w(), n = y(), r = n?._params ? { ...n._params } : null;
  if (!o || !r) return !1;
  const s = P(n, e.parentConfig);
  let t = !1, d = e.applyCards(e.parentConfig, [...e.cards]);
  const f = async (l) => {
    const i = b(l);
    t = !0, d = e.applyCards(d, i), e.onCardsUpdated(i);
  };
  if (e.mode === "add") {
    let l = null, i = null;
    const c = (u) => {
      const h = u.detail;
      h?.dialogTag === "hui-dialog-edit-card" && (l = h.dialogParams ?? null, u.stopImmediatePropagation?.(), u.stopPropagation());
    }, g = (u) => {
      if (u.detail?.dialog === "hui-dialog-create-card")
        if (o.removeEventListener("show-dialog", c, !0), window.removeEventListener("dialog-closed", g, !0), l) {
          const v = l;
          setTimeout(() => {
            C(
              v,
              r,
              s,
              () => d,
              () => i?.()
            );
          }, 0);
        } else
          i?.(), t && D(r, d, s);
    };
    return o.addEventListener("show-dialog", c, !0), window.addEventListener("dialog-closed", g, !0), i = await E(
      e.hass,
      e.cards,
      "ll-create-card",
      void 0,
      f
    ), i ? !0 : (o.removeEventListener("show-dialog", c, !0), window.removeEventListener("dialog-closed", g, !0), !1);
  }
  if (typeof e.index != "number") return !1;
  let a = null;
  const p = (l) => {
    const i = l.detail;
    i?.dialogTag === "hui-dialog-edit-card" && (o.removeEventListener("show-dialog", p, !0), l.stopImmediatePropagation?.(), l.stopPropagation(), i.dialogParams ? C(
      i.dialogParams,
      r,
      s,
      () => d,
      () => a?.()
    ) : a?.());
  };
  return o.addEventListener("show-dialog", p, !0), a = await E(
    e.hass,
    e.cards,
    "ll-edit-card",
    e.index,
    f
  ), a ? !0 : (o.removeEventListener("show-dialog", p, !0), !1);
}
async function A(e) {
  return x({
    hass: e.hass,
    parentConfig: e.popupConfig,
    cards: e.popupConfig.cards ?? [],
    applyCards: (o, n) => ({ ...o, cards: n }),
    mode: e.mode,
    index: e.index,
    onCardsUpdated: e.onCardsUpdated
  });
}
function L() {
  try {
    const e = y()?.shadowRoot?.querySelector(
      "ha-dialog > div.content > div.element-preview"
    );
    e && e.style.overflowY !== "auto" && (e.style.position = "sticky", e.style.top = "0", e.style.maxHeight = "calc(100vh - 210px)", e.style.overflowY = "auto");
  } catch {
  }
}
export {
  x as a,
  L as e,
  A as o
};
