// Minimal fake DOM so react-dom/client can render in node (perf_round5.js counts re-renders with it).
function makeNode(type, name) {
  const n = { nodeType: type, nodeName: name, tagName: name, childNodes: [], parentNode: null, style: { setProperty() {}, removeProperty() {} }, attributes: {}, namespaceURI: "http://www.w3.org/1999/xhtml",
    appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); this.childNodes.push(c); c.parentNode = this; return c; },
    insertBefore(c, ref) { if (c.parentNode) c.parentNode.removeChild(c); const i = this.childNodes.indexOf(ref); this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, c); c.parentNode = this; return c; },
    removeChild(c) { const i = this.childNodes.indexOf(c); if (i >= 0) this.childNodes.splice(i, 1); c.parentNode = null; return c; },
    setAttribute(k, v) { this.attributes[k] = String(v); }, removeAttribute(k) { delete this.attributes[k]; }, getAttribute(k) { return this.attributes[k] ?? null; }, hasAttribute(k) { return k in this.attributes; },
    addEventListener() {}, removeEventListener() {}, get firstChild() { return this.childNodes[0] || null; }, get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; },
    get nextSibling() { const p = this.parentNode; if (!p) return null; return p.childNodes[p.childNodes.indexOf(this) + 1] || null; },
    get textContent() { return this.nodeType === 3 ? this.nodeValue : this.childNodes.map((c) => c.textContent).join(""); }, set textContent(v) { this.childNodes = []; if (v) this.appendChild(doc.createTextNode(String(v))); },
  };
  return n;
}
const doc = makeNode(9, "#document");
doc.createElement = (t) => { const n = makeNode(1, String(t).toUpperCase()); n.ownerDocument = doc; return n; };
doc.createElementNS = (ns, t) => doc.createElement(t);
doc.createTextNode = (v) => { const n = makeNode(3, "#text"); n.nodeValue = String(v); n.ownerDocument = doc; return n; };
doc.createComment = (v) => { const n = makeNode(8, "#comment"); n.nodeValue = v; return n; };
doc.ownerDocument = doc; doc.documentElement = doc.createElement("html"); doc.body = doc.createElement("body"); doc.defaultView = null;
global.document = doc; global.window = { document: doc, addEventListener() {}, removeEventListener() {}, location: { protocol: "http:" }, navigator: { userAgent: "node" }, HTMLIFrameElement: function () {}, getComputedStyle: () => ({}) };
global.window.window = global.window; doc.defaultView = global.window;
global.HTMLIFrameElement = function () {}; global.navigator = global.window.navigator;
module.exports = { doc, container: () => { const c = doc.createElement("div"); doc.body.appendChild(c); return c; } };
