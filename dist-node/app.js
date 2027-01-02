"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/yaml/dist/nodes/identity.js
var require_identity = __commonJS({
  "node_modules/yaml/dist/nodes/identity.js"(exports2) {
    "use strict";
    var ALIAS = /* @__PURE__ */ Symbol.for("yaml.alias");
    var DOC = /* @__PURE__ */ Symbol.for("yaml.document");
    var MAP = /* @__PURE__ */ Symbol.for("yaml.map");
    var PAIR = /* @__PURE__ */ Symbol.for("yaml.pair");
    var SCALAR = /* @__PURE__ */ Symbol.for("yaml.scalar");
    var SEQ = /* @__PURE__ */ Symbol.for("yaml.seq");
    var NODE_TYPE = /* @__PURE__ */ Symbol.for("yaml.node.type");
    var isAlias = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === ALIAS;
    var isDocument = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === DOC;
    var isMap = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === MAP;
    var isPair = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === PAIR;
    var isScalar = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SCALAR;
    var isSeq = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SEQ;
    function isCollection(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case MAP:
          case SEQ:
            return true;
        }
      return false;
    }
    function isNode(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case ALIAS:
          case MAP:
          case SCALAR:
          case SEQ:
            return true;
        }
      return false;
    }
    var hasAnchor = (node) => (isScalar(node) || isCollection(node)) && !!node.anchor;
    exports2.ALIAS = ALIAS;
    exports2.DOC = DOC;
    exports2.MAP = MAP;
    exports2.NODE_TYPE = NODE_TYPE;
    exports2.PAIR = PAIR;
    exports2.SCALAR = SCALAR;
    exports2.SEQ = SEQ;
    exports2.hasAnchor = hasAnchor;
    exports2.isAlias = isAlias;
    exports2.isCollection = isCollection;
    exports2.isDocument = isDocument;
    exports2.isMap = isMap;
    exports2.isNode = isNode;
    exports2.isPair = isPair;
    exports2.isScalar = isScalar;
    exports2.isSeq = isSeq;
  }
});

// node_modules/yaml/dist/visit.js
var require_visit = __commonJS({
  "node_modules/yaml/dist/visit.js"(exports2) {
    "use strict";
    var identity = require_identity();
    var BREAK = /* @__PURE__ */ Symbol("break visit");
    var SKIP = /* @__PURE__ */ Symbol("skip children");
    var REMOVE = /* @__PURE__ */ Symbol("remove node");
    function visit(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity.isDocument(node)) {
        const cd = visit_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        visit_(null, node, visitor_, Object.freeze([]));
    }
    visit.BREAK = BREAK;
    visit.SKIP = SKIP;
    visit.REMOVE = REMOVE;
    function visit_(key, node, visitor, path) {
      const ctrl = callVisitor(key, node, visitor, path);
      if (identity.isNode(ctrl) || identity.isPair(ctrl)) {
        replaceNode(key, path, ctrl);
        return visit_(key, ctrl, visitor, path);
      }
      if (typeof ctrl !== "symbol") {
        if (identity.isCollection(node)) {
          path = Object.freeze(path.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = visit_(i, node.items[i], visitor, path);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity.isPair(node)) {
          path = Object.freeze(path.concat(node));
          const ck = visit_("key", node.key, visitor, path);
          if (ck === BREAK)
            return BREAK;
          else if (ck === REMOVE)
            node.key = null;
          const cv = visit_("value", node.value, visitor, path);
          if (cv === BREAK)
            return BREAK;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    async function visitAsync(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity.isDocument(node)) {
        const cd = await visitAsync_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        await visitAsync_(null, node, visitor_, Object.freeze([]));
    }
    visitAsync.BREAK = BREAK;
    visitAsync.SKIP = SKIP;
    visitAsync.REMOVE = REMOVE;
    async function visitAsync_(key, node, visitor, path) {
      const ctrl = await callVisitor(key, node, visitor, path);
      if (identity.isNode(ctrl) || identity.isPair(ctrl)) {
        replaceNode(key, path, ctrl);
        return visitAsync_(key, ctrl, visitor, path);
      }
      if (typeof ctrl !== "symbol") {
        if (identity.isCollection(node)) {
          path = Object.freeze(path.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = await visitAsync_(i, node.items[i], visitor, path);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity.isPair(node)) {
          path = Object.freeze(path.concat(node));
          const ck = await visitAsync_("key", node.key, visitor, path);
          if (ck === BREAK)
            return BREAK;
          else if (ck === REMOVE)
            node.key = null;
          const cv = await visitAsync_("value", node.value, visitor, path);
          if (cv === BREAK)
            return BREAK;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    function initVisitor(visitor) {
      if (typeof visitor === "object" && (visitor.Collection || visitor.Node || visitor.Value)) {
        return Object.assign({
          Alias: visitor.Node,
          Map: visitor.Node,
          Scalar: visitor.Node,
          Seq: visitor.Node
        }, visitor.Value && {
          Map: visitor.Value,
          Scalar: visitor.Value,
          Seq: visitor.Value
        }, visitor.Collection && {
          Map: visitor.Collection,
          Seq: visitor.Collection
        }, visitor);
      }
      return visitor;
    }
    function callVisitor(key, node, visitor, path) {
      if (typeof visitor === "function")
        return visitor(key, node, path);
      if (identity.isMap(node))
        return visitor.Map?.(key, node, path);
      if (identity.isSeq(node))
        return visitor.Seq?.(key, node, path);
      if (identity.isPair(node))
        return visitor.Pair?.(key, node, path);
      if (identity.isScalar(node))
        return visitor.Scalar?.(key, node, path);
      if (identity.isAlias(node))
        return visitor.Alias?.(key, node, path);
      return void 0;
    }
    function replaceNode(key, path, node) {
      const parent = path[path.length - 1];
      if (identity.isCollection(parent)) {
        parent.items[key] = node;
      } else if (identity.isPair(parent)) {
        if (key === "key")
          parent.key = node;
        else
          parent.value = node;
      } else if (identity.isDocument(parent)) {
        parent.contents = node;
      } else {
        const pt = identity.isAlias(parent) ? "alias" : "scalar";
        throw new Error(`Cannot replace node with ${pt} parent`);
      }
    }
    exports2.visit = visit;
    exports2.visitAsync = visitAsync;
  }
});

// node_modules/yaml/dist/doc/directives.js
var require_directives = __commonJS({
  "node_modules/yaml/dist/doc/directives.js"(exports2) {
    "use strict";
    var identity = require_identity();
    var visit = require_visit();
    var escapeChars = {
      "!": "%21",
      ",": "%2C",
      "[": "%5B",
      "]": "%5D",
      "{": "%7B",
      "}": "%7D"
    };
    var escapeTagName = (tn) => tn.replace(/[!,[\]{}]/g, (ch) => escapeChars[ch]);
    var Directives = class _Directives {
      constructor(yaml, tags) {
        this.docStart = null;
        this.docEnd = false;
        this.yaml = Object.assign({}, _Directives.defaultYaml, yaml);
        this.tags = Object.assign({}, _Directives.defaultTags, tags);
      }
      clone() {
        const copy = new _Directives(this.yaml, this.tags);
        copy.docStart = this.docStart;
        return copy;
      }
      /**
       * During parsing, get a Directives instance for the current document and
       * update the stream state according to the current version's spec.
       */
      atDocument() {
        const res = new _Directives(this.yaml, this.tags);
        switch (this.yaml.version) {
          case "1.1":
            this.atNextDocument = true;
            break;
          case "1.2":
            this.atNextDocument = false;
            this.yaml = {
              explicit: _Directives.defaultYaml.explicit,
              version: "1.2"
            };
            this.tags = Object.assign({}, _Directives.defaultTags);
            break;
        }
        return res;
      }
      /**
       * @param onError - May be called even if the action was successful
       * @returns `true` on success
       */
      add(line, onError) {
        if (this.atNextDocument) {
          this.yaml = { explicit: _Directives.defaultYaml.explicit, version: "1.1" };
          this.tags = Object.assign({}, _Directives.defaultTags);
          this.atNextDocument = false;
        }
        const parts = line.trim().split(/[ \t]+/);
        const name = parts.shift();
        switch (name) {
          case "%TAG": {
            if (parts.length !== 2) {
              onError(0, "%TAG directive should contain exactly two parts");
              if (parts.length < 2)
                return false;
            }
            const [handle, prefix] = parts;
            this.tags[handle] = prefix;
            return true;
          }
          case "%YAML": {
            this.yaml.explicit = true;
            if (parts.length !== 1) {
              onError(0, "%YAML directive should contain exactly one part");
              return false;
            }
            const [version] = parts;
            if (version === "1.1" || version === "1.2") {
              this.yaml.version = version;
              return true;
            } else {
              const isValid = /^\d+\.\d+$/.test(version);
              onError(6, `Unsupported YAML version ${version}`, isValid);
              return false;
            }
          }
          default:
            onError(0, `Unknown directive ${name}`, true);
            return false;
        }
      }
      /**
       * Resolves a tag, matching handles to those defined in %TAG directives.
       *
       * @returns Resolved tag, which may also be the non-specific tag `'!'` or a
       *   `'!local'` tag, or `null` if unresolvable.
       */
      tagName(source, onError) {
        if (source === "!")
          return "!";
        if (source[0] !== "!") {
          onError(`Not a valid tag: ${source}`);
          return null;
        }
        if (source[1] === "<") {
          const verbatim = source.slice(2, -1);
          if (verbatim === "!" || verbatim === "!!") {
            onError(`Verbatim tags aren't resolved, so ${source} is invalid.`);
            return null;
          }
          if (source[source.length - 1] !== ">")
            onError("Verbatim tags must end with a >");
          return verbatim;
        }
        const [, handle, suffix] = source.match(/^(.*!)([^!]*)$/s);
        if (!suffix)
          onError(`The ${source} tag has no suffix`);
        const prefix = this.tags[handle];
        if (prefix) {
          try {
            return prefix + decodeURIComponent(suffix);
          } catch (error) {
            onError(String(error));
            return null;
          }
        }
        if (handle === "!")
          return source;
        onError(`Could not resolve tag: ${source}`);
        return null;
      }
      /**
       * Given a fully resolved tag, returns its printable string form,
       * taking into account current tag prefixes and defaults.
       */
      tagString(tag) {
        for (const [handle, prefix] of Object.entries(this.tags)) {
          if (tag.startsWith(prefix))
            return handle + escapeTagName(tag.substring(prefix.length));
        }
        return tag[0] === "!" ? tag : `!<${tag}>`;
      }
      toString(doc) {
        const lines = this.yaml.explicit ? [`%YAML ${this.yaml.version || "1.2"}`] : [];
        const tagEntries = Object.entries(this.tags);
        let tagNames;
        if (doc && tagEntries.length > 0 && identity.isNode(doc.contents)) {
          const tags = {};
          visit.visit(doc.contents, (_key, node) => {
            if (identity.isNode(node) && node.tag)
              tags[node.tag] = true;
          });
          tagNames = Object.keys(tags);
        } else
          tagNames = [];
        for (const [handle, prefix] of tagEntries) {
          if (handle === "!!" && prefix === "tag:yaml.org,2002:")
            continue;
          if (!doc || tagNames.some((tn) => tn.startsWith(prefix)))
            lines.push(`%TAG ${handle} ${prefix}`);
        }
        return lines.join("\n");
      }
    };
    Directives.defaultYaml = { explicit: false, version: "1.2" };
    Directives.defaultTags = { "!!": "tag:yaml.org,2002:" };
    exports2.Directives = Directives;
  }
});

// node_modules/yaml/dist/doc/anchors.js
var require_anchors = __commonJS({
  "node_modules/yaml/dist/doc/anchors.js"(exports2) {
    "use strict";
    var identity = require_identity();
    var visit = require_visit();
    function anchorIsValid(anchor) {
      if (/[\x00-\x19\s,[\]{}]/.test(anchor)) {
        const sa = JSON.stringify(anchor);
        const msg = `Anchor must not contain whitespace or control characters: ${sa}`;
        throw new Error(msg);
      }
      return true;
    }
    function anchorNames(root2) {
      const anchors = /* @__PURE__ */ new Set();
      visit.visit(root2, {
        Value(_key, node) {
          if (node.anchor)
            anchors.add(node.anchor);
        }
      });
      return anchors;
    }
    function findNewAnchor(prefix, exclude) {
      for (let i = 1; true; ++i) {
        const name = `${prefix}${i}`;
        if (!exclude.has(name))
          return name;
      }
    }
    function createNodeAnchors(doc, prefix) {
      const aliasObjects = [];
      const sourceObjects = /* @__PURE__ */ new Map();
      let prevAnchors = null;
      return {
        onAnchor: (source) => {
          aliasObjects.push(source);
          prevAnchors ?? (prevAnchors = anchorNames(doc));
          const anchor = findNewAnchor(prefix, prevAnchors);
          prevAnchors.add(anchor);
          return anchor;
        },
        /**
         * With circular references, the source node is only resolved after all
         * of its child nodes are. This is why anchors are set only after all of
         * the nodes have been created.
         */
        setAnchors: () => {
          for (const source of aliasObjects) {
            const ref = sourceObjects.get(source);
            if (typeof ref === "object" && ref.anchor && (identity.isScalar(ref.node) || identity.isCollection(ref.node))) {
              ref.node.anchor = ref.anchor;
            } else {
              const error = new Error("Failed to resolve repeated object (this should not happen)");
              error.source = source;
              throw error;
            }
          }
        },
        sourceObjects
      };
    }
    exports2.anchorIsValid = anchorIsValid;
    exports2.anchorNames = anchorNames;
    exports2.createNodeAnchors = createNodeAnchors;
    exports2.findNewAnchor = findNewAnchor;
  }
});

// node_modules/yaml/dist/doc/applyReviver.js
var require_applyReviver = __commonJS({
  "node_modules/yaml/dist/doc/applyReviver.js"(exports2) {
    "use strict";
    function applyReviver(reviver, obj, key, val) {
      if (val && typeof val === "object") {
        if (Array.isArray(val)) {
          for (let i = 0, len = val.length; i < len; ++i) {
            const v0 = val[i];
            const v1 = applyReviver(reviver, val, String(i), v0);
            if (v1 === void 0)
              delete val[i];
            else if (v1 !== v0)
              val[i] = v1;
          }
        } else if (val instanceof Map) {
          for (const k of Array.from(val.keys())) {
            const v0 = val.get(k);
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              val.delete(k);
            else if (v1 !== v0)
              val.set(k, v1);
          }
        } else if (val instanceof Set) {
          for (const v0 of Array.from(val)) {
            const v1 = applyReviver(reviver, val, v0, v0);
            if (v1 === void 0)
              val.delete(v0);
            else if (v1 !== v0) {
              val.delete(v0);
              val.add(v1);
            }
          }
        } else {
          for (const [k, v0] of Object.entries(val)) {
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              delete val[k];
            else if (v1 !== v0)
              val[k] = v1;
          }
        }
      }
      return reviver.call(obj, key, val);
    }
    exports2.applyReviver = applyReviver;
  }
});

// node_modules/yaml/dist/nodes/toJS.js
var require_toJS = __commonJS({
  "node_modules/yaml/dist/nodes/toJS.js"(exports2) {
    "use strict";
    var identity = require_identity();
    function toJS(value, arg, ctx2) {
      if (Array.isArray(value))
        return value.map((v, i) => toJS(v, String(i), ctx2));
      if (value && typeof value.toJSON === "function") {
        if (!ctx2 || !identity.hasAnchor(value))
          return value.toJSON(arg, ctx2);
        const data = { aliasCount: 0, count: 1, res: void 0 };
        ctx2.anchors.set(value, data);
        ctx2.onCreate = (res2) => {
          data.res = res2;
          delete ctx2.onCreate;
        };
        const res = value.toJSON(arg, ctx2);
        if (ctx2.onCreate)
          ctx2.onCreate(res);
        return res;
      }
      if (typeof value === "bigint" && !ctx2?.keep)
        return Number(value);
      return value;
    }
    exports2.toJS = toJS;
  }
});

// node_modules/yaml/dist/nodes/Node.js
var require_Node = __commonJS({
  "node_modules/yaml/dist/nodes/Node.js"(exports2) {
    "use strict";
    var applyReviver = require_applyReviver();
    var identity = require_identity();
    var toJS = require_toJS();
    var NodeBase = class {
      constructor(type) {
        Object.defineProperty(this, identity.NODE_TYPE, { value: type });
      }
      /** Create a copy of this node.  */
      clone() {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** A plain JavaScript representation of this node. */
      toJS(doc, { mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        if (!identity.isDocument(doc))
          throw new TypeError("A document argument is required");
        const ctx2 = {
          anchors: /* @__PURE__ */ new Map(),
          doc,
          keep: true,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this, "", ctx2);
        if (typeof onAnchor === "function")
          for (const { count, res: res2 } of ctx2.anchors.values())
            onAnchor(res2, count);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
    };
    exports2.NodeBase = NodeBase;
  }
});

// node_modules/yaml/dist/nodes/Alias.js
var require_Alias = __commonJS({
  "node_modules/yaml/dist/nodes/Alias.js"(exports2) {
    "use strict";
    var anchors = require_anchors();
    var visit = require_visit();
    var identity = require_identity();
    var Node3 = require_Node();
    var toJS = require_toJS();
    var Alias = class extends Node3.NodeBase {
      constructor(source) {
        super(identity.ALIAS);
        this.source = source;
        Object.defineProperty(this, "tag", {
          set() {
            throw new Error("Alias nodes cannot have tags");
          }
        });
      }
      /**
       * Resolve the value of this alias within `doc`, finding the last
       * instance of the `source` anchor before this node.
       */
      resolve(doc, ctx2) {
        if (ctx2?.maxAliasCount === 0)
          throw new ReferenceError("Alias resolution is disabled");
        let nodes;
        if (ctx2?.aliasResolveCache) {
          nodes = ctx2.aliasResolveCache;
        } else {
          nodes = [];
          visit.visit(doc, {
            Node: (_key, node) => {
              if (identity.isAlias(node) || identity.hasAnchor(node))
                nodes.push(node);
            }
          });
          if (ctx2)
            ctx2.aliasResolveCache = nodes;
        }
        let found = void 0;
        for (const node of nodes) {
          if (node === this)
            break;
          if (node.anchor === this.source)
            found = node;
        }
        if (found && ctx2) {
          const { anchors: anchors2, doc: doc2, maxAliasCount } = ctx2;
          let data = anchors2.get(found);
          if (!data) {
            toJS.toJS(found, null, ctx2);
            data = anchors2.get(found);
          }
          if (data?.res === void 0) {
            const msg = "This should not happen: Alias anchor was not resolved?";
            throw new ReferenceError(msg);
          }
          if (maxAliasCount >= 0) {
            data.count += 1;
            if (data.aliasCount === 0)
              data.aliasCount = getAliasCount(doc2, found, anchors2);
            if (data.count * data.aliasCount > maxAliasCount) {
              const msg = "Excessive alias count indicates a resource exhaustion attack";
              throw new ReferenceError(msg);
            }
          }
        }
        return found;
      }
      toJSON(_arg, ctx2) {
        if (!ctx2)
          return { source: this.source };
        const source = this.resolve(ctx2.doc, ctx2);
        if (!source) {
          const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
          throw new ReferenceError(msg);
        }
        return ctx2.anchors.get(source).res;
      }
      toString(ctx2, _onComment, _onChompKeep) {
        const src = `*${this.source}`;
        if (ctx2) {
          anchors.anchorIsValid(this.source);
          if (ctx2.options.verifyAliasOrder && !ctx2.anchors.has(this.source)) {
            const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
            throw new Error(msg);
          }
          if (ctx2.implicitKey)
            return `${src} `;
        }
        return src;
      }
    };
    function getAliasCount(doc, node, anchors2) {
      if (identity.isAlias(node)) {
        const source = node.resolve(doc);
        const anchor = anchors2 && source && anchors2.get(source);
        return anchor ? anchor.count * anchor.aliasCount : 0;
      } else if (identity.isCollection(node)) {
        let count = 0;
        for (const item of node.items) {
          const c = getAliasCount(doc, item, anchors2);
          if (c > count)
            count = c;
        }
        return count;
      } else if (identity.isPair(node)) {
        const kc = getAliasCount(doc, node.key, anchors2);
        const vc = getAliasCount(doc, node.value, anchors2);
        return Math.max(kc, vc);
      }
      return 1;
    }
    exports2.Alias = Alias;
  }
});

// node_modules/yaml/dist/nodes/Scalar.js
var require_Scalar = __commonJS({
  "node_modules/yaml/dist/nodes/Scalar.js"(exports2) {
    "use strict";
    var identity = require_identity();
    var Node3 = require_Node();
    var toJS = require_toJS();
    var isScalarValue = (value) => !value || typeof value !== "function" && typeof value !== "object";
    var Scalar = class extends Node3.NodeBase {
      constructor(value) {
        super(identity.SCALAR);
        this.value = value;
      }
      toJSON(arg, ctx2) {
        return ctx2?.keep ? this.value : toJS.toJS(this.value, arg, ctx2);
      }
      toString() {
        return String(this.value);
      }
    };
    Scalar.BLOCK_FOLDED = "BLOCK_FOLDED";
    Scalar.BLOCK_LITERAL = "BLOCK_LITERAL";
    Scalar.PLAIN = "PLAIN";
    Scalar.QUOTE_DOUBLE = "QUOTE_DOUBLE";
    Scalar.QUOTE_SINGLE = "QUOTE_SINGLE";
    exports2.Scalar = Scalar;
    exports2.isScalarValue = isScalarValue;
  }
});

// node_modules/yaml/dist/doc/createNode.js
var require_createNode = __commonJS({
  "node_modules/yaml/dist/doc/createNode.js"(exports2) {
    "use strict";
    var Alias = require_Alias();
    var identity = require_identity();
    var Scalar = require_Scalar();
    var defaultTagPrefix = "tag:yaml.org,2002:";
    function findTagObject(value, tagName, tags) {
      if (tagName) {
        const match2 = tags.filter((t) => t.tag === tagName);
        const tagObj = match2.find((t) => !t.format) ?? match2[0];
        if (!tagObj)
          throw new Error(`Tag ${tagName} not found`);
        return tagObj;
      }
      return tags.find((t) => t.identify?.(value) && !t.format);
    }
    function createNode(value, tagName, ctx2) {
      if (identity.isDocument(value))
        value = value.contents;
      if (identity.isNode(value))
        return value;
      if (identity.isPair(value)) {
        const map = ctx2.schema[identity.MAP].createNode?.(ctx2.schema, null, ctx2);
        map.items.push(value);
        return map;
      }
      if (value instanceof String || value instanceof Number || value instanceof Boolean || typeof BigInt !== "undefined" && value instanceof BigInt) {
        value = value.valueOf();
      }
      const { aliasDuplicateObjects, onAnchor, onTagObj, schema, sourceObjects } = ctx2;
      let ref = void 0;
      if (aliasDuplicateObjects && value && typeof value === "object") {
        ref = sourceObjects.get(value);
        if (ref) {
          ref.anchor ?? (ref.anchor = onAnchor(value));
          return new Alias.Alias(ref.anchor);
        } else {
          ref = { anchor: null, node: null };
          sourceObjects.set(value, ref);
        }
      }
      if (tagName?.startsWith("!!"))
        tagName = defaultTagPrefix + tagName.slice(2);
      let tagObj = findTagObject(value, tagName, schema.tags);
      if (!tagObj) {
        if (value && typeof value.toJSON === "function") {
          value = value.toJSON();
        }
        if (!value || typeof value !== "object") {
          const node2 = new Scalar.Scalar(value);
          if (ref)
            ref.node = node2;
          return node2;
        }
        tagObj = value instanceof Map ? schema[identity.MAP] : Symbol.iterator in Object(value) ? schema[identity.SEQ] : schema[identity.MAP];
      }
      if (onTagObj) {
        onTagObj(tagObj);
        delete ctx2.onTagObj;
      }
      const node = tagObj?.createNode ? tagObj.createNode(ctx2.schema, value, ctx2) : typeof tagObj?.nodeClass?.from === "function" ? tagObj.nodeClass.from(ctx2.schema, value, ctx2) : new Scalar.Scalar(value);
      if (tagName)
        node.tag = tagName;
      else if (!tagObj.default)
        node.tag = tagObj.tag;
      if (ref)
        ref.node = node;
      return node;
    }
    exports2.createNode = createNode;
  }
});

// node_modules/yaml/dist/nodes/Collection.js
var require_Collection = __commonJS({
  "node_modules/yaml/dist/nodes/Collection.js"(exports2) {
    "use strict";
    var createNode = require_createNode();
    var identity = require_identity();
    var Node3 = require_Node();
    function collectionFromPath(schema, path, value) {
      let v = value;
      for (let i = path.length - 1; i >= 0; --i) {
        const k = path[i];
        if (typeof k === "number" && Number.isInteger(k) && k >= 0) {
          const a = [];
          a[k] = v;
          v = a;
        } else {
          v = /* @__PURE__ */ new Map([[k, v]]);
        }
      }
      return createNode.createNode(v, void 0, {
        aliasDuplicateObjects: false,
        keepUndefined: false,
        onAnchor: () => {
          throw new Error("This should not happen, please report a bug.");
        },
        schema,
        sourceObjects: /* @__PURE__ */ new Map()
      });
    }
    var isEmptyPath = (path) => path == null || typeof path === "object" && !!path[Symbol.iterator]().next().done;
    var Collection = class extends Node3.NodeBase {
      constructor(type, schema) {
        super(type);
        Object.defineProperty(this, "schema", {
          value: schema,
          configurable: true,
          enumerable: false,
          writable: true
        });
      }
      /**
       * Create a copy of this collection.
       *
       * @param schema - If defined, overwrites the original's schema
       */
      clone(schema) {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (schema)
          copy.schema = schema;
        copy.items = copy.items.map((it) => identity.isNode(it) || identity.isPair(it) ? it.clone(schema) : it);
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /**
       * Adds a value to the collection. For `!!map` and `!!omap` the value must
       * be a Pair instance or a `{ key, value }` object, which may not have a key
       * that already exists in the map.
       */
      addIn(path, value) {
        if (isEmptyPath(path))
          this.add(value);
        else {
          const [key, ...rest] = path;
          const node = this.get(key, true);
          if (identity.isCollection(node))
            node.addIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
      /**
       * Removes a value from the collection.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path) {
        const [key, ...rest] = path;
        if (rest.length === 0)
          return this.delete(key);
        const node = this.get(key, true);
        if (identity.isCollection(node))
          return node.deleteIn(rest);
        else
          throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path, keepScalar) {
        const [key, ...rest] = path;
        const node = this.get(key, true);
        if (rest.length === 0)
          return !keepScalar && identity.isScalar(node) ? node.value : node;
        else
          return identity.isCollection(node) ? node.getIn(rest, keepScalar) : void 0;
      }
      hasAllNullValues(allowScalar) {
        return this.items.every((node) => {
          if (!identity.isPair(node))
            return false;
          const n = node.value;
          return n == null || allowScalar && identity.isScalar(n) && n.value == null && !n.commentBefore && !n.comment && !n.tag;
        });
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       */
      hasIn(path) {
        const [key, ...rest] = path;
        if (rest.length === 0)
          return this.has(key);
        const node = this.get(key, true);
        return identity.isCollection(node) ? node.hasIn(rest) : false;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path, value) {
        const [key, ...rest] = path;
        if (rest.length === 0) {
          this.set(key, value);
        } else {
          const node = this.get(key, true);
          if (identity.isCollection(node))
            node.setIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
    };
    exports2.Collection = Collection;
    exports2.collectionFromPath = collectionFromPath;
    exports2.isEmptyPath = isEmptyPath;
  }
});

// node_modules/yaml/dist/stringify/stringifyComment.js
var require_stringifyComment = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyComment.js"(exports2) {
    "use strict";
    var stringifyComment = (str) => str.replace(/^(?!$)(?: $)?/gm, "#");
    function indentComment(comment, indent) {
      if (/^\n+$/.test(comment))
        return comment.substring(1);
      return indent ? comment.replace(/^(?! *$)/gm, indent) : comment;
    }
    var lineComment = (str, indent, comment) => str.endsWith("\n") ? indentComment(comment, indent) : comment.includes("\n") ? "\n" + indentComment(comment, indent) : (str.endsWith(" ") ? "" : " ") + comment;
    exports2.indentComment = indentComment;
    exports2.lineComment = lineComment;
    exports2.stringifyComment = stringifyComment;
  }
});

// node_modules/yaml/dist/stringify/foldFlowLines.js
var require_foldFlowLines = __commonJS({
  "node_modules/yaml/dist/stringify/foldFlowLines.js"(exports2) {
    "use strict";
    var FOLD_FLOW = "flow";
    var FOLD_BLOCK = "block";
    var FOLD_QUOTED = "quoted";
    function foldFlowLines(text, indent, mode = "flow", { indentAtStart, lineWidth = 80, minContentWidth = 20, onFold, onOverflow } = {}) {
      if (!lineWidth || lineWidth < 0)
        return text;
      if (lineWidth < minContentWidth)
        minContentWidth = 0;
      const endStep = Math.max(1 + minContentWidth, 1 + lineWidth - indent.length);
      if (text.length <= endStep)
        return text;
      const folds = [];
      const escapedFolds = {};
      let end = lineWidth - indent.length;
      if (typeof indentAtStart === "number") {
        if (indentAtStart > lineWidth - Math.max(2, minContentWidth))
          folds.push(0);
        else
          end = lineWidth - indentAtStart;
      }
      let split = void 0;
      let prev = void 0;
      let overflow = false;
      let i = -1;
      let escStart = -1;
      let escEnd = -1;
      if (mode === FOLD_BLOCK) {
        i = consumeMoreIndentedLines(text, i, indent.length);
        if (i !== -1)
          end = i + endStep;
      }
      for (let ch; ch = text[i += 1]; ) {
        if (mode === FOLD_QUOTED && ch === "\\") {
          escStart = i;
          switch (text[i + 1]) {
            case "x":
              i += 3;
              break;
            case "u":
              i += 5;
              break;
            case "U":
              i += 9;
              break;
            default:
              i += 1;
          }
          escEnd = i;
        }
        if (ch === "\n") {
          if (mode === FOLD_BLOCK)
            i = consumeMoreIndentedLines(text, i, indent.length);
          end = i + indent.length + endStep;
          split = void 0;
        } else {
          if (ch === " " && prev && prev !== " " && prev !== "\n" && prev !== "	") {
            const next = text[i + 1];
            if (next && next !== " " && next !== "\n" && next !== "	")
              split = i;
          }
          if (i >= end) {
            if (split) {
              folds.push(split);
              end = split + endStep;
              split = void 0;
            } else if (mode === FOLD_QUOTED) {
              while (prev === " " || prev === "	") {
                prev = ch;
                ch = text[i += 1];
                overflow = true;
              }
              const j = i > escEnd + 1 ? i - 2 : escStart - 1;
              if (escapedFolds[j])
                return text;
              folds.push(j);
              escapedFolds[j] = true;
              end = j + endStep;
              split = void 0;
            } else {
              overflow = true;
            }
          }
        }
        prev = ch;
      }
      if (overflow && onOverflow)
        onOverflow();
      if (folds.length === 0)
        return text;
      if (onFold)
        onFold();
      let res = text.slice(0, folds[0]);
      for (let i2 = 0; i2 < folds.length; ++i2) {
        const fold = folds[i2];
        const end2 = folds[i2 + 1] || text.length;
        if (fold === 0)
          res = `
${indent}${text.slice(0, end2)}`;
        else {
          if (mode === FOLD_QUOTED && escapedFolds[fold])
            res += `${text[fold]}\\`;
          res += `
${indent}${text.slice(fold + 1, end2)}`;
        }
      }
      return res;
    }
    function consumeMoreIndentedLines(text, i, indent) {
      let end = i;
      let start = i + 1;
      let ch = text[start];
      while (ch === " " || ch === "	") {
        if (i < start + indent) {
          ch = text[++i];
        } else {
          do {
            ch = text[++i];
          } while (ch && ch !== "\n");
          end = i;
          start = i + 1;
          ch = text[start];
        }
      }
      return end;
    }
    exports2.FOLD_BLOCK = FOLD_BLOCK;
    exports2.FOLD_FLOW = FOLD_FLOW;
    exports2.FOLD_QUOTED = FOLD_QUOTED;
    exports2.foldFlowLines = foldFlowLines;
  }
});

// node_modules/yaml/dist/stringify/stringifyString.js
var require_stringifyString = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyString.js"(exports2) {
    "use strict";
    var Scalar = require_Scalar();
    var foldFlowLines = require_foldFlowLines();
    var getFoldOptions = (ctx2, isBlock) => ({
      indentAtStart: isBlock ? ctx2.indent.length : ctx2.indentAtStart,
      lineWidth: ctx2.options.lineWidth,
      minContentWidth: ctx2.options.minContentWidth
    });
    var containsDocumentMarker = (str) => /^(%|---|\.\.\.)/m.test(str);
    function lineLengthOverLimit(str, lineWidth, indentLength) {
      if (!lineWidth || lineWidth < 0)
        return false;
      const limit = lineWidth - indentLength;
      const strLen = str.length;
      if (strLen <= limit)
        return false;
      for (let i = 0, start = 0; i < strLen; ++i) {
        if (str[i] === "\n") {
          if (i - start > limit)
            return true;
          start = i + 1;
          if (strLen - start <= limit)
            return false;
        }
      }
      return true;
    }
    function doubleQuotedString(value, ctx2) {
      const json2 = JSON.stringify(value);
      if (ctx2.options.doubleQuotedAsJSON)
        return json2;
      const { implicitKey } = ctx2;
      const minMultiLineLength = ctx2.options.doubleQuotedMinMultiLineLength;
      const indent = ctx2.indent || (containsDocumentMarker(value) ? "  " : "");
      let str = "";
      let start = 0;
      for (let i = 0, ch = json2[i]; ch; ch = json2[++i]) {
        if (ch === " " && json2[i + 1] === "\\" && json2[i + 2] === "n") {
          str += json2.slice(start, i) + "\\ ";
          i += 1;
          start = i;
          ch = "\\";
        }
        if (ch === "\\")
          switch (json2[i + 1]) {
            case "u":
              {
                str += json2.slice(start, i);
                const code = json2.substr(i + 2, 4);
                switch (code) {
                  case "0000":
                    str += "\\0";
                    break;
                  case "0007":
                    str += "\\a";
                    break;
                  case "000b":
                    str += "\\v";
                    break;
                  case "001b":
                    str += "\\e";
                    break;
                  case "0085":
                    str += "\\N";
                    break;
                  case "00a0":
                    str += "\\_";
                    break;
                  case "2028":
                    str += "\\L";
                    break;
                  case "2029":
                    str += "\\P";
                    break;
                  default:
                    if (code.substr(0, 2) === "00")
                      str += "\\x" + code.substr(2);
                    else
                      str += json2.substr(i, 6);
                }
                i += 5;
                start = i + 1;
              }
              break;
            case "n":
              if (implicitKey || json2[i + 2] === '"' || json2.length < minMultiLineLength) {
                i += 1;
              } else {
                str += json2.slice(start, i) + "\n\n";
                while (json2[i + 2] === "\\" && json2[i + 3] === "n" && json2[i + 4] !== '"') {
                  str += "\n";
                  i += 2;
                }
                str += indent;
                if (json2[i + 2] === " ")
                  str += "\\";
                i += 1;
                start = i + 1;
              }
              break;
            default:
              i += 1;
          }
      }
      str = start ? str + json2.slice(start) : json2;
      return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_QUOTED, getFoldOptions(ctx2, false));
    }
    function singleQuotedString(value, ctx2) {
      if (ctx2.options.singleQuote === false || ctx2.implicitKey && value.includes("\n") || /[ \t]\n|\n[ \t]/.test(value))
        return doubleQuotedString(value, ctx2);
      const indent = ctx2.indent || (containsDocumentMarker(value) ? "  " : "");
      const res = "'" + value.replace(/'/g, "''").replace(/\n+/g, `$&
${indent}`) + "'";
      return ctx2.implicitKey ? res : foldFlowLines.foldFlowLines(res, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx2, false));
    }
    function quotedString(value, ctx2) {
      const { singleQuote } = ctx2.options;
      let qs;
      if (singleQuote === false)
        qs = doubleQuotedString;
      else {
        const hasDouble = value.includes('"');
        const hasSingle = value.includes("'");
        if (hasDouble && !hasSingle)
          qs = singleQuotedString;
        else if (hasSingle && !hasDouble)
          qs = doubleQuotedString;
        else
          qs = singleQuote ? singleQuotedString : doubleQuotedString;
      }
      return qs(value, ctx2);
    }
    var blockEndNewlines;
    try {
      blockEndNewlines = new RegExp("(^|(?<!\n))\n+(?!\n|$)", "g");
    } catch {
      blockEndNewlines = /\n+(?!\n|$)/g;
    }
    function blockString({ comment, type, value }, ctx2, onComment, onChompKeep) {
      const { blockQuote, commentString, lineWidth } = ctx2.options;
      if (!blockQuote || /\n[\t ]+$/.test(value)) {
        return quotedString(value, ctx2);
      }
      const indent = ctx2.indent || (ctx2.forceBlockIndent || containsDocumentMarker(value) ? "  " : "");
      const literal = blockQuote === "literal" ? true : blockQuote === "folded" || type === Scalar.Scalar.BLOCK_FOLDED ? false : type === Scalar.Scalar.BLOCK_LITERAL ? true : !lineLengthOverLimit(value, lineWidth, indent.length);
      if (!value)
        return literal ? "|\n" : ">\n";
      let chomp;
      let endStart;
      for (endStart = value.length; endStart > 0; --endStart) {
        const ch = value[endStart - 1];
        if (ch !== "\n" && ch !== "	" && ch !== " ")
          break;
      }
      let end = value.substring(endStart);
      const endNlPos = end.indexOf("\n");
      if (endNlPos === -1) {
        chomp = "-";
      } else if (value === end || endNlPos !== end.length - 1) {
        chomp = "+";
        if (onChompKeep)
          onChompKeep();
      } else {
        chomp = "";
      }
      if (end) {
        value = value.slice(0, -end.length);
        if (end[end.length - 1] === "\n")
          end = end.slice(0, -1);
        end = end.replace(blockEndNewlines, `$&${indent}`);
      }
      let startWithSpace = false;
      let startEnd;
      let startNlPos = -1;
      for (startEnd = 0; startEnd < value.length; ++startEnd) {
        const ch = value[startEnd];
        if (ch === " ")
          startWithSpace = true;
        else if (ch === "\n")
          startNlPos = startEnd;
        else
          break;
      }
      let start = value.substring(0, startNlPos < startEnd ? startNlPos + 1 : startEnd);
      if (start) {
        value = value.substring(start.length);
        start = start.replace(/\n+/g, `$&${indent}`);
      }
      const indentSize = indent ? "2" : "1";
      let header = (startWithSpace ? indentSize : "") + chomp;
      if (comment) {
        header += " " + commentString(comment.replace(/ ?[\r\n]+/g, " "));
        if (onComment)
          onComment();
      }
      if (!literal) {
        const foldedValue = value.replace(/\n+/g, "\n$&").replace(/(?:^|\n)([\t ].*)(?:([\n\t ]*)\n(?![\n\t ]))?/g, "$1$2").replace(/\n+/g, `$&${indent}`);
        let literalFallback = false;
        const foldOptions = getFoldOptions(ctx2, true);
        if (blockQuote !== "folded" && type !== Scalar.Scalar.BLOCK_FOLDED) {
          foldOptions.onOverflow = () => {
            literalFallback = true;
          };
        }
        const body = foldFlowLines.foldFlowLines(`${start}${foldedValue}${end}`, indent, foldFlowLines.FOLD_BLOCK, foldOptions);
        if (!literalFallback)
          return `>${header}
${indent}${body}`;
      }
      value = value.replace(/\n+/g, `$&${indent}`);
      return `|${header}
${indent}${start}${value}${end}`;
    }
    function plainString(item, ctx2, onComment, onChompKeep) {
      const { type, value } = item;
      const { actualString, implicitKey, indent, indentStep, inFlow } = ctx2;
      if (implicitKey && value.includes("\n") || inFlow && /[[\]{},]/.test(value)) {
        return quotedString(value, ctx2);
      }
      if (/^[\n\t ,[\]{}#&*!|>'"%@`]|^[?-]$|^[?-][ \t]|[\n:][ \t]|[ \t]\n|[\n\t ]#|[\n\t :]$/.test(value)) {
        return implicitKey || inFlow || !value.includes("\n") ? quotedString(value, ctx2) : blockString(item, ctx2, onComment, onChompKeep);
      }
      if (!implicitKey && !inFlow && type !== Scalar.Scalar.PLAIN && value.includes("\n")) {
        return blockString(item, ctx2, onComment, onChompKeep);
      }
      if (containsDocumentMarker(value)) {
        if (indent === "") {
          ctx2.forceBlockIndent = true;
          return blockString(item, ctx2, onComment, onChompKeep);
        } else if (implicitKey && indent === indentStep) {
          return quotedString(value, ctx2);
        }
      }
      const str = value.replace(/\n+/g, `$&
${indent}`);
      if (actualString) {
        const test = (tag) => tag.default && tag.tag !== "tag:yaml.org,2002:str" && tag.test?.test(str);
        const { compat, tags } = ctx2.doc.schema;
        if (tags.some(test) || compat?.some(test))
          return quotedString(value, ctx2);
      }
      return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx2, false));
    }
    function stringifyString(item, ctx2, onComment, onChompKeep) {
      const { implicitKey, inFlow } = ctx2;
      const ss = typeof item.value === "string" ? item : Object.assign({}, item, { value: String(item.value) });
      let { type } = item;
      if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
        if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u{D800}-\u{DFFF}]/u.test(ss.value))
          type = Scalar.Scalar.QUOTE_DOUBLE;
      }
      const _stringify = (_type) => {
        switch (_type) {
          case Scalar.Scalar.BLOCK_FOLDED:
          case Scalar.Scalar.BLOCK_LITERAL:
            return implicitKey || inFlow ? quotedString(ss.value, ctx2) : blockString(ss, ctx2, onComment, onChompKeep);
          case Scalar.Scalar.QUOTE_DOUBLE:
            return doubleQuotedString(ss.value, ctx2);
          case Scalar.Scalar.QUOTE_SINGLE:
            return singleQuotedString(ss.value, ctx2);
          case Scalar.Scalar.PLAIN:
            return plainString(ss, ctx2, onComment, onChompKeep);
          default:
            return null;
        }
      };
      let res = _stringify(type);
      if (res === null) {
        const { defaultKeyType, defaultStringType } = ctx2.options;
        const t = implicitKey && defaultKeyType || defaultStringType;
        res = _stringify(t);
        if (res === null)
          throw new Error(`Unsupported default string type ${t}`);
      }
      return res;
    }
    exports2.stringifyString = stringifyString;
  }
});

// node_modules/yaml/dist/stringify/stringify.js
var require_stringify = __commonJS({
  "node_modules/yaml/dist/stringify/stringify.js"(exports2) {
    "use strict";
    var anchors = require_anchors();
    var identity = require_identity();
    var stringifyComment = require_stringifyComment();
    var stringifyString = require_stringifyString();
    function createStringifyContext(doc, options) {
      const opt = Object.assign({
        blockQuote: true,
        commentString: stringifyComment.stringifyComment,
        defaultKeyType: null,
        defaultStringType: "PLAIN",
        directives: null,
        doubleQuotedAsJSON: false,
        doubleQuotedMinMultiLineLength: 40,
        falseStr: "false",
        flowCollectionPadding: true,
        indentSeq: true,
        lineWidth: 80,
        minContentWidth: 20,
        nullStr: "null",
        simpleKeys: false,
        singleQuote: null,
        trailingComma: false,
        trueStr: "true",
        verifyAliasOrder: true
      }, doc.schema.toStringOptions, options);
      let inFlow;
      switch (opt.collectionStyle) {
        case "block":
          inFlow = false;
          break;
        case "flow":
          inFlow = true;
          break;
        default:
          inFlow = null;
      }
      return {
        anchors: /* @__PURE__ */ new Set(),
        doc,
        flowCollectionPadding: opt.flowCollectionPadding ? " " : "",
        indent: "",
        indentStep: typeof opt.indent === "number" ? " ".repeat(opt.indent) : "  ",
        inFlow,
        options: opt
      };
    }
    function getTagObject(tags, item) {
      if (item.tag) {
        const match2 = tags.filter((t) => t.tag === item.tag);
        if (match2.length > 0)
          return match2.find((t) => t.format === item.format) ?? match2[0];
      }
      let tagObj = void 0;
      let obj;
      if (identity.isScalar(item)) {
        obj = item.value;
        let match2 = tags.filter((t) => t.identify?.(obj));
        if (match2.length > 1) {
          const testMatch = match2.filter((t) => t.test);
          if (testMatch.length > 0)
            match2 = testMatch;
        }
        tagObj = match2.find((t) => t.format === item.format) ?? match2.find((t) => !t.format);
      } else {
        obj = item;
        tagObj = tags.find((t) => t.nodeClass && obj instanceof t.nodeClass);
      }
      if (!tagObj) {
        const name = obj?.constructor?.name ?? (obj === null ? "null" : typeof obj);
        throw new Error(`Tag not resolved for ${name} value`);
      }
      return tagObj;
    }
    function stringifyProps(node, tagObj, { anchors: anchors$1, doc }) {
      if (!doc.directives)
        return "";
      const props = [];
      const anchor = (identity.isScalar(node) || identity.isCollection(node)) && node.anchor;
      if (anchor && anchors.anchorIsValid(anchor)) {
        anchors$1.add(anchor);
        props.push(`&${anchor}`);
      }
      const tag = node.tag ?? (tagObj.default ? null : tagObj.tag);
      if (tag)
        props.push(doc.directives.tagString(tag));
      return props.join(" ");
    }
    function stringify(item, ctx2, onComment, onChompKeep) {
      if (identity.isPair(item))
        return item.toString(ctx2, onComment, onChompKeep);
      if (identity.isAlias(item)) {
        if (ctx2.doc.directives)
          return item.toString(ctx2);
        if (ctx2.resolvedAliases?.has(item)) {
          throw new TypeError(`Cannot stringify circular structure without alias nodes`);
        } else {
          if (ctx2.resolvedAliases)
            ctx2.resolvedAliases.add(item);
          else
            ctx2.resolvedAliases = /* @__PURE__ */ new Set([item]);
          item = item.resolve(ctx2.doc);
        }
      }
      let tagObj = void 0;
      const node = identity.isNode(item) ? item : ctx2.doc.createNode(item, { onTagObj: (o) => tagObj = o });
      tagObj ?? (tagObj = getTagObject(ctx2.doc.schema.tags, node));
      const props = stringifyProps(node, tagObj, ctx2);
      if (props.length > 0)
        ctx2.indentAtStart = (ctx2.indentAtStart ?? 0) + props.length + 1;
      const str = typeof tagObj.stringify === "function" ? tagObj.stringify(node, ctx2, onComment, onChompKeep) : identity.isScalar(node) ? stringifyString.stringifyString(node, ctx2, onComment, onChompKeep) : node.toString(ctx2, onComment, onChompKeep);
      if (!props)
        return str;
      return identity.isScalar(node) || str[0] === "{" || str[0] === "[" ? `${props} ${str}` : `${props}
${ctx2.indent}${str}`;
    }
    exports2.createStringifyContext = createStringifyContext;
    exports2.stringify = stringify;
  }
});

// node_modules/yaml/dist/stringify/stringifyPair.js
var require_stringifyPair = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyPair.js"(exports2) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyPair({ key, value }, ctx2, onComment, onChompKeep) {
      const { allNullValues, doc, indent, indentStep, options: { commentString, indentSeq, simpleKeys } } = ctx2;
      let keyComment = identity.isNode(key) && key.comment || null;
      if (simpleKeys) {
        if (keyComment) {
          throw new Error("With simple keys, key nodes cannot have comments");
        }
        if (identity.isCollection(key) || !identity.isNode(key) && typeof key === "object") {
          const msg = "With simple keys, collection cannot be used as a key value";
          throw new Error(msg);
        }
      }
      let explicitKey = !simpleKeys && (!key || keyComment && value == null && !ctx2.inFlow || identity.isCollection(key) || (identity.isScalar(key) ? key.type === Scalar.Scalar.BLOCK_FOLDED || key.type === Scalar.Scalar.BLOCK_LITERAL : typeof key === "object"));
      ctx2 = Object.assign({}, ctx2, {
        allNullValues: false,
        implicitKey: !explicitKey && (simpleKeys || !allNullValues),
        indent: indent + indentStep
      });
      let keyCommentDone = false;
      let chompKeep = false;
      let str = stringify.stringify(key, ctx2, () => keyCommentDone = true, () => chompKeep = true);
      if (!explicitKey && !ctx2.inFlow && str.length > 1024) {
        if (simpleKeys)
          throw new Error("With simple keys, single line scalar must not span more than 1024 characters");
        explicitKey = true;
      }
      if (ctx2.inFlow) {
        if (allNullValues || value == null) {
          if (keyCommentDone && onComment)
            onComment();
          return str === "" ? "?" : explicitKey ? `? ${str}` : str;
        }
      } else if (allNullValues && !simpleKeys || value == null && explicitKey) {
        str = `? ${str}`;
        if (keyComment && !keyCommentDone) {
          str += stringifyComment.lineComment(str, ctx2.indent, commentString(keyComment));
        } else if (chompKeep && onChompKeep)
          onChompKeep();
        return str;
      }
      if (keyCommentDone)
        keyComment = null;
      if (explicitKey) {
        if (keyComment)
          str += stringifyComment.lineComment(str, ctx2.indent, commentString(keyComment));
        str = `? ${str}
${indent}:`;
      } else {
        str = `${str}:`;
        if (keyComment)
          str += stringifyComment.lineComment(str, ctx2.indent, commentString(keyComment));
      }
      let vsb, vcb, valueComment;
      if (identity.isNode(value)) {
        vsb = !!value.spaceBefore;
        vcb = value.commentBefore;
        valueComment = value.comment;
      } else {
        vsb = false;
        vcb = null;
        valueComment = null;
        if (value && typeof value === "object")
          value = doc.createNode(value);
      }
      ctx2.implicitKey = false;
      if (!explicitKey && !keyComment && identity.isScalar(value))
        ctx2.indentAtStart = str.length + 1;
      chompKeep = false;
      if (!indentSeq && indentStep.length >= 2 && !ctx2.inFlow && !explicitKey && identity.isSeq(value) && !value.flow && !value.tag && !value.anchor) {
        ctx2.indent = ctx2.indent.substring(2);
      }
      let valueCommentDone = false;
      const valueStr = stringify.stringify(value, ctx2, () => valueCommentDone = true, () => chompKeep = true);
      let ws = " ";
      if (keyComment || vsb || vcb) {
        ws = vsb ? "\n" : "";
        if (vcb) {
          const cs = commentString(vcb);
          ws += `
${stringifyComment.indentComment(cs, ctx2.indent)}`;
        }
        if (valueStr === "" && !ctx2.inFlow) {
          if (ws === "\n" && valueComment)
            ws = "\n\n";
        } else {
          ws += `
${ctx2.indent}`;
        }
      } else if (!explicitKey && identity.isCollection(value)) {
        const vs0 = valueStr[0];
        const nl0 = valueStr.indexOf("\n");
        const hasNewline = nl0 !== -1;
        const flow = ctx2.inFlow ?? value.flow ?? value.items.length === 0;
        if (hasNewline || !flow) {
          let hasPropsLine = false;
          if (hasNewline && (vs0 === "&" || vs0 === "!")) {
            let sp0 = valueStr.indexOf(" ");
            if (vs0 === "&" && sp0 !== -1 && sp0 < nl0 && valueStr[sp0 + 1] === "!") {
              sp0 = valueStr.indexOf(" ", sp0 + 1);
            }
            if (sp0 === -1 || nl0 < sp0)
              hasPropsLine = true;
          }
          if (!hasPropsLine)
            ws = `
${ctx2.indent}`;
        }
      } else if (valueStr === "" || valueStr[0] === "\n") {
        ws = "";
      }
      str += ws + valueStr;
      if (ctx2.inFlow) {
        if (valueCommentDone && onComment)
          onComment();
      } else if (valueComment && !valueCommentDone) {
        str += stringifyComment.lineComment(str, ctx2.indent, commentString(valueComment));
      } else if (chompKeep && onChompKeep) {
        onChompKeep();
      }
      return str;
    }
    exports2.stringifyPair = stringifyPair;
  }
});

// node_modules/yaml/dist/log.js
var require_log = __commonJS({
  "node_modules/yaml/dist/log.js"(exports2) {
    "use strict";
    var node_process = require("process");
    function debug(logLevel, ...messages) {
      if (logLevel === "debug")
        console.log(...messages);
    }
    function warn(logLevel, warning) {
      if (logLevel === "debug" || logLevel === "warn") {
        if (typeof node_process.emitWarning === "function")
          node_process.emitWarning(warning);
        else
          console.warn(warning);
      }
    }
    exports2.debug = debug;
    exports2.warn = warn;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/merge.js
var require_merge = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/merge.js"(exports2) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var MERGE_KEY = "<<";
    var merge = {
      identify: (value) => value === MERGE_KEY || typeof value === "symbol" && value.description === MERGE_KEY,
      default: "key",
      tag: "tag:yaml.org,2002:merge",
      test: /^<<$/,
      resolve: () => Object.assign(new Scalar.Scalar(Symbol(MERGE_KEY)), {
        addToJSMap: addMergeToJSMap
      }),
      stringify: () => MERGE_KEY
    };
    var isMergeKey = (ctx2, key) => (merge.identify(key) || identity.isScalar(key) && (!key.type || key.type === Scalar.Scalar.PLAIN) && merge.identify(key.value)) && ctx2?.doc.schema.tags.some((tag) => tag.tag === merge.tag && tag.default);
    function addMergeToJSMap(ctx2, map, value) {
      const source = resolveAliasValue(ctx2, value);
      if (identity.isSeq(source))
        for (const it of source.items)
          mergeValue(ctx2, map, it);
      else if (Array.isArray(source))
        for (const it of source)
          mergeValue(ctx2, map, it);
      else
        mergeValue(ctx2, map, source);
    }
    function mergeValue(ctx2, map, value) {
      const source = resolveAliasValue(ctx2, value);
      if (!identity.isMap(source))
        throw new Error("Merge sources must be maps or map aliases");
      const srcMap = source.toJSON(null, ctx2, Map);
      for (const [key, value2] of srcMap) {
        if (map instanceof Map) {
          if (!map.has(key))
            map.set(key, value2);
        } else if (map instanceof Set) {
          map.add(key);
        } else if (!Object.prototype.hasOwnProperty.call(map, key)) {
          Object.defineProperty(map, key, {
            value: value2,
            writable: true,
            enumerable: true,
            configurable: true
          });
        }
      }
      return map;
    }
    function resolveAliasValue(ctx2, value) {
      return ctx2 && identity.isAlias(value) ? value.resolve(ctx2.doc, ctx2) : value;
    }
    exports2.addMergeToJSMap = addMergeToJSMap;
    exports2.isMergeKey = isMergeKey;
    exports2.merge = merge;
  }
});

// node_modules/yaml/dist/nodes/addPairToJSMap.js
var require_addPairToJSMap = __commonJS({
  "node_modules/yaml/dist/nodes/addPairToJSMap.js"(exports2) {
    "use strict";
    var log = require_log();
    var merge = require_merge();
    var stringify = require_stringify();
    var identity = require_identity();
    var toJS = require_toJS();
    function addPairToJSMap(ctx2, map, { key, value }) {
      if (identity.isNode(key) && key.addToJSMap)
        key.addToJSMap(ctx2, map, value);
      else if (merge.isMergeKey(ctx2, key))
        merge.addMergeToJSMap(ctx2, map, value);
      else {
        const jsKey = toJS.toJS(key, "", ctx2);
        if (map instanceof Map) {
          map.set(jsKey, toJS.toJS(value, jsKey, ctx2));
        } else if (map instanceof Set) {
          map.add(jsKey);
        } else {
          const stringKey = stringifyKey(key, jsKey, ctx2);
          const jsValue = toJS.toJS(value, stringKey, ctx2);
          if (stringKey in map)
            Object.defineProperty(map, stringKey, {
              value: jsValue,
              writable: true,
              enumerable: true,
              configurable: true
            });
          else
            map[stringKey] = jsValue;
        }
      }
      return map;
    }
    function stringifyKey(key, jsKey, ctx2) {
      if (jsKey === null)
        return "";
      if (typeof jsKey !== "object")
        return String(jsKey);
      if (identity.isNode(key) && ctx2?.doc) {
        const strCtx = stringify.createStringifyContext(ctx2.doc, {});
        strCtx.anchors = /* @__PURE__ */ new Set();
        for (const node of ctx2.anchors.keys())
          strCtx.anchors.add(node.anchor);
        strCtx.inFlow = true;
        strCtx.inStringifyKey = true;
        const strKey = key.toString(strCtx);
        if (!ctx2.mapKeyWarned) {
          let jsonStr = JSON.stringify(strKey);
          if (jsonStr.length > 40)
            jsonStr = jsonStr.substring(0, 36) + '..."';
          log.warn(ctx2.doc.options.logLevel, `Keys with collection values will be stringified due to JS Object restrictions: ${jsonStr}. Set mapAsMap: true to use object keys.`);
          ctx2.mapKeyWarned = true;
        }
        return strKey;
      }
      return JSON.stringify(jsKey);
    }
    exports2.addPairToJSMap = addPairToJSMap;
  }
});

// node_modules/yaml/dist/nodes/Pair.js
var require_Pair = __commonJS({
  "node_modules/yaml/dist/nodes/Pair.js"(exports2) {
    "use strict";
    var createNode = require_createNode();
    var stringifyPair = require_stringifyPair();
    var addPairToJSMap = require_addPairToJSMap();
    var identity = require_identity();
    function createPair(key, value, ctx2) {
      const k = createNode.createNode(key, void 0, ctx2);
      const v = createNode.createNode(value, void 0, ctx2);
      return new Pair(k, v);
    }
    var Pair = class _Pair {
      constructor(key, value = null) {
        Object.defineProperty(this, identity.NODE_TYPE, { value: identity.PAIR });
        this.key = key;
        this.value = value;
      }
      clone(schema) {
        let { key, value } = this;
        if (identity.isNode(key))
          key = key.clone(schema);
        if (identity.isNode(value))
          value = value.clone(schema);
        return new _Pair(key, value);
      }
      toJSON(_, ctx2) {
        const pair = ctx2?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        return addPairToJSMap.addPairToJSMap(ctx2, pair, this);
      }
      toString(ctx2, onComment, onChompKeep) {
        return ctx2?.doc ? stringifyPair.stringifyPair(this, ctx2, onComment, onChompKeep) : JSON.stringify(this);
      }
    };
    exports2.Pair = Pair;
    exports2.createPair = createPair;
  }
});

// node_modules/yaml/dist/stringify/stringifyCollection.js
var require_stringifyCollection = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyCollection.js"(exports2) {
    "use strict";
    var identity = require_identity();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyCollection(collection, ctx2, options) {
      const flow = ctx2.inFlow ?? collection.flow;
      const stringify2 = flow ? stringifyFlowCollection : stringifyBlockCollection;
      return stringify2(collection, ctx2, options);
    }
    function stringifyBlockCollection({ comment, items }, ctx2, { blockItemPrefix, flowChars, itemIndent, onChompKeep, onComment }) {
      const { indent, options: { commentString } } = ctx2;
      const itemCtx = Object.assign({}, ctx2, { indent: itemIndent, type: null });
      let chompKeep = false;
      const lines = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment2 = null;
        if (identity.isNode(item)) {
          if (!chompKeep && item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx2, lines, item.commentBefore, chompKeep);
          if (item.comment)
            comment2 = item.comment;
        } else if (identity.isPair(item)) {
          const ik = identity.isNode(item.key) ? item.key : null;
          if (ik) {
            if (!chompKeep && ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx2, lines, ik.commentBefore, chompKeep);
          }
        }
        chompKeep = false;
        let str2 = stringify.stringify(item, itemCtx, () => comment2 = null, () => chompKeep = true);
        if (comment2)
          str2 += stringifyComment.lineComment(str2, itemIndent, commentString(comment2));
        if (chompKeep && comment2)
          chompKeep = false;
        lines.push(blockItemPrefix + str2);
      }
      let str;
      if (lines.length === 0) {
        str = flowChars.start + flowChars.end;
      } else {
        str = lines[0];
        for (let i = 1; i < lines.length; ++i) {
          const line = lines[i];
          str += line ? `
${indent}${line}` : "\n";
        }
      }
      if (comment) {
        str += "\n" + stringifyComment.indentComment(commentString(comment), indent);
        if (onComment)
          onComment();
      } else if (chompKeep && onChompKeep)
        onChompKeep();
      return str;
    }
    function stringifyFlowCollection({ items }, ctx2, { flowChars, itemIndent }) {
      const { indent, indentStep, flowCollectionPadding: fcPadding, options: { commentString } } = ctx2;
      itemIndent += indentStep;
      const itemCtx = Object.assign({}, ctx2, {
        indent: itemIndent,
        inFlow: true,
        type: null
      });
      let reqNewline = false;
      let linesAtValue = 0;
      const lines = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment = null;
        if (identity.isNode(item)) {
          if (item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx2, lines, item.commentBefore, false);
          if (item.comment)
            comment = item.comment;
        } else if (identity.isPair(item)) {
          const ik = identity.isNode(item.key) ? item.key : null;
          if (ik) {
            if (ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx2, lines, ik.commentBefore, false);
            if (ik.comment)
              reqNewline = true;
          }
          const iv = identity.isNode(item.value) ? item.value : null;
          if (iv) {
            if (iv.comment)
              comment = iv.comment;
            if (iv.commentBefore)
              reqNewline = true;
          } else if (item.value == null && ik?.comment) {
            comment = ik.comment;
          }
        }
        if (comment)
          reqNewline = true;
        let str = stringify.stringify(item, itemCtx, () => comment = null);
        reqNewline || (reqNewline = lines.length > linesAtValue || str.includes("\n"));
        if (i < items.length - 1) {
          str += ",";
        } else if (ctx2.options.trailingComma) {
          if (ctx2.options.lineWidth > 0) {
            reqNewline || (reqNewline = lines.reduce((sum, line) => sum + line.length + 2, 2) + (str.length + 2) > ctx2.options.lineWidth);
          }
          if (reqNewline) {
            str += ",";
          }
        }
        if (comment)
          str += stringifyComment.lineComment(str, itemIndent, commentString(comment));
        lines.push(str);
        linesAtValue = lines.length;
      }
      const { start, end } = flowChars;
      if (lines.length === 0) {
        return start + end;
      } else {
        if (!reqNewline) {
          const len = lines.reduce((sum, line) => sum + line.length + 2, 2);
          reqNewline = ctx2.options.lineWidth > 0 && len > ctx2.options.lineWidth;
        }
        if (reqNewline) {
          let str = start;
          for (const line of lines)
            str += line ? `
${indentStep}${indent}${line}` : "\n";
          return `${str}
${indent}${end}`;
        } else {
          return `${start}${fcPadding}${lines.join(" ")}${fcPadding}${end}`;
        }
      }
    }
    function addCommentBefore({ indent, options: { commentString } }, lines, comment, chompKeep) {
      if (comment && chompKeep)
        comment = comment.replace(/^\n+/, "");
      if (comment) {
        const ic = stringifyComment.indentComment(commentString(comment), indent);
        lines.push(ic.trimStart());
      }
    }
    exports2.stringifyCollection = stringifyCollection;
  }
});

// node_modules/yaml/dist/nodes/YAMLMap.js
var require_YAMLMap = __commonJS({
  "node_modules/yaml/dist/nodes/YAMLMap.js"(exports2) {
    "use strict";
    var stringifyCollection = require_stringifyCollection();
    var addPairToJSMap = require_addPairToJSMap();
    var Collection = require_Collection();
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    function findPair(items, key) {
      const k = identity.isScalar(key) ? key.value : key;
      for (const it of items) {
        if (identity.isPair(it)) {
          if (it.key === key || it.key === k)
            return it;
          if (identity.isScalar(it.key) && it.key.value === k)
            return it;
        }
      }
      return void 0;
    }
    var YAMLMap = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:map";
      }
      constructor(schema) {
        super(identity.MAP, schema);
        this.items = [];
      }
      /**
       * A generic collection parsing method that can be extended
       * to other node classes that inherit from YAMLMap
       */
      static from(schema, obj, ctx2) {
        const { keepUndefined, replacer } = ctx2;
        const map = new this(schema);
        const add = (key, value) => {
          if (typeof replacer === "function")
            value = replacer.call(obj, key, value);
          else if (Array.isArray(replacer) && !replacer.includes(key))
            return;
          if (value !== void 0 || keepUndefined)
            map.items.push(Pair.createPair(key, value, ctx2));
        };
        if (obj instanceof Map) {
          for (const [key, value] of obj)
            add(key, value);
        } else if (obj && typeof obj === "object") {
          for (const key of Object.keys(obj))
            add(key, obj[key]);
        }
        if (typeof schema.sortMapEntries === "function") {
          map.items.sort(schema.sortMapEntries);
        }
        return map;
      }
      /**
       * Adds a value to the collection.
       *
       * @param overwrite - If not set `true`, using a key that is already in the
       *   collection will throw. Otherwise, overwrites the previous value.
       */
      add(pair, overwrite) {
        let _pair;
        if (identity.isPair(pair))
          _pair = pair;
        else if (!pair || typeof pair !== "object" || !("key" in pair)) {
          _pair = new Pair.Pair(pair, pair?.value);
        } else
          _pair = new Pair.Pair(pair.key, pair.value);
        const prev = findPair(this.items, _pair.key);
        const sortEntries = this.schema?.sortMapEntries;
        if (prev) {
          if (!overwrite)
            throw new Error(`Key ${_pair.key} already set`);
          if (identity.isScalar(prev.value) && Scalar.isScalarValue(_pair.value))
            prev.value.value = _pair.value;
          else
            prev.value = _pair.value;
        } else if (sortEntries) {
          const i = this.items.findIndex((item) => sortEntries(_pair, item) < 0);
          if (i === -1)
            this.items.push(_pair);
          else
            this.items.splice(i, 0, _pair);
        } else {
          this.items.push(_pair);
        }
      }
      delete(key) {
        const it = findPair(this.items, key);
        if (!it)
          return false;
        const del = this.items.splice(this.items.indexOf(it), 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const it = findPair(this.items, key);
        const node = it?.value;
        return (!keepScalar && identity.isScalar(node) ? node.value : node) ?? void 0;
      }
      has(key) {
        return !!findPair(this.items, key);
      }
      set(key, value) {
        this.add(new Pair.Pair(key, value), true);
      }
      /**
       * @param ctx - Conversion context, originally set in Document#toJS()
       * @param {Class} Type - If set, forces the returned collection type
       * @returns Instance of Type, Map, or Object
       */
      toJSON(_, ctx2, Type) {
        const map = Type ? new Type() : ctx2?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        if (ctx2?.onCreate)
          ctx2.onCreate(map);
        for (const item of this.items)
          addPairToJSMap.addPairToJSMap(ctx2, map, item);
        return map;
      }
      toString(ctx2, onComment, onChompKeep) {
        if (!ctx2)
          return JSON.stringify(this);
        for (const item of this.items) {
          if (!identity.isPair(item))
            throw new Error(`Map items must all be pairs; found ${JSON.stringify(item)} instead`);
        }
        if (!ctx2.allNullValues && this.hasAllNullValues(false))
          ctx2 = Object.assign({}, ctx2, { allNullValues: true });
        return stringifyCollection.stringifyCollection(this, ctx2, {
          blockItemPrefix: "",
          flowChars: { start: "{", end: "}" },
          itemIndent: ctx2.indent || "",
          onChompKeep,
          onComment
        });
      }
    };
    exports2.YAMLMap = YAMLMap;
    exports2.findPair = findPair;
  }
});

// node_modules/yaml/dist/schema/common/map.js
var require_map = __commonJS({
  "node_modules/yaml/dist/schema/common/map.js"(exports2) {
    "use strict";
    var identity = require_identity();
    var YAMLMap = require_YAMLMap();
    var map = {
      collection: "map",
      default: true,
      nodeClass: YAMLMap.YAMLMap,
      tag: "tag:yaml.org,2002:map",
      resolve(map2, onError) {
        if (!identity.isMap(map2))
          onError("Expected a mapping for this tag");
        return map2;
      },
      createNode: (schema, obj, ctx2) => YAMLMap.YAMLMap.from(schema, obj, ctx2)
    };
    exports2.map = map;
  }
});

// node_modules/yaml/dist/nodes/YAMLSeq.js
var require_YAMLSeq = __commonJS({
  "node_modules/yaml/dist/nodes/YAMLSeq.js"(exports2) {
    "use strict";
    var createNode = require_createNode();
    var stringifyCollection = require_stringifyCollection();
    var Collection = require_Collection();
    var identity = require_identity();
    var Scalar = require_Scalar();
    var toJS = require_toJS();
    var YAMLSeq = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:seq";
      }
      constructor(schema) {
        super(identity.SEQ, schema);
        this.items = [];
      }
      add(value) {
        this.items.push(value);
      }
      /**
       * Removes a value from the collection.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       *
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return false;
        const del = this.items.splice(idx, 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return void 0;
        const it = this.items[idx];
        return !keepScalar && identity.isScalar(it) ? it.value : it;
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       */
      has(key) {
        const idx = asItemIndex(key);
        return typeof idx === "number" && idx < this.items.length;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       *
       * If `key` does not contain a representation of an integer, this will throw.
       * It may be wrapped in a `Scalar`.
       */
      set(key, value) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          throw new Error(`Expected a valid index, not ${key}.`);
        const prev = this.items[idx];
        if (identity.isScalar(prev) && Scalar.isScalarValue(value))
          prev.value = value;
        else
          this.items[idx] = value;
      }
      toJSON(_, ctx2) {
        const seq = [];
        if (ctx2?.onCreate)
          ctx2.onCreate(seq);
        let i = 0;
        for (const item of this.items)
          seq.push(toJS.toJS(item, String(i++), ctx2));
        return seq;
      }
      toString(ctx2, onComment, onChompKeep) {
        if (!ctx2)
          return JSON.stringify(this);
        return stringifyCollection.stringifyCollection(this, ctx2, {
          blockItemPrefix: "- ",
          flowChars: { start: "[", end: "]" },
          itemIndent: (ctx2.indent || "") + "  ",
          onChompKeep,
          onComment
        });
      }
      static from(schema, obj, ctx2) {
        const { replacer } = ctx2;
        const seq = new this(schema);
        if (obj && Symbol.iterator in Object(obj)) {
          let i = 0;
          for (let it of obj) {
            if (typeof replacer === "function") {
              const key = obj instanceof Set ? it : String(i++);
              it = replacer.call(obj, key, it);
            }
            seq.items.push(createNode.createNode(it, void 0, ctx2));
          }
        }
        return seq;
      }
    };
    function asItemIndex(key) {
      let idx = identity.isScalar(key) ? key.value : key;
      if (idx && typeof idx === "string")
        idx = Number(idx);
      return typeof idx === "number" && Number.isInteger(idx) && idx >= 0 ? idx : null;
    }
    exports2.YAMLSeq = YAMLSeq;
  }
});

// node_modules/yaml/dist/schema/common/seq.js
var require_seq = __commonJS({
  "node_modules/yaml/dist/schema/common/seq.js"(exports2) {
    "use strict";
    var identity = require_identity();
    var YAMLSeq = require_YAMLSeq();
    var seq = {
      collection: "seq",
      default: true,
      nodeClass: YAMLSeq.YAMLSeq,
      tag: "tag:yaml.org,2002:seq",
      resolve(seq2, onError) {
        if (!identity.isSeq(seq2))
          onError("Expected a sequence for this tag");
        return seq2;
      },
      createNode: (schema, obj, ctx2) => YAMLSeq.YAMLSeq.from(schema, obj, ctx2)
    };
    exports2.seq = seq;
  }
});

// node_modules/yaml/dist/schema/common/string.js
var require_string = __commonJS({
  "node_modules/yaml/dist/schema/common/string.js"(exports2) {
    "use strict";
    var stringifyString = require_stringifyString();
    var string = {
      identify: (value) => typeof value === "string",
      default: true,
      tag: "tag:yaml.org,2002:str",
      resolve: (str) => str,
      stringify(item, ctx2, onComment, onChompKeep) {
        ctx2 = Object.assign({ actualString: true }, ctx2);
        return stringifyString.stringifyString(item, ctx2, onComment, onChompKeep);
      }
    };
    exports2.string = string;
  }
});

// node_modules/yaml/dist/schema/common/null.js
var require_null = __commonJS({
  "node_modules/yaml/dist/schema/common/null.js"(exports2) {
    "use strict";
    var Scalar = require_Scalar();
    var nullTag = {
      identify: (value) => value == null,
      createNode: () => new Scalar.Scalar(null),
      default: true,
      tag: "tag:yaml.org,2002:null",
      test: /^(?:~|[Nn]ull|NULL)?$/,
      resolve: () => new Scalar.Scalar(null),
      stringify: ({ source }, ctx2) => typeof source === "string" && nullTag.test.test(source) ? source : ctx2.options.nullStr
    };
    exports2.nullTag = nullTag;
  }
});

// node_modules/yaml/dist/schema/core/bool.js
var require_bool = __commonJS({
  "node_modules/yaml/dist/schema/core/bool.js"(exports2) {
    "use strict";
    var Scalar = require_Scalar();
    var boolTag = {
      identify: (value) => typeof value === "boolean",
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:[Tt]rue|TRUE|[Ff]alse|FALSE)$/,
      resolve: (str) => new Scalar.Scalar(str[0] === "t" || str[0] === "T"),
      stringify({ source, value }, ctx2) {
        if (source && boolTag.test.test(source)) {
          const sv = source[0] === "t" || source[0] === "T";
          if (value === sv)
            return source;
        }
        return value ? ctx2.options.trueStr : ctx2.options.falseStr;
      }
    };
    exports2.boolTag = boolTag;
  }
});

// node_modules/yaml/dist/stringify/stringifyNumber.js
var require_stringifyNumber = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyNumber.js"(exports2) {
    "use strict";
    function stringifyNumber({ format, minFractionDigits, tag, value }) {
      if (typeof value === "bigint")
        return String(value);
      const num = typeof value === "number" ? value : Number(value);
      if (!isFinite(num))
        return isNaN(num) ? ".nan" : num < 0 ? "-.inf" : ".inf";
      let n = Object.is(value, -0) ? "-0" : JSON.stringify(value);
      if (!format && minFractionDigits && (!tag || tag === "tag:yaml.org,2002:float") && /^-?\d/.test(n) && !n.includes("e")) {
        let i = n.indexOf(".");
        if (i < 0) {
          i = n.length;
          n += ".";
        }
        let d = minFractionDigits - (n.length - i - 1);
        while (d-- > 0)
          n += "0";
      }
      return n;
    }
    exports2.stringifyNumber = stringifyNumber;
  }
});

// node_modules/yaml/dist/schema/core/float.js
var require_float = __commonJS({
  "node_modules/yaml/dist/schema/core/float.js"(exports2) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str),
      stringify(node) {
        const num = Number(node.value);
        return isFinite(num) ? num.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+\.[0-9]*)$/,
      resolve(str) {
        const node = new Scalar.Scalar(parseFloat(str));
        const dot = str.indexOf(".");
        if (dot !== -1 && str[str.length - 1] === "0")
          node.minFractionDigits = str.length - dot - 1;
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports2.float = float;
    exports2.floatExp = floatExp;
    exports2.floatNaN = floatNaN;
  }
});

// node_modules/yaml/dist/schema/core/int.js
var require_int = __commonJS({
  "node_modules/yaml/dist/schema/core/int.js"(exports2) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    var intResolve = (str, offset, radix, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str.substring(offset), radix);
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value) && value >= 0)
        return prefix + value.toString(radix);
      return stringifyNumber.stringifyNumber(node);
    }
    var intOct = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^0o[0-7]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 8, opt),
      stringify: (node) => intStringify(node, 8, "0o")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^0x[0-9a-fA-F]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports2.int = int;
    exports2.intHex = intHex;
    exports2.intOct = intOct;
  }
});

// node_modules/yaml/dist/schema/core/schema.js
var require_schema = __commonJS({
  "node_modules/yaml/dist/schema/core/schema.js"(exports2) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema = [
      map.map,
      seq.seq,
      string.string,
      _null.nullTag,
      bool.boolTag,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float
    ];
    exports2.schema = schema;
  }
});

// node_modules/yaml/dist/schema/json/schema.js
var require_schema2 = __commonJS({
  "node_modules/yaml/dist/schema/json/schema.js"(exports2) {
    "use strict";
    var Scalar = require_Scalar();
    var map = require_map();
    var seq = require_seq();
    function intIdentify(value) {
      return typeof value === "bigint" || Number.isInteger(value);
    }
    var stringifyJSON = ({ value }) => JSON.stringify(value);
    var jsonScalars = [
      {
        identify: (value) => typeof value === "string",
        default: true,
        tag: "tag:yaml.org,2002:str",
        resolve: (str) => str,
        stringify: stringifyJSON
      },
      {
        identify: (value) => value == null,
        createNode: () => new Scalar.Scalar(null),
        default: true,
        tag: "tag:yaml.org,2002:null",
        test: /^null$/,
        resolve: () => null,
        stringify: stringifyJSON
      },
      {
        identify: (value) => typeof value === "boolean",
        default: true,
        tag: "tag:yaml.org,2002:bool",
        test: /^true$|^false$/,
        resolve: (str) => str === "true",
        stringify: stringifyJSON
      },
      {
        identify: intIdentify,
        default: true,
        tag: "tag:yaml.org,2002:int",
        test: /^-?(?:0|[1-9][0-9]*)$/,
        resolve: (str, _onError, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str, 10),
        stringify: ({ value }) => intIdentify(value) ? value.toString() : JSON.stringify(value)
      },
      {
        identify: (value) => typeof value === "number",
        default: true,
        tag: "tag:yaml.org,2002:float",
        test: /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*)?(?:[eE][-+]?[0-9]+)?$/,
        resolve: (str) => parseFloat(str),
        stringify: stringifyJSON
      }
    ];
    var jsonError = {
      default: true,
      tag: "",
      test: /^/,
      resolve(str, onError) {
        onError(`Unresolved plain scalar ${JSON.stringify(str)}`);
        return str;
      }
    };
    var schema = [map.map, seq.seq].concat(jsonScalars, jsonError);
    exports2.schema = schema;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/binary.js
var require_binary = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/binary.js"(exports2) {
    "use strict";
    var node_buffer = require("buffer");
    var Scalar = require_Scalar();
    var stringifyString = require_stringifyString();
    var binary = {
      identify: (value) => value instanceof Uint8Array,
      // Buffer inherits from Uint8Array
      default: false,
      tag: "tag:yaml.org,2002:binary",
      /**
       * Returns a Buffer in node and an Uint8Array in browsers
       *
       * To use the resulting buffer as an image, you'll want to do something like:
       *
       *   const blob = new Blob([buffer], { type: 'image/jpeg' })
       *   document.querySelector('#photo').src = URL.createObjectURL(blob)
       */
      resolve(src, onError) {
        if (typeof node_buffer.Buffer === "function") {
          return node_buffer.Buffer.from(src, "base64");
        } else if (typeof atob === "function") {
          const str = atob(src.replace(/[\n\r]/g, ""));
          const buffer = new Uint8Array(str.length);
          for (let i = 0; i < str.length; ++i)
            buffer[i] = str.charCodeAt(i);
          return buffer;
        } else {
          onError("This environment does not support reading binary tags; either Buffer or atob is required");
          return src;
        }
      },
      stringify({ comment, type, value }, ctx2, onComment, onChompKeep) {
        if (!value)
          return "";
        const buf = value;
        let str;
        if (typeof node_buffer.Buffer === "function") {
          str = buf instanceof node_buffer.Buffer ? buf.toString("base64") : node_buffer.Buffer.from(buf.buffer).toString("base64");
        } else if (typeof btoa === "function") {
          let s = "";
          for (let i = 0; i < buf.length; ++i)
            s += String.fromCharCode(buf[i]);
          str = btoa(s);
        } else {
          throw new Error("This environment does not support writing binary tags; either Buffer or btoa is required");
        }
        type ?? (type = Scalar.Scalar.BLOCK_LITERAL);
        if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
          const lineWidth = Math.max(ctx2.options.lineWidth - ctx2.indent.length, ctx2.options.minContentWidth);
          const n = Math.ceil(str.length / lineWidth);
          const lines = new Array(n);
          for (let i = 0, o = 0; i < n; ++i, o += lineWidth) {
            lines[i] = str.substr(o, lineWidth);
          }
          str = lines.join(type === Scalar.Scalar.BLOCK_LITERAL ? "\n" : " ");
        }
        return stringifyString.stringifyString({ comment, type, value: str }, ctx2, onComment, onChompKeep);
      }
    };
    exports2.binary = binary;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/pairs.js
var require_pairs = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/pairs.js"(exports2) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLSeq = require_YAMLSeq();
    function resolvePairs(seq, onError) {
      if (identity.isSeq(seq)) {
        for (let i = 0; i < seq.items.length; ++i) {
          let item = seq.items[i];
          if (identity.isPair(item))
            continue;
          else if (identity.isMap(item)) {
            if (item.items.length > 1)
              onError("Each pair must have its own sequence indicator");
            const pair = item.items[0] || new Pair.Pair(new Scalar.Scalar(null));
            if (item.commentBefore)
              pair.key.commentBefore = pair.key.commentBefore ? `${item.commentBefore}
${pair.key.commentBefore}` : item.commentBefore;
            if (item.comment) {
              const cn = pair.value ?? pair.key;
              cn.comment = cn.comment ? `${item.comment}
${cn.comment}` : item.comment;
            }
            item = pair;
          }
          seq.items[i] = identity.isPair(item) ? item : new Pair.Pair(item);
        }
      } else
        onError("Expected a sequence for this tag");
      return seq;
    }
    function createPairs(schema, iterable, ctx2) {
      const { replacer } = ctx2;
      const pairs2 = new YAMLSeq.YAMLSeq(schema);
      pairs2.tag = "tag:yaml.org,2002:pairs";
      let i = 0;
      if (iterable && Symbol.iterator in Object(iterable))
        for (let it of iterable) {
          if (typeof replacer === "function")
            it = replacer.call(iterable, String(i++), it);
          let key, value;
          if (Array.isArray(it)) {
            if (it.length === 2) {
              key = it[0];
              value = it[1];
            } else
              throw new TypeError(`Expected [key, value] tuple: ${it}`);
          } else if (it && it instanceof Object) {
            const keys = Object.keys(it);
            if (keys.length === 1) {
              key = keys[0];
              value = it[key];
            } else {
              throw new TypeError(`Expected tuple with one key, not ${keys.length} keys`);
            }
          } else {
            key = it;
          }
          pairs2.items.push(Pair.createPair(key, value, ctx2));
        }
      return pairs2;
    }
    var pairs = {
      collection: "seq",
      default: false,
      tag: "tag:yaml.org,2002:pairs",
      resolve: resolvePairs,
      createNode: createPairs
    };
    exports2.createPairs = createPairs;
    exports2.pairs = pairs;
    exports2.resolvePairs = resolvePairs;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/omap.js
var require_omap = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/omap.js"(exports2) {
    "use strict";
    var identity = require_identity();
    var toJS = require_toJS();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var pairs = require_pairs();
    var YAMLOMap = class _YAMLOMap extends YAMLSeq.YAMLSeq {
      constructor() {
        super();
        this.add = YAMLMap.YAMLMap.prototype.add.bind(this);
        this.delete = YAMLMap.YAMLMap.prototype.delete.bind(this);
        this.get = YAMLMap.YAMLMap.prototype.get.bind(this);
        this.has = YAMLMap.YAMLMap.prototype.has.bind(this);
        this.set = YAMLMap.YAMLMap.prototype.set.bind(this);
        this.tag = _YAMLOMap.tag;
      }
      /**
       * If `ctx` is given, the return type is actually `Map<unknown, unknown>`,
       * but TypeScript won't allow widening the signature of a child method.
       */
      toJSON(_, ctx2) {
        if (!ctx2)
          return super.toJSON(_);
        const map = /* @__PURE__ */ new Map();
        if (ctx2?.onCreate)
          ctx2.onCreate(map);
        for (const pair of this.items) {
          let key, value;
          if (identity.isPair(pair)) {
            key = toJS.toJS(pair.key, "", ctx2);
            value = toJS.toJS(pair.value, key, ctx2);
          } else {
            key = toJS.toJS(pair, "", ctx2);
          }
          if (map.has(key))
            throw new Error("Ordered maps must not include duplicate keys");
          map.set(key, value);
        }
        return map;
      }
      static from(schema, iterable, ctx2) {
        const pairs$1 = pairs.createPairs(schema, iterable, ctx2);
        const omap2 = new this();
        omap2.items = pairs$1.items;
        return omap2;
      }
    };
    YAMLOMap.tag = "tag:yaml.org,2002:omap";
    var omap = {
      collection: "seq",
      identify: (value) => value instanceof Map,
      nodeClass: YAMLOMap,
      default: false,
      tag: "tag:yaml.org,2002:omap",
      resolve(seq, onError) {
        const pairs$1 = pairs.resolvePairs(seq, onError);
        const seenKeys = [];
        for (const { key } of pairs$1.items) {
          if (identity.isScalar(key)) {
            if (seenKeys.includes(key.value)) {
              onError(`Ordered maps must not include duplicate keys: ${key.value}`);
            } else {
              seenKeys.push(key.value);
            }
          }
        }
        return Object.assign(new YAMLOMap(), pairs$1);
      },
      createNode: (schema, iterable, ctx2) => YAMLOMap.from(schema, iterable, ctx2)
    };
    exports2.YAMLOMap = YAMLOMap;
    exports2.omap = omap;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/bool.js
var require_bool2 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/bool.js"(exports2) {
    "use strict";
    var Scalar = require_Scalar();
    function boolStringify({ value, source }, ctx2) {
      const boolObj = value ? trueTag : falseTag;
      if (source && boolObj.test.test(source))
        return source;
      return value ? ctx2.options.trueStr : ctx2.options.falseStr;
    }
    var trueTag = {
      identify: (value) => value === true,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:Y|y|[Yy]es|YES|[Tt]rue|TRUE|[Oo]n|ON)$/,
      resolve: () => new Scalar.Scalar(true),
      stringify: boolStringify
    };
    var falseTag = {
      identify: (value) => value === false,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:N|n|[Nn]o|NO|[Ff]alse|FALSE|[Oo]ff|OFF)$/,
      resolve: () => new Scalar.Scalar(false),
      stringify: boolStringify
    };
    exports2.falseTag = falseTag;
    exports2.trueTag = trueTag;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/float.js
var require_float2 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/float.js"(exports2) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:[0-9][0-9_]*)?(?:\.[0-9_]*)?[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str.replace(/_/g, "")),
      stringify(node) {
        const num = Number(node.value);
        return isFinite(num) ? num.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:[0-9][0-9_]*)?\.[0-9_]*$/,
      resolve(str) {
        const node = new Scalar.Scalar(parseFloat(str.replace(/_/g, "")));
        const dot = str.indexOf(".");
        if (dot !== -1) {
          const f = str.substring(dot + 1).replace(/_/g, "");
          if (f[f.length - 1] === "0")
            node.minFractionDigits = f.length;
        }
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports2.float = float;
    exports2.floatExp = floatExp;
    exports2.floatNaN = floatNaN;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/int.js
var require_int2 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/int.js"(exports2) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    function intResolve(str, offset, radix, { intAsBigInt }) {
      const sign = str[0];
      if (sign === "-" || sign === "+")
        offset += 1;
      str = str.substring(offset).replace(/_/g, "");
      if (intAsBigInt) {
        switch (radix) {
          case 2:
            str = `0b${str}`;
            break;
          case 8:
            str = `0o${str}`;
            break;
          case 16:
            str = `0x${str}`;
            break;
        }
        const n2 = BigInt(str);
        return sign === "-" ? BigInt(-1) * n2 : n2;
      }
      const n = parseInt(str, radix);
      return sign === "-" ? -1 * n : n;
    }
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value)) {
        const str = value.toString(radix);
        return value < 0 ? "-" + prefix + str.substr(1) : prefix + str;
      }
      return stringifyNumber.stringifyNumber(node);
    }
    var intBin = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "BIN",
      test: /^[-+]?0b[0-1_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 2, opt),
      stringify: (node) => intStringify(node, 2, "0b")
    };
    var intOct = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^[-+]?0[0-7_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 1, 8, opt),
      stringify: (node) => intStringify(node, 8, "0")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9][0-9_]*$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^[-+]?0x[0-9a-fA-F_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports2.int = int;
    exports2.intBin = intBin;
    exports2.intHex = intHex;
    exports2.intOct = intOct;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/set.js
var require_set = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/set.js"(exports2) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSet = class _YAMLSet extends YAMLMap.YAMLMap {
      constructor(schema) {
        super(schema);
        this.tag = _YAMLSet.tag;
      }
      add(key) {
        let pair;
        if (identity.isPair(key))
          pair = key;
        else if (key && typeof key === "object" && "key" in key && "value" in key && key.value === null)
          pair = new Pair.Pair(key.key, null);
        else
          pair = new Pair.Pair(key, null);
        const prev = YAMLMap.findPair(this.items, pair.key);
        if (!prev)
          this.items.push(pair);
      }
      /**
       * If `keepPair` is `true`, returns the Pair matching `key`.
       * Otherwise, returns the value of that Pair's key.
       */
      get(key, keepPair) {
        const pair = YAMLMap.findPair(this.items, key);
        return !keepPair && identity.isPair(pair) ? identity.isScalar(pair.key) ? pair.key.value : pair.key : pair;
      }
      set(key, value) {
        if (typeof value !== "boolean")
          throw new Error(`Expected boolean value for set(key, value) in a YAML set, not ${typeof value}`);
        const prev = YAMLMap.findPair(this.items, key);
        if (prev && !value) {
          this.items.splice(this.items.indexOf(prev), 1);
        } else if (!prev && value) {
          this.items.push(new Pair.Pair(key));
        }
      }
      toJSON(_, ctx2) {
        return super.toJSON(_, ctx2, Set);
      }
      toString(ctx2, onComment, onChompKeep) {
        if (!ctx2)
          return JSON.stringify(this);
        if (this.hasAllNullValues(true))
          return super.toString(Object.assign({}, ctx2, { allNullValues: true }), onComment, onChompKeep);
        else
          throw new Error("Set items must all have null values");
      }
      static from(schema, iterable, ctx2) {
        const { replacer } = ctx2;
        const set2 = new this(schema);
        if (iterable && Symbol.iterator in Object(iterable))
          for (let value of iterable) {
            if (typeof replacer === "function")
              value = replacer.call(iterable, value, value);
            set2.items.push(Pair.createPair(value, null, ctx2));
          }
        return set2;
      }
    };
    YAMLSet.tag = "tag:yaml.org,2002:set";
    var set = {
      collection: "map",
      identify: (value) => value instanceof Set,
      nodeClass: YAMLSet,
      default: false,
      tag: "tag:yaml.org,2002:set",
      createNode: (schema, iterable, ctx2) => YAMLSet.from(schema, iterable, ctx2),
      resolve(map, onError) {
        if (identity.isMap(map)) {
          if (map.hasAllNullValues(true))
            return Object.assign(new YAMLSet(), map);
          else
            onError("Set items must all have null values");
        } else
          onError("Expected a mapping for this tag");
        return map;
      }
    };
    exports2.YAMLSet = YAMLSet;
    exports2.set = set;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/timestamp.js
var require_timestamp = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/timestamp.js"(exports2) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    function parseSexagesimal(str, asBigInt) {
      const sign = str[0];
      const parts = sign === "-" || sign === "+" ? str.substring(1) : str;
      const num = (n) => asBigInt ? BigInt(n) : Number(n);
      const res = parts.replace(/_/g, "").split(":").reduce((res2, p) => res2 * num(60) + num(p), num(0));
      return sign === "-" ? num(-1) * res : res;
    }
    function stringifySexagesimal(node) {
      let { value } = node;
      let num = (n) => n;
      if (typeof value === "bigint")
        num = (n) => BigInt(n);
      else if (isNaN(value) || !isFinite(value))
        return stringifyNumber.stringifyNumber(node);
      let sign = "";
      if (value < 0) {
        sign = "-";
        value *= num(-1);
      }
      const _60 = num(60);
      const parts = [value % _60];
      if (value < 60) {
        parts.unshift(0);
      } else {
        value = (value - parts[0]) / _60;
        parts.unshift(value % _60);
        if (value >= 60) {
          value = (value - parts[0]) / _60;
          parts.unshift(value);
        }
      }
      return sign + parts.map((n) => String(n).padStart(2, "0")).join(":").replace(/000000\d*$/, "");
    }
    var intTime = {
      identify: (value) => typeof value === "bigint" || Number.isInteger(value),
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+$/,
      resolve: (str, _onError, { intAsBigInt }) => parseSexagesimal(str, intAsBigInt),
      stringify: stringifySexagesimal
    };
    var floatTime = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*$/,
      resolve: (str) => parseSexagesimal(str, false),
      stringify: stringifySexagesimal
    };
    var timestamp = {
      identify: (value) => value instanceof Date,
      default: true,
      tag: "tag:yaml.org,2002:timestamp",
      // If the time zone is omitted, the timestamp is assumed to be specified in UTC. The time part
      // may be omitted altogether, resulting in a date format. In such a case, the time part is
      // assumed to be 00:00:00Z (start of day, UTC).
      test: RegExp("^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})(?:(?:t|T|[ \\t]+)([0-9]{1,2}):([0-9]{1,2}):([0-9]{1,2}(\\.[0-9]+)?)(?:[ \\t]*(Z|[-+][012]?[0-9](?::[0-9]{2})?))?)?$"),
      resolve(str) {
        const match2 = str.match(timestamp.test);
        if (!match2)
          throw new Error("!!timestamp expects a date, starting with yyyy-mm-dd");
        const [, year, month, day, hour, minute, second] = match2.map(Number);
        const millisec = match2[7] ? Number((match2[7] + "00").substr(1, 3)) : 0;
        let date = Date.UTC(year, month - 1, day, hour || 0, minute || 0, second || 0, millisec);
        const tz = match2[8];
        if (tz && tz !== "Z") {
          let d = parseSexagesimal(tz, false);
          if (Math.abs(d) < 30)
            d *= 60;
          date -= 6e4 * d;
        }
        return new Date(date);
      },
      stringify: ({ value }) => value?.toISOString().replace(/(T00:00:00)?\.000Z$/, "") ?? ""
    };
    exports2.floatTime = floatTime;
    exports2.intTime = intTime;
    exports2.timestamp = timestamp;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/schema.js
var require_schema3 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/schema.js"(exports2) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var binary = require_binary();
    var bool = require_bool2();
    var float = require_float2();
    var int = require_int2();
    var merge = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var set = require_set();
    var timestamp = require_timestamp();
    var schema = [
      map.map,
      seq.seq,
      string.string,
      _null.nullTag,
      bool.trueTag,
      bool.falseTag,
      int.intBin,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float,
      binary.binary,
      merge.merge,
      omap.omap,
      pairs.pairs,
      set.set,
      timestamp.intTime,
      timestamp.floatTime,
      timestamp.timestamp
    ];
    exports2.schema = schema;
  }
});

// node_modules/yaml/dist/schema/tags.js
var require_tags = __commonJS({
  "node_modules/yaml/dist/schema/tags.js"(exports2) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema = require_schema();
    var schema$1 = require_schema2();
    var binary = require_binary();
    var merge = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var schema$2 = require_schema3();
    var set = require_set();
    var timestamp = require_timestamp();
    var schemas = /* @__PURE__ */ new Map([
      ["core", schema.schema],
      ["failsafe", [map.map, seq.seq, string.string]],
      ["json", schema$1.schema],
      ["yaml11", schema$2.schema],
      ["yaml-1.1", schema$2.schema]
    ]);
    var tagsByName = {
      binary: binary.binary,
      bool: bool.boolTag,
      float: float.float,
      floatExp: float.floatExp,
      floatNaN: float.floatNaN,
      floatTime: timestamp.floatTime,
      int: int.int,
      intHex: int.intHex,
      intOct: int.intOct,
      intTime: timestamp.intTime,
      map: map.map,
      merge: merge.merge,
      null: _null.nullTag,
      omap: omap.omap,
      pairs: pairs.pairs,
      seq: seq.seq,
      set: set.set,
      timestamp: timestamp.timestamp
    };
    var coreKnownTags = {
      "tag:yaml.org,2002:binary": binary.binary,
      "tag:yaml.org,2002:merge": merge.merge,
      "tag:yaml.org,2002:omap": omap.omap,
      "tag:yaml.org,2002:pairs": pairs.pairs,
      "tag:yaml.org,2002:set": set.set,
      "tag:yaml.org,2002:timestamp": timestamp.timestamp
    };
    function getTags(customTags, schemaName, addMergeTag) {
      const schemaTags = schemas.get(schemaName);
      if (schemaTags && !customTags) {
        return addMergeTag && !schemaTags.includes(merge.merge) ? schemaTags.concat(merge.merge) : schemaTags.slice();
      }
      let tags = schemaTags;
      if (!tags) {
        if (Array.isArray(customTags))
          tags = [];
        else {
          const keys = Array.from(schemas.keys()).filter((key) => key !== "yaml11").map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown schema "${schemaName}"; use one of ${keys} or define customTags array`);
        }
      }
      if (Array.isArray(customTags)) {
        for (const tag of customTags)
          tags = tags.concat(tag);
      } else if (typeof customTags === "function") {
        tags = customTags(tags.slice());
      }
      if (addMergeTag)
        tags = tags.concat(merge.merge);
      return tags.reduce((tags2, tag) => {
        const tagObj = typeof tag === "string" ? tagsByName[tag] : tag;
        if (!tagObj) {
          const tagName = JSON.stringify(tag);
          const keys = Object.keys(tagsByName).map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown custom tag ${tagName}; use one of ${keys}`);
        }
        if (!tags2.includes(tagObj))
          tags2.push(tagObj);
        return tags2;
      }, []);
    }
    exports2.coreKnownTags = coreKnownTags;
    exports2.getTags = getTags;
  }
});

// node_modules/yaml/dist/schema/Schema.js
var require_Schema = __commonJS({
  "node_modules/yaml/dist/schema/Schema.js"(exports2) {
    "use strict";
    var identity = require_identity();
    var map = require_map();
    var seq = require_seq();
    var string = require_string();
    var tags = require_tags();
    var sortMapEntriesByKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    var Schema = class _Schema {
      constructor({ compat, customTags, merge, resolveKnownTags, schema, sortMapEntries, toStringDefaults }) {
        this.compat = Array.isArray(compat) ? tags.getTags(compat, "compat") : compat ? tags.getTags(null, compat) : null;
        this.name = typeof schema === "string" && schema || "core";
        this.knownTags = resolveKnownTags ? tags.coreKnownTags : {};
        this.tags = tags.getTags(customTags, this.name, merge);
        this.toStringOptions = toStringDefaults ?? null;
        Object.defineProperty(this, identity.MAP, { value: map.map });
        Object.defineProperty(this, identity.SCALAR, { value: string.string });
        Object.defineProperty(this, identity.SEQ, { value: seq.seq });
        this.sortMapEntries = typeof sortMapEntries === "function" ? sortMapEntries : sortMapEntries === true ? sortMapEntriesByKey : null;
      }
      clone() {
        const copy = Object.create(_Schema.prototype, Object.getOwnPropertyDescriptors(this));
        copy.tags = this.tags.slice();
        return copy;
      }
    };
    exports2.Schema = Schema;
  }
});

// node_modules/yaml/dist/stringify/stringifyDocument.js
var require_stringifyDocument = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyDocument.js"(exports2) {
    "use strict";
    var identity = require_identity();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyDocument(doc, options) {
      const lines = [];
      let hasDirectives = options.directives === true;
      if (options.directives !== false && doc.directives) {
        const dir = doc.directives.toString(doc);
        if (dir) {
          lines.push(dir);
          hasDirectives = true;
        } else if (doc.directives.docStart)
          hasDirectives = true;
      }
      if (hasDirectives)
        lines.push("---");
      const ctx2 = stringify.createStringifyContext(doc, options);
      const { commentString } = ctx2.options;
      if (doc.commentBefore) {
        if (lines.length !== 1)
          lines.unshift("");
        const cs = commentString(doc.commentBefore);
        lines.unshift(stringifyComment.indentComment(cs, ""));
      }
      let chompKeep = false;
      let contentComment = null;
      if (doc.contents) {
        if (identity.isNode(doc.contents)) {
          if (doc.contents.spaceBefore && hasDirectives)
            lines.push("");
          if (doc.contents.commentBefore) {
            const cs = commentString(doc.contents.commentBefore);
            lines.push(stringifyComment.indentComment(cs, ""));
          }
          ctx2.forceBlockIndent = !!doc.comment;
          contentComment = doc.contents.comment;
        }
        const onChompKeep = contentComment ? void 0 : () => chompKeep = true;
        let body = stringify.stringify(doc.contents, ctx2, () => contentComment = null, onChompKeep);
        if (contentComment)
          body += stringifyComment.lineComment(body, "", commentString(contentComment));
        if ((body[0] === "|" || body[0] === ">") && lines[lines.length - 1] === "---") {
          lines[lines.length - 1] = `--- ${body}`;
        } else
          lines.push(body);
      } else {
        lines.push(stringify.stringify(doc.contents, ctx2));
      }
      if (doc.directives?.docEnd) {
        if (doc.comment) {
          const cs = commentString(doc.comment);
          if (cs.includes("\n")) {
            lines.push("...");
            lines.push(stringifyComment.indentComment(cs, ""));
          } else {
            lines.push(`... ${cs}`);
          }
        } else {
          lines.push("...");
        }
      } else {
        let dc = doc.comment;
        if (dc && chompKeep)
          dc = dc.replace(/^\n+/, "");
        if (dc) {
          if ((!chompKeep || contentComment) && lines[lines.length - 1] !== "")
            lines.push("");
          lines.push(stringifyComment.indentComment(commentString(dc), ""));
        }
      }
      return lines.join("\n") + "\n";
    }
    exports2.stringifyDocument = stringifyDocument;
  }
});

// node_modules/yaml/dist/doc/Document.js
var require_Document = __commonJS({
  "node_modules/yaml/dist/doc/Document.js"(exports2) {
    "use strict";
    var Alias = require_Alias();
    var Collection = require_Collection();
    var identity = require_identity();
    var Pair = require_Pair();
    var toJS = require_toJS();
    var Schema = require_Schema();
    var stringifyDocument = require_stringifyDocument();
    var anchors = require_anchors();
    var applyReviver = require_applyReviver();
    var createNode = require_createNode();
    var directives = require_directives();
    var Document = class _Document {
      constructor(value, replacer, options) {
        this.commentBefore = null;
        this.comment = null;
        this.errors = [];
        this.warnings = [];
        Object.defineProperty(this, identity.NODE_TYPE, { value: identity.DOC });
        let _replacer = null;
        if (typeof replacer === "function" || Array.isArray(replacer)) {
          _replacer = replacer;
        } else if (options === void 0 && replacer) {
          options = replacer;
          replacer = void 0;
        }
        const opt = Object.assign({
          intAsBigInt: false,
          keepSourceTokens: false,
          logLevel: "warn",
          prettyErrors: true,
          strict: true,
          stringKeys: false,
          uniqueKeys: true,
          version: "1.2"
        }, options);
        this.options = opt;
        let { version } = opt;
        if (options?._directives) {
          this.directives = options._directives.atDocument();
          if (this.directives.yaml.explicit)
            version = this.directives.yaml.version;
        } else
          this.directives = new directives.Directives({ version });
        this.setSchema(version, options);
        this.contents = value === void 0 ? null : this.createNode(value, _replacer, options);
      }
      /**
       * Create a deep copy of this Document and its contents.
       *
       * Custom Node values that inherit from `Object` still refer to their original instances.
       */
      clone() {
        const copy = Object.create(_Document.prototype, {
          [identity.NODE_TYPE]: { value: identity.DOC }
        });
        copy.commentBefore = this.commentBefore;
        copy.comment = this.comment;
        copy.errors = this.errors.slice();
        copy.warnings = this.warnings.slice();
        copy.options = Object.assign({}, this.options);
        if (this.directives)
          copy.directives = this.directives.clone();
        copy.schema = this.schema.clone();
        copy.contents = identity.isNode(this.contents) ? this.contents.clone(copy.schema) : this.contents;
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** Adds a value to the document. */
      add(value) {
        if (assertCollection(this.contents))
          this.contents.add(value);
      }
      /** Adds a value to the document. */
      addIn(path, value) {
        if (assertCollection(this.contents))
          this.contents.addIn(path, value);
      }
      /**
       * Create a new `Alias` node, ensuring that the target `node` has the required anchor.
       *
       * If `node` already has an anchor, `name` is ignored.
       * Otherwise, the `node.anchor` value will be set to `name`,
       * or if an anchor with that name is already present in the document,
       * `name` will be used as a prefix for a new unique anchor.
       * If `name` is undefined, the generated anchor will use 'a' as a prefix.
       */
      createAlias(node, name) {
        if (!node.anchor) {
          const prev = anchors.anchorNames(this);
          node.anchor = // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          !name || prev.has(name) ? anchors.findNewAnchor(name || "a", prev) : name;
        }
        return new Alias.Alias(node.anchor);
      }
      createNode(value, replacer, options) {
        let _replacer = void 0;
        if (typeof replacer === "function") {
          value = replacer.call({ "": value }, "", value);
          _replacer = replacer;
        } else if (Array.isArray(replacer)) {
          const keyToStr = (v) => typeof v === "number" || v instanceof String || v instanceof Number;
          const asStr = replacer.filter(keyToStr).map(String);
          if (asStr.length > 0)
            replacer = replacer.concat(asStr);
          _replacer = replacer;
        } else if (options === void 0 && replacer) {
          options = replacer;
          replacer = void 0;
        }
        const { aliasDuplicateObjects, anchorPrefix, flow, keepUndefined, onTagObj, tag } = options ?? {};
        const { onAnchor, setAnchors, sourceObjects } = anchors.createNodeAnchors(
          this,
          // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          anchorPrefix || "a"
        );
        const ctx2 = {
          aliasDuplicateObjects: aliasDuplicateObjects ?? true,
          keepUndefined: keepUndefined ?? false,
          onAnchor,
          onTagObj,
          replacer: _replacer,
          schema: this.schema,
          sourceObjects
        };
        const node = createNode.createNode(value, tag, ctx2);
        if (flow && identity.isCollection(node))
          node.flow = true;
        setAnchors();
        return node;
      }
      /**
       * Convert a key and a value into a `Pair` using the current schema,
       * recursively wrapping all values as `Scalar` or `Collection` nodes.
       */
      createPair(key, value, options = {}) {
        const k = this.createNode(key, null, options);
        const v = this.createNode(value, null, options);
        return new Pair.Pair(k, v);
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        return assertCollection(this.contents) ? this.contents.delete(key) : false;
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path) {
        if (Collection.isEmptyPath(path)) {
          if (this.contents == null)
            return false;
          this.contents = null;
          return true;
        }
        return assertCollection(this.contents) ? this.contents.deleteIn(path) : false;
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      get(key, keepScalar) {
        return identity.isCollection(this.contents) ? this.contents.get(key, keepScalar) : void 0;
      }
      /**
       * Returns item at `path`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path, keepScalar) {
        if (Collection.isEmptyPath(path))
          return !keepScalar && identity.isScalar(this.contents) ? this.contents.value : this.contents;
        return identity.isCollection(this.contents) ? this.contents.getIn(path, keepScalar) : void 0;
      }
      /**
       * Checks if the document includes a value with the key `key`.
       */
      has(key) {
        return identity.isCollection(this.contents) ? this.contents.has(key) : false;
      }
      /**
       * Checks if the document includes a value at `path`.
       */
      hasIn(path) {
        if (Collection.isEmptyPath(path))
          return this.contents !== void 0;
        return identity.isCollection(this.contents) ? this.contents.hasIn(path) : false;
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      set(key, value) {
        if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, [key], value);
        } else if (assertCollection(this.contents)) {
          this.contents.set(key, value);
        }
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path, value) {
        if (Collection.isEmptyPath(path)) {
          this.contents = value;
        } else if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, Array.from(path), value);
        } else if (assertCollection(this.contents)) {
          this.contents.setIn(path, value);
        }
      }
      /**
       * Change the YAML version and schema used by the document.
       * A `null` version disables support for directives, explicit tags, anchors, and aliases.
       * It also requires the `schema` option to be given as a `Schema` instance value.
       *
       * Overrides all previously set schema options.
       */
      setSchema(version, options = {}) {
        if (typeof version === "number")
          version = String(version);
        let opt;
        switch (version) {
          case "1.1":
            if (this.directives)
              this.directives.yaml.version = "1.1";
            else
              this.directives = new directives.Directives({ version: "1.1" });
            opt = { resolveKnownTags: false, schema: "yaml-1.1" };
            break;
          case "1.2":
          case "next":
            if (this.directives)
              this.directives.yaml.version = version;
            else
              this.directives = new directives.Directives({ version });
            opt = { resolveKnownTags: true, schema: "core" };
            break;
          case null:
            if (this.directives)
              delete this.directives;
            opt = null;
            break;
          default: {
            const sv = JSON.stringify(version);
            throw new Error(`Expected '1.1', '1.2' or null as first argument, but found: ${sv}`);
          }
        }
        if (options.schema instanceof Object)
          this.schema = options.schema;
        else if (opt)
          this.schema = new Schema.Schema(Object.assign(opt, options));
        else
          throw new Error(`With a null YAML version, the { schema: Schema } option is required`);
      }
      // json & jsonArg are only used from toJSON()
      toJS({ json: json2, jsonArg, mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        const ctx2 = {
          anchors: /* @__PURE__ */ new Map(),
          doc: this,
          keep: !json2,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this.contents, jsonArg ?? "", ctx2);
        if (typeof onAnchor === "function")
          for (const { count, res: res2 } of ctx2.anchors.values())
            onAnchor(res2, count);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
      /**
       * A JSON representation of the document `contents`.
       *
       * @param jsonArg Used by `JSON.stringify` to indicate the array index or
       *   property name.
       */
      toJSON(jsonArg, onAnchor) {
        return this.toJS({ json: true, jsonArg, mapAsMap: false, onAnchor });
      }
      /** A YAML representation of the document. */
      toString(options = {}) {
        if (this.errors.length > 0)
          throw new Error("Document with errors cannot be stringified");
        if ("indent" in options && (!Number.isInteger(options.indent) || Number(options.indent) <= 0)) {
          const s = JSON.stringify(options.indent);
          throw new Error(`"indent" option must be a positive integer, not ${s}`);
        }
        return stringifyDocument.stringifyDocument(this, options);
      }
    };
    function assertCollection(contents) {
      if (identity.isCollection(contents))
        return true;
      throw new Error("Expected a YAML collection as document contents");
    }
    exports2.Document = Document;
  }
});

// node_modules/yaml/dist/errors.js
var require_errors = __commonJS({
  "node_modules/yaml/dist/errors.js"(exports2) {
    "use strict";
    var YAMLError = class extends Error {
      constructor(name, pos, code, message) {
        super();
        this.name = name;
        this.code = code;
        this.message = message;
        this.pos = pos;
      }
    };
    var YAMLParseError = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLParseError", pos, code, message);
      }
    };
    var YAMLWarning = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLWarning", pos, code, message);
      }
    };
    var prettifyError = (src, lc) => (error) => {
      if (error.pos[0] === -1)
        return;
      error.linePos = error.pos.map((pos) => lc.linePos(pos));
      const { line, col } = error.linePos[0];
      error.message += ` at line ${line}, column ${col}`;
      let ci = col - 1;
      let lineStr = src.substring(lc.lineStarts[line - 1], lc.lineStarts[line]).replace(/[\n\r]+$/, "");
      if (ci >= 60 && lineStr.length > 80) {
        const trimStart = Math.min(ci - 39, lineStr.length - 79);
        lineStr = "\u2026" + lineStr.substring(trimStart);
        ci -= trimStart - 1;
      }
      if (lineStr.length > 80)
        lineStr = lineStr.substring(0, 79) + "\u2026";
      if (line > 1 && /^ *$/.test(lineStr.substring(0, ci))) {
        let prev = src.substring(lc.lineStarts[line - 2], lc.lineStarts[line - 1]);
        if (prev.length > 80)
          prev = prev.substring(0, 79) + "\u2026\n";
        lineStr = prev + lineStr;
      }
      if (/[^ ]/.test(lineStr)) {
        let count = 1;
        const end = error.linePos[1];
        if (end?.line === line && end.col > col) {
          count = Math.max(1, Math.min(end.col - col, 80 - ci));
        }
        const pointer = " ".repeat(ci) + "^".repeat(count);
        error.message += `:

${lineStr}
${pointer}
`;
      }
    };
    exports2.YAMLError = YAMLError;
    exports2.YAMLParseError = YAMLParseError;
    exports2.YAMLWarning = YAMLWarning;
    exports2.prettifyError = prettifyError;
  }
});

// node_modules/yaml/dist/compose/resolve-props.js
var require_resolve_props = __commonJS({
  "node_modules/yaml/dist/compose/resolve-props.js"(exports2) {
    "use strict";
    function resolveProps(tokens, { flow, indicator, next, offset, onError, parentIndent, startOnNewline }) {
      let spaceBefore = false;
      let atNewline = startOnNewline;
      let hasSpace = startOnNewline;
      let comment = "";
      let commentSep = "";
      let hasNewline = false;
      let reqSpace = false;
      let tab = null;
      let anchor = null;
      let tag = null;
      let newlineAfterProp = null;
      let comma = null;
      let found = null;
      let start = null;
      for (const token of tokens) {
        if (reqSpace) {
          if (token.type !== "space" && token.type !== "newline" && token.type !== "comma")
            onError(token.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
          reqSpace = false;
        }
        if (tab) {
          if (atNewline && token.type !== "comment" && token.type !== "newline") {
            onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
          }
          tab = null;
        }
        switch (token.type) {
          case "space":
            if (!flow && (indicator !== "doc-start" || next?.type !== "flow-collection") && token.source.includes("	")) {
              tab = token;
            }
            hasSpace = true;
            break;
          case "comment": {
            if (!hasSpace)
              onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
            const cb = token.source.substring(1) || " ";
            if (!comment)
              comment = cb;
            else
              comment += commentSep + cb;
            commentSep = "";
            atNewline = false;
            break;
          }
          case "newline":
            if (atNewline) {
              if (comment)
                comment += token.source;
              else if (!found || indicator !== "seq-item-ind")
                spaceBefore = true;
            } else
              commentSep += token.source;
            atNewline = true;
            hasNewline = true;
            if (anchor || tag)
              newlineAfterProp = token;
            hasSpace = true;
            break;
          case "anchor":
            if (anchor)
              onError(token, "MULTIPLE_ANCHORS", "A node can have at most one anchor");
            if (token.source.endsWith(":"))
              onError(token.offset + token.source.length - 1, "BAD_ALIAS", "Anchor ending in : is ambiguous", true);
            anchor = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          case "tag": {
            if (tag)
              onError(token, "MULTIPLE_TAGS", "A node can have at most one tag");
            tag = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          }
          case indicator:
            if (anchor || tag)
              onError(token, "BAD_PROP_ORDER", `Anchors and tags must be after the ${token.source} indicator`);
            if (found)
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.source} in ${flow ?? "collection"}`);
            found = token;
            atNewline = indicator === "seq-item-ind" || indicator === "explicit-key-ind";
            hasSpace = false;
            break;
          case "comma":
            if (flow) {
              if (comma)
                onError(token, "UNEXPECTED_TOKEN", `Unexpected , in ${flow}`);
              comma = token;
              atNewline = false;
              hasSpace = false;
              break;
            }
          // else fallthrough
          default:
            onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.type} token`);
            atNewline = false;
            hasSpace = false;
        }
      }
      const last = tokens[tokens.length - 1];
      const end = last ? last.offset + last.source.length : offset;
      if (reqSpace && next && next.type !== "space" && next.type !== "newline" && next.type !== "comma" && (next.type !== "scalar" || next.source !== "")) {
        onError(next.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
      }
      if (tab && (atNewline && tab.indent <= parentIndent || next?.type === "block-map" || next?.type === "block-seq"))
        onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
      return {
        comma,
        found,
        spaceBefore,
        comment,
        hasNewline,
        anchor,
        tag,
        newlineAfterProp,
        end,
        start: start ?? end
      };
    }
    exports2.resolveProps = resolveProps;
  }
});

// node_modules/yaml/dist/compose/util-contains-newline.js
var require_util_contains_newline = __commonJS({
  "node_modules/yaml/dist/compose/util-contains-newline.js"(exports2) {
    "use strict";
    function containsNewline(key) {
      if (!key)
        return null;
      switch (key.type) {
        case "alias":
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          if (key.source.includes("\n"))
            return true;
          if (key.end) {
            for (const st of key.end)
              if (st.type === "newline")
                return true;
          }
          return false;
        case "flow-collection":
          for (const it of key.items) {
            for (const st of it.start)
              if (st.type === "newline")
                return true;
            if (it.sep) {
              for (const st of it.sep)
                if (st.type === "newline")
                  return true;
            }
            if (containsNewline(it.key) || containsNewline(it.value))
              return true;
          }
          return false;
        default:
          return true;
      }
    }
    exports2.containsNewline = containsNewline;
  }
});

// node_modules/yaml/dist/compose/util-flow-indent-check.js
var require_util_flow_indent_check = __commonJS({
  "node_modules/yaml/dist/compose/util-flow-indent-check.js"(exports2) {
    "use strict";
    var utilContainsNewline = require_util_contains_newline();
    function flowIndentCheck(indent, fc, onError) {
      if (fc?.type === "flow-collection") {
        const end = fc.end[0];
        if (end.indent === indent && (end.source === "]" || end.source === "}") && utilContainsNewline.containsNewline(fc)) {
          const msg = "Flow end indicator should be more indented than parent";
          onError(end, "BAD_INDENT", msg, true);
        }
      }
    }
    exports2.flowIndentCheck = flowIndentCheck;
  }
});

// node_modules/yaml/dist/compose/util-map-includes.js
var require_util_map_includes = __commonJS({
  "node_modules/yaml/dist/compose/util-map-includes.js"(exports2) {
    "use strict";
    var identity = require_identity();
    function mapIncludes(ctx2, items, search) {
      const { uniqueKeys } = ctx2.options;
      if (uniqueKeys === false)
        return false;
      const isEqual = typeof uniqueKeys === "function" ? uniqueKeys : (a, b) => a === b || identity.isScalar(a) && identity.isScalar(b) && a.value === b.value;
      return items.some((pair) => isEqual(pair.key, search));
    }
    exports2.mapIncludes = mapIncludes;
  }
});

// node_modules/yaml/dist/compose/resolve-block-map.js
var require_resolve_block_map = __commonJS({
  "node_modules/yaml/dist/compose/resolve-block-map.js"(exports2) {
    "use strict";
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    var utilMapIncludes = require_util_map_includes();
    var startColMsg = "All mapping items must start at the same column";
    function resolveBlockMap({ composeNode, composeEmptyNode }, ctx2, bm, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLMap.YAMLMap;
      const map = new NodeClass(ctx2.schema);
      if (ctx2.atRoot)
        ctx2.atRoot = false;
      let offset = bm.offset;
      let commentEnd = null;
      for (const collItem of bm.items) {
        const { start, key, sep, value } = collItem;
        const keyProps = resolveProps.resolveProps(start, {
          indicator: "explicit-key-ind",
          next: key ?? sep?.[0],
          offset,
          onError,
          parentIndent: bm.indent,
          startOnNewline: true
        });
        const implicitKey = !keyProps.found;
        if (implicitKey) {
          if (key) {
            if (key.type === "block-seq")
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "A block sequence may not be used as an implicit map key");
            else if ("indent" in key && key.indent !== bm.indent)
              onError(offset, "BAD_INDENT", startColMsg);
          }
          if (!keyProps.anchor && !keyProps.tag && !sep) {
            commentEnd = keyProps.end;
            if (keyProps.comment) {
              if (map.comment)
                map.comment += "\n" + keyProps.comment;
              else
                map.comment = keyProps.comment;
            }
            continue;
          }
          if (keyProps.newlineAfterProp || utilContainsNewline.containsNewline(key)) {
            onError(key ?? start[start.length - 1], "MULTILINE_IMPLICIT_KEY", "Implicit keys need to be on a single line");
          }
        } else if (keyProps.found?.indent !== bm.indent) {
          onError(offset, "BAD_INDENT", startColMsg);
        }
        ctx2.atKey = true;
        const keyStart = keyProps.end;
        const keyNode = key ? composeNode(ctx2, key, keyProps, onError) : composeEmptyNode(ctx2, keyStart, start, null, keyProps, onError);
        if (ctx2.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bm.indent, key, onError);
        ctx2.atKey = false;
        if (utilMapIncludes.mapIncludes(ctx2, map.items, keyNode))
          onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
        const valueProps = resolveProps.resolveProps(sep ?? [], {
          indicator: "map-value-ind",
          next: value,
          offset: keyNode.range[2],
          onError,
          parentIndent: bm.indent,
          startOnNewline: !key || key.type === "block-scalar"
        });
        offset = valueProps.end;
        if (valueProps.found) {
          if (implicitKey) {
            if (value?.type === "block-map" && !valueProps.hasNewline)
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "Nested mappings are not allowed in compact mappings");
            if (ctx2.options.strict && keyProps.start < valueProps.found.offset - 1024)
              onError(keyNode.range, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit block mapping key");
          }
          const valueNode = value ? composeNode(ctx2, value, valueProps, onError) : composeEmptyNode(ctx2, offset, sep, null, valueProps, onError);
          if (ctx2.schema.compat)
            utilFlowIndentCheck.flowIndentCheck(bm.indent, value, onError);
          offset = valueNode.range[2];
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx2.options.keepSourceTokens)
            pair.srcToken = collItem;
          map.items.push(pair);
        } else {
          if (implicitKey)
            onError(keyNode.range, "MISSING_CHAR", "Implicit map keys need to be followed by map values");
          if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode);
          if (ctx2.options.keepSourceTokens)
            pair.srcToken = collItem;
          map.items.push(pair);
        }
      }
      if (commentEnd && commentEnd < offset)
        onError(commentEnd, "IMPOSSIBLE", "Map comment with trailing content");
      map.range = [bm.offset, offset, commentEnd ?? offset];
      return map;
    }
    exports2.resolveBlockMap = resolveBlockMap;
  }
});

// node_modules/yaml/dist/compose/resolve-block-seq.js
var require_resolve_block_seq = __commonJS({
  "node_modules/yaml/dist/compose/resolve-block-seq.js"(exports2) {
    "use strict";
    var YAMLSeq = require_YAMLSeq();
    var resolveProps = require_resolve_props();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    function resolveBlockSeq({ composeNode, composeEmptyNode }, ctx2, bs, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLSeq.YAMLSeq;
      const seq = new NodeClass(ctx2.schema);
      if (ctx2.atRoot)
        ctx2.atRoot = false;
      if (ctx2.atKey)
        ctx2.atKey = false;
      let offset = bs.offset;
      let commentEnd = null;
      for (const { start, value } of bs.items) {
        const props = resolveProps.resolveProps(start, {
          indicator: "seq-item-ind",
          next: value,
          offset,
          onError,
          parentIndent: bs.indent,
          startOnNewline: true
        });
        if (!props.found) {
          if (props.anchor || props.tag || value) {
            if (value?.type === "block-seq")
              onError(props.end, "BAD_INDENT", "All sequence items must start at the same column");
            else
              onError(offset, "MISSING_CHAR", "Sequence item without - indicator");
          } else {
            commentEnd = props.end;
            if (props.comment)
              seq.comment = props.comment;
            continue;
          }
        }
        const node = value ? composeNode(ctx2, value, props, onError) : composeEmptyNode(ctx2, props.end, start, null, props, onError);
        if (ctx2.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bs.indent, value, onError);
        offset = node.range[2];
        seq.items.push(node);
      }
      seq.range = [bs.offset, offset, commentEnd ?? offset];
      return seq;
    }
    exports2.resolveBlockSeq = resolveBlockSeq;
  }
});

// node_modules/yaml/dist/compose/resolve-end.js
var require_resolve_end = __commonJS({
  "node_modules/yaml/dist/compose/resolve-end.js"(exports2) {
    "use strict";
    function resolveEnd(end, offset, reqSpace, onError) {
      let comment = "";
      if (end) {
        let hasSpace = false;
        let sep = "";
        for (const token of end) {
          const { source, type } = token;
          switch (type) {
            case "space":
              hasSpace = true;
              break;
            case "comment": {
              if (reqSpace && !hasSpace)
                onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
              const cb = source.substring(1) || " ";
              if (!comment)
                comment = cb;
              else
                comment += sep + cb;
              sep = "";
              break;
            }
            case "newline":
              if (comment)
                sep += source;
              hasSpace = true;
              break;
            default:
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${type} at node end`);
          }
          offset += source.length;
        }
      }
      return { comment, offset };
    }
    exports2.resolveEnd = resolveEnd;
  }
});

// node_modules/yaml/dist/compose/resolve-flow-collection.js
var require_resolve_flow_collection = __commonJS({
  "node_modules/yaml/dist/compose/resolve-flow-collection.js"(exports2) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilMapIncludes = require_util_map_includes();
    var blockMsg = "Block collections are not allowed within flow collections";
    var isBlock = (token) => token && (token.type === "block-map" || token.type === "block-seq");
    function resolveFlowCollection({ composeNode, composeEmptyNode }, ctx2, fc, onError, tag) {
      const isMap = fc.start.source === "{";
      const fcName = isMap ? "flow map" : "flow sequence";
      const NodeClass = tag?.nodeClass ?? (isMap ? YAMLMap.YAMLMap : YAMLSeq.YAMLSeq);
      const coll = new NodeClass(ctx2.schema);
      coll.flow = true;
      const atRoot = ctx2.atRoot;
      if (atRoot)
        ctx2.atRoot = false;
      if (ctx2.atKey)
        ctx2.atKey = false;
      let offset = fc.offset + fc.start.source.length;
      for (let i = 0; i < fc.items.length; ++i) {
        const collItem = fc.items[i];
        const { start, key, sep, value } = collItem;
        const props = resolveProps.resolveProps(start, {
          flow: fcName,
          indicator: "explicit-key-ind",
          next: key ?? sep?.[0],
          offset,
          onError,
          parentIndent: fc.indent,
          startOnNewline: false
        });
        if (!props.found) {
          if (!props.anchor && !props.tag && !sep && !value) {
            if (i === 0 && props.comma)
              onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
            else if (i < fc.items.length - 1)
              onError(props.start, "UNEXPECTED_TOKEN", `Unexpected empty item in ${fcName}`);
            if (props.comment) {
              if (coll.comment)
                coll.comment += "\n" + props.comment;
              else
                coll.comment = props.comment;
            }
            offset = props.end;
            continue;
          }
          if (!isMap && ctx2.options.strict && utilContainsNewline.containsNewline(key))
            onError(
              key,
              // checked by containsNewline()
              "MULTILINE_IMPLICIT_KEY",
              "Implicit keys of flow sequence pairs need to be on a single line"
            );
        }
        if (i === 0) {
          if (props.comma)
            onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
        } else {
          if (!props.comma)
            onError(props.start, "MISSING_CHAR", `Missing , between ${fcName} items`);
          if (props.comment) {
            let prevItemComment = "";
            loop: for (const st of start) {
              switch (st.type) {
                case "comma":
                case "space":
                  break;
                case "comment":
                  prevItemComment = st.source.substring(1);
                  break loop;
                default:
                  break loop;
              }
            }
            if (prevItemComment) {
              let prev = coll.items[coll.items.length - 1];
              if (identity.isPair(prev))
                prev = prev.value ?? prev.key;
              if (prev.comment)
                prev.comment += "\n" + prevItemComment;
              else
                prev.comment = prevItemComment;
              props.comment = props.comment.substring(prevItemComment.length + 1);
            }
          }
        }
        if (!isMap && !sep && !props.found) {
          const valueNode = value ? composeNode(ctx2, value, props, onError) : composeEmptyNode(ctx2, props.end, sep, null, props, onError);
          coll.items.push(valueNode);
          offset = valueNode.range[2];
          if (isBlock(value))
            onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
        } else {
          ctx2.atKey = true;
          const keyStart = props.end;
          const keyNode = key ? composeNode(ctx2, key, props, onError) : composeEmptyNode(ctx2, keyStart, start, null, props, onError);
          if (isBlock(key))
            onError(keyNode.range, "BLOCK_IN_FLOW", blockMsg);
          ctx2.atKey = false;
          const valueProps = resolveProps.resolveProps(sep ?? [], {
            flow: fcName,
            indicator: "map-value-ind",
            next: value,
            offset: keyNode.range[2],
            onError,
            parentIndent: fc.indent,
            startOnNewline: false
          });
          if (valueProps.found) {
            if (!isMap && !props.found && ctx2.options.strict) {
              if (sep)
                for (const st of sep) {
                  if (st === valueProps.found)
                    break;
                  if (st.type === "newline") {
                    onError(st, "MULTILINE_IMPLICIT_KEY", "Implicit keys of flow sequence pairs need to be on a single line");
                    break;
                  }
                }
              if (props.start < valueProps.found.offset - 1024)
                onError(valueProps.found, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit flow sequence key");
            }
          } else if (value) {
            if ("source" in value && value.source?.[0] === ":")
              onError(value, "MISSING_CHAR", `Missing space after : in ${fcName}`);
            else
              onError(valueProps.start, "MISSING_CHAR", `Missing , or : between ${fcName} items`);
          }
          const valueNode = value ? composeNode(ctx2, value, valueProps, onError) : valueProps.found ? composeEmptyNode(ctx2, valueProps.end, sep, null, valueProps, onError) : null;
          if (valueNode) {
            if (isBlock(value))
              onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
          } else if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx2.options.keepSourceTokens)
            pair.srcToken = collItem;
          if (isMap) {
            const map = coll;
            if (utilMapIncludes.mapIncludes(ctx2, map.items, keyNode))
              onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
            map.items.push(pair);
          } else {
            const map = new YAMLMap.YAMLMap(ctx2.schema);
            map.flow = true;
            map.items.push(pair);
            const endRange = (valueNode ?? keyNode).range;
            map.range = [keyNode.range[0], endRange[1], endRange[2]];
            coll.items.push(map);
          }
          offset = valueNode ? valueNode.range[2] : valueProps.end;
        }
      }
      const expectedEnd = isMap ? "}" : "]";
      const [ce, ...ee] = fc.end;
      let cePos = offset;
      if (ce?.source === expectedEnd)
        cePos = ce.offset + ce.source.length;
      else {
        const name = fcName[0].toUpperCase() + fcName.substring(1);
        const msg = atRoot ? `${name} must end with a ${expectedEnd}` : `${name} in block collection must be sufficiently indented and end with a ${expectedEnd}`;
        onError(offset, atRoot ? "MISSING_CHAR" : "BAD_INDENT", msg);
        if (ce && ce.source.length !== 1)
          ee.unshift(ce);
      }
      if (ee.length > 0) {
        const end = resolveEnd.resolveEnd(ee, cePos, ctx2.options.strict, onError);
        if (end.comment) {
          if (coll.comment)
            coll.comment += "\n" + end.comment;
          else
            coll.comment = end.comment;
        }
        coll.range = [fc.offset, cePos, end.offset];
      } else {
        coll.range = [fc.offset, cePos, cePos];
      }
      return coll;
    }
    exports2.resolveFlowCollection = resolveFlowCollection;
  }
});

// node_modules/yaml/dist/compose/compose-collection.js
var require_compose_collection = __commonJS({
  "node_modules/yaml/dist/compose/compose-collection.js"(exports2) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveBlockMap = require_resolve_block_map();
    var resolveBlockSeq = require_resolve_block_seq();
    var resolveFlowCollection = require_resolve_flow_collection();
    function resolveCollection(CN, ctx2, token, onError, tagName, tag) {
      const coll = token.type === "block-map" ? resolveBlockMap.resolveBlockMap(CN, ctx2, token, onError, tag) : token.type === "block-seq" ? resolveBlockSeq.resolveBlockSeq(CN, ctx2, token, onError, tag) : resolveFlowCollection.resolveFlowCollection(CN, ctx2, token, onError, tag);
      const Coll = coll.constructor;
      if (tagName === "!" || tagName === Coll.tagName) {
        coll.tag = Coll.tagName;
        return coll;
      }
      if (tagName)
        coll.tag = tagName;
      return coll;
    }
    function composeCollection(CN, ctx2, token, props, onError) {
      const tagToken = props.tag;
      const tagName = !tagToken ? null : ctx2.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg));
      if (token.type === "block-seq") {
        const { anchor, newlineAfterProp: nl } = props;
        const lastProp = anchor && tagToken ? anchor.offset > tagToken.offset ? anchor : tagToken : anchor ?? tagToken;
        if (lastProp && (!nl || nl.offset < lastProp.offset)) {
          const message = "Missing newline after block sequence props";
          onError(lastProp, "MISSING_CHAR", message);
        }
      }
      const expType = token.type === "block-map" ? "map" : token.type === "block-seq" ? "seq" : token.start.source === "{" ? "map" : "seq";
      if (!tagToken || !tagName || tagName === "!" || tagName === YAMLMap.YAMLMap.tagName && expType === "map" || tagName === YAMLSeq.YAMLSeq.tagName && expType === "seq") {
        return resolveCollection(CN, ctx2, token, onError, tagName);
      }
      let tag = ctx2.schema.tags.find((t) => t.tag === tagName && t.collection === expType);
      if (!tag) {
        const kt = ctx2.schema.knownTags[tagName];
        if (kt?.collection === expType) {
          ctx2.schema.tags.push(Object.assign({}, kt, { default: false }));
          tag = kt;
        } else {
          if (kt) {
            onError(tagToken, "BAD_COLLECTION_TYPE", `${kt.tag} used for ${expType} collection, but expects ${kt.collection ?? "scalar"}`, true);
          } else {
            onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, true);
          }
          return resolveCollection(CN, ctx2, token, onError, tagName);
        }
      }
      const coll = resolveCollection(CN, ctx2, token, onError, tagName, tag);
      const res = tag.resolve?.(coll, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg), ctx2.options) ?? coll;
      const node = identity.isNode(res) ? res : new Scalar.Scalar(res);
      node.range = coll.range;
      node.tag = tagName;
      if (tag?.format)
        node.format = tag.format;
      return node;
    }
    exports2.composeCollection = composeCollection;
  }
});

// node_modules/yaml/dist/compose/resolve-block-scalar.js
var require_resolve_block_scalar = __commonJS({
  "node_modules/yaml/dist/compose/resolve-block-scalar.js"(exports2) {
    "use strict";
    var Scalar = require_Scalar();
    function resolveBlockScalar(ctx2, scalar, onError) {
      const start = scalar.offset;
      const header = parseBlockScalarHeader(scalar, ctx2.options.strict, onError);
      if (!header)
        return { value: "", type: null, comment: "", range: [start, start, start] };
      const type = header.mode === ">" ? Scalar.Scalar.BLOCK_FOLDED : Scalar.Scalar.BLOCK_LITERAL;
      const lines = scalar.source ? splitLines(scalar.source) : [];
      let chompStart = lines.length;
      for (let i = lines.length - 1; i >= 0; --i) {
        const content = lines[i][1];
        if (content === "" || content === "\r")
          chompStart = i;
        else
          break;
      }
      if (chompStart === 0) {
        const value2 = header.chomp === "+" && lines.length > 0 ? "\n".repeat(Math.max(1, lines.length - 1)) : "";
        let end2 = start + header.length;
        if (scalar.source)
          end2 += scalar.source.length;
        return { value: value2, type, comment: header.comment, range: [start, end2, end2] };
      }
      let trimIndent = scalar.indent + header.indent;
      let offset = scalar.offset + header.length;
      let contentStart = 0;
      for (let i = 0; i < chompStart; ++i) {
        const [indent, content] = lines[i];
        if (content === "" || content === "\r") {
          if (header.indent === 0 && indent.length > trimIndent)
            trimIndent = indent.length;
        } else {
          if (indent.length < trimIndent) {
            const message = "Block scalars with more-indented leading empty lines must use an explicit indentation indicator";
            onError(offset + indent.length, "MISSING_CHAR", message);
          }
          if (header.indent === 0)
            trimIndent = indent.length;
          contentStart = i;
          if (trimIndent === 0 && !ctx2.atRoot) {
            const message = "Block scalar values in collections must be indented";
            onError(offset, "BAD_INDENT", message);
          }
          break;
        }
        offset += indent.length + content.length + 1;
      }
      for (let i = lines.length - 1; i >= chompStart; --i) {
        if (lines[i][0].length > trimIndent)
          chompStart = i + 1;
      }
      let value = "";
      let sep = "";
      let prevMoreIndented = false;
      for (let i = 0; i < contentStart; ++i)
        value += lines[i][0].slice(trimIndent) + "\n";
      for (let i = contentStart; i < chompStart; ++i) {
        let [indent, content] = lines[i];
        offset += indent.length + content.length + 1;
        const crlf = content[content.length - 1] === "\r";
        if (crlf)
          content = content.slice(0, -1);
        if (content && indent.length < trimIndent) {
          const src = header.indent ? "explicit indentation indicator" : "first line";
          const message = `Block scalar lines must not be less indented than their ${src}`;
          onError(offset - content.length - (crlf ? 2 : 1), "BAD_INDENT", message);
          indent = "";
        }
        if (type === Scalar.Scalar.BLOCK_LITERAL) {
          value += sep + indent.slice(trimIndent) + content;
          sep = "\n";
        } else if (indent.length > trimIndent || content[0] === "	") {
          if (sep === " ")
            sep = "\n";
          else if (!prevMoreIndented && sep === "\n")
            sep = "\n\n";
          value += sep + indent.slice(trimIndent) + content;
          sep = "\n";
          prevMoreIndented = true;
        } else if (content === "") {
          if (sep === "\n")
            value += "\n";
          else
            sep = "\n";
        } else {
          value += sep + content;
          sep = " ";
          prevMoreIndented = false;
        }
      }
      switch (header.chomp) {
        case "-":
          break;
        case "+":
          for (let i = chompStart; i < lines.length; ++i)
            value += "\n" + lines[i][0].slice(trimIndent);
          if (value[value.length - 1] !== "\n")
            value += "\n";
          break;
        default:
          value += "\n";
      }
      const end = start + header.length + scalar.source.length;
      return { value, type, comment: header.comment, range: [start, end, end] };
    }
    function parseBlockScalarHeader({ offset, props }, strict, onError) {
      if (props[0].type !== "block-scalar-header") {
        onError(props[0], "IMPOSSIBLE", "Block scalar header not found");
        return null;
      }
      const { source } = props[0];
      const mode = source[0];
      let indent = 0;
      let chomp = "";
      let error = -1;
      for (let i = 1; i < source.length; ++i) {
        const ch = source[i];
        if (!chomp && (ch === "-" || ch === "+"))
          chomp = ch;
        else {
          const n = Number(ch);
          if (!indent && n)
            indent = n;
          else if (error === -1)
            error = offset + i;
        }
      }
      if (error !== -1)
        onError(error, "UNEXPECTED_TOKEN", `Block scalar header includes extra characters: ${source}`);
      let hasSpace = false;
      let comment = "";
      let length = source.length;
      for (let i = 1; i < props.length; ++i) {
        const token = props[i];
        switch (token.type) {
          case "space":
            hasSpace = true;
          // fallthrough
          case "newline":
            length += token.source.length;
            break;
          case "comment":
            if (strict && !hasSpace) {
              const message = "Comments must be separated from other tokens by white space characters";
              onError(token, "MISSING_CHAR", message);
            }
            length += token.source.length;
            comment = token.source.substring(1);
            break;
          case "error":
            onError(token, "UNEXPECTED_TOKEN", token.message);
            length += token.source.length;
            break;
          /* istanbul ignore next should not happen */
          default: {
            const message = `Unexpected token in block scalar header: ${token.type}`;
            onError(token, "UNEXPECTED_TOKEN", message);
            const ts = token.source;
            if (ts && typeof ts === "string")
              length += ts.length;
          }
        }
      }
      return { mode, indent, chomp, comment, length };
    }
    function splitLines(source) {
      const split = source.split(/\n( *)/);
      const first = split[0];
      const m = first.match(/^( *)/);
      const line0 = m?.[1] ? [m[1], first.slice(m[1].length)] : ["", first];
      const lines = [line0];
      for (let i = 1; i < split.length; i += 2)
        lines.push([split[i], split[i + 1]]);
      return lines;
    }
    exports2.resolveBlockScalar = resolveBlockScalar;
  }
});

// node_modules/yaml/dist/compose/resolve-flow-scalar.js
var require_resolve_flow_scalar = __commonJS({
  "node_modules/yaml/dist/compose/resolve-flow-scalar.js"(exports2) {
    "use strict";
    var Scalar = require_Scalar();
    var resolveEnd = require_resolve_end();
    function resolveFlowScalar(scalar, strict, onError) {
      const { offset, type, source, end } = scalar;
      let _type;
      let value;
      const _onError = (rel, code, msg) => onError(offset + rel, code, msg);
      switch (type) {
        case "scalar":
          _type = Scalar.Scalar.PLAIN;
          value = plainValue(source, _onError);
          break;
        case "single-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_SINGLE;
          value = singleQuotedValue(source, _onError);
          break;
        case "double-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_DOUBLE;
          value = doubleQuotedValue(source, _onError);
          break;
        /* istanbul ignore next should not happen */
        default:
          onError(scalar, "UNEXPECTED_TOKEN", `Expected a flow scalar value, but found: ${type}`);
          return {
            value: "",
            type: null,
            comment: "",
            range: [offset, offset + source.length, offset + source.length]
          };
      }
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, strict, onError);
      return {
        value,
        type: _type,
        comment: re.comment,
        range: [offset, valueEnd, re.offset]
      };
    }
    function plainValue(source, onError) {
      let badChar = "";
      switch (source[0]) {
        /* istanbul ignore next should not happen */
        case "	":
          badChar = "a tab character";
          break;
        case ",":
          badChar = "flow indicator character ,";
          break;
        case "%":
          badChar = "directive indicator character %";
          break;
        case "|":
        case ">": {
          badChar = `block scalar indicator ${source[0]}`;
          break;
        }
        case "@":
        case "`": {
          badChar = `reserved character ${source[0]}`;
          break;
        }
      }
      if (badChar)
        onError(0, "BAD_SCALAR_START", `Plain value cannot start with ${badChar}`);
      return unfoldLines(source);
    }
    function singleQuotedValue(source, onError) {
      if (source[source.length - 1] !== "'" || source.length === 1)
        onError(source.length, "MISSING_CHAR", "Missing closing 'quote");
      return unfoldLines(source.slice(1, -1)).replace(/''/g, "'");
    }
    function unfoldLines(source) {
      const line = /(.*?)\r?\n/sy;
      let match2 = line.exec(source);
      if (!match2)
        return source;
      let trimEnd, trimBoth;
      try {
        trimEnd = new RegExp("(?<![ 	])[ 	]+$");
        trimBoth = new RegExp("^[ 	]+|(?<![ 	])[ 	]+$", "g");
      } catch {
        trimEnd = /[ \t]+$/;
        trimBoth = /^[ \t]+|[ \t]+$/g;
      }
      let res = match2[1].replace(trimEnd, "");
      let sep = " ";
      let pos = line.lastIndex;
      while (match2 = line.exec(source)) {
        const lm = match2[1].replace(trimBoth, "");
        if (lm === "") {
          if (sep === "\n")
            res += sep;
          else
            sep = "\n";
        } else {
          res += sep + lm;
          sep = " ";
        }
        pos = line.lastIndex;
      }
      const last = /[ \t]*(.*)/sy;
      last.lastIndex = pos;
      match2 = last.exec(source);
      return res + sep + (match2?.[1] ?? "");
    }
    function doubleQuotedValue(source, onError) {
      let res = "";
      for (let i = 1; i < source.length - 1; ++i) {
        const ch = source[i];
        if (ch === "\r" && source[i + 1] === "\n")
          continue;
        if (ch === "\n") {
          const { fold, offset } = foldNewline(source, i);
          res += fold;
          i = offset;
        } else if (ch === "\\") {
          let next = source[++i];
          const cc = escapeCodes[next];
          if (cc)
            res += cc;
          else if (next === "\n") {
            next = source[i + 1];
            while (next === " " || next === "	")
              next = source[++i + 1];
          } else if (next === "\r" && source[i + 1] === "\n") {
            next = source[++i + 1];
            while (next === " " || next === "	")
              next = source[++i + 1];
          } else if (next === "x" || next === "u" || next === "U") {
            const length = next === "x" ? 2 : next === "u" ? 4 : 8;
            res += parseCharCode(source, i + 1, length, onError);
            i += length;
          } else {
            const raw2 = source.substr(i - 1, 2);
            onError(i - 1, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw2}`);
            res += raw2;
          }
        } else if (ch === " " || ch === "	") {
          const wsStart = i;
          let next = source[i + 1];
          while (next === " " || next === "	")
            next = source[++i + 1];
          if (next !== "\n" && !(next === "\r" && source[i + 2] === "\n"))
            res += i > wsStart ? source.slice(wsStart, i + 1) : ch;
        } else {
          res += ch;
        }
      }
      if (source[source.length - 1] !== '"' || source.length === 1)
        onError(source.length, "MISSING_CHAR", 'Missing closing "quote');
      return res;
    }
    function foldNewline(source, offset) {
      let fold = "";
      let ch = source[offset + 1];
      while (ch === " " || ch === "	" || ch === "\n" || ch === "\r") {
        if (ch === "\r" && source[offset + 2] !== "\n")
          break;
        if (ch === "\n")
          fold += "\n";
        offset += 1;
        ch = source[offset + 1];
      }
      if (!fold)
        fold = " ";
      return { fold, offset };
    }
    var escapeCodes = {
      "0": "\0",
      // null character
      a: "\x07",
      // bell character
      b: "\b",
      // backspace
      e: "\x1B",
      // escape character
      f: "\f",
      // form feed
      n: "\n",
      // line feed
      r: "\r",
      // carriage return
      t: "	",
      // horizontal tab
      v: "\v",
      // vertical tab
      N: "\x85",
      // Unicode next line
      _: "\xA0",
      // Unicode non-breaking space
      L: "\u2028",
      // Unicode line separator
      P: "\u2029",
      // Unicode paragraph separator
      " ": " ",
      '"': '"',
      "/": "/",
      "\\": "\\",
      "	": "	"
    };
    function parseCharCode(source, offset, length, onError) {
      const cc = source.substr(offset, length);
      const ok = cc.length === length && /^[0-9a-fA-F]+$/.test(cc);
      const code = ok ? parseInt(cc, 16) : NaN;
      try {
        return String.fromCodePoint(code);
      } catch {
        const raw2 = source.substr(offset - 2, length + 2);
        onError(offset - 2, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw2}`);
        return raw2;
      }
    }
    exports2.resolveFlowScalar = resolveFlowScalar;
  }
});

// node_modules/yaml/dist/compose/compose-scalar.js
var require_compose_scalar = __commonJS({
  "node_modules/yaml/dist/compose/compose-scalar.js"(exports2) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    function composeScalar(ctx2, token, tagToken, onError) {
      const { value, type, comment, range } = token.type === "block-scalar" ? resolveBlockScalar.resolveBlockScalar(ctx2, token, onError) : resolveFlowScalar.resolveFlowScalar(token, ctx2.options.strict, onError);
      const tagName = tagToken ? ctx2.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg)) : null;
      let tag;
      if (ctx2.options.stringKeys && ctx2.atKey) {
        tag = ctx2.schema[identity.SCALAR];
      } else if (tagName)
        tag = findScalarTagByName(ctx2.schema, value, tagName, tagToken, onError);
      else if (token.type === "scalar")
        tag = findScalarTagByTest(ctx2, value, token, onError);
      else
        tag = ctx2.schema[identity.SCALAR];
      let scalar;
      try {
        const res = tag.resolve(value, (msg) => onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg), ctx2.options);
        scalar = identity.isScalar(res) ? res : new Scalar.Scalar(res);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg);
        scalar = new Scalar.Scalar(value);
      }
      scalar.range = range;
      scalar.source = value;
      if (type)
        scalar.type = type;
      if (tagName)
        scalar.tag = tagName;
      if (tag.format)
        scalar.format = tag.format;
      if (comment)
        scalar.comment = comment;
      return scalar;
    }
    function findScalarTagByName(schema, value, tagName, tagToken, onError) {
      if (tagName === "!")
        return schema[identity.SCALAR];
      const matchWithTest = [];
      for (const tag of schema.tags) {
        if (!tag.collection && tag.tag === tagName) {
          if (tag.default && tag.test)
            matchWithTest.push(tag);
          else
            return tag;
        }
      }
      for (const tag of matchWithTest)
        if (tag.test?.test(value))
          return tag;
      const kt = schema.knownTags[tagName];
      if (kt && !kt.collection) {
        schema.tags.push(Object.assign({}, kt, { default: false, test: void 0 }));
        return kt;
      }
      onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, tagName !== "tag:yaml.org,2002:str");
      return schema[identity.SCALAR];
    }
    function findScalarTagByTest({ atKey, directives, schema }, value, token, onError) {
      const tag = schema.tags.find((tag2) => (tag2.default === true || atKey && tag2.default === "key") && tag2.test?.test(value)) || schema[identity.SCALAR];
      if (schema.compat) {
        const compat = schema.compat.find((tag2) => tag2.default && tag2.test?.test(value)) ?? schema[identity.SCALAR];
        if (tag.tag !== compat.tag) {
          const ts = directives.tagString(tag.tag);
          const cs = directives.tagString(compat.tag);
          const msg = `Value may be parsed as either ${ts} or ${cs}`;
          onError(token, "TAG_RESOLVE_FAILED", msg, true);
        }
      }
      return tag;
    }
    exports2.composeScalar = composeScalar;
  }
});

// node_modules/yaml/dist/compose/util-empty-scalar-position.js
var require_util_empty_scalar_position = __commonJS({
  "node_modules/yaml/dist/compose/util-empty-scalar-position.js"(exports2) {
    "use strict";
    function emptyScalarPosition(offset, before, pos) {
      if (before) {
        pos ?? (pos = before.length);
        for (let i = pos - 1; i >= 0; --i) {
          let st = before[i];
          switch (st.type) {
            case "space":
            case "comment":
            case "newline":
              offset -= st.source.length;
              continue;
          }
          st = before[++i];
          while (st?.type === "space") {
            offset += st.source.length;
            st = before[++i];
          }
          break;
        }
      }
      return offset;
    }
    exports2.emptyScalarPosition = emptyScalarPosition;
  }
});

// node_modules/yaml/dist/compose/compose-node.js
var require_compose_node = __commonJS({
  "node_modules/yaml/dist/compose/compose-node.js"(exports2) {
    "use strict";
    var Alias = require_Alias();
    var identity = require_identity();
    var composeCollection = require_compose_collection();
    var composeScalar = require_compose_scalar();
    var resolveEnd = require_resolve_end();
    var utilEmptyScalarPosition = require_util_empty_scalar_position();
    var CN = { composeNode, composeEmptyNode };
    function composeNode(ctx2, token, props, onError) {
      const atKey = ctx2.atKey;
      const { spaceBefore, comment, anchor, tag } = props;
      let node;
      let isSrcToken = true;
      switch (token.type) {
        case "alias":
          node = composeAlias(ctx2, token, onError);
          if (anchor || tag)
            onError(token, "ALIAS_PROPS", "An alias node must not specify any properties");
          break;
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "block-scalar":
          node = composeScalar.composeScalar(ctx2, token, tag, onError);
          if (anchor)
            node.anchor = anchor.source.substring(1);
          break;
        case "block-map":
        case "block-seq":
        case "flow-collection":
          try {
            node = composeCollection.composeCollection(CN, ctx2, token, props, onError);
            if (anchor)
              node.anchor = anchor.source.substring(1);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            onError(token, "RESOURCE_EXHAUSTION", message);
          }
          break;
        default: {
          const message = token.type === "error" ? token.message : `Unsupported token (type: ${token.type})`;
          onError(token, "UNEXPECTED_TOKEN", message);
          isSrcToken = false;
        }
      }
      node ?? (node = composeEmptyNode(ctx2, token.offset, void 0, null, props, onError));
      if (anchor && node.anchor === "")
        onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      if (atKey && ctx2.options.stringKeys && (!identity.isScalar(node) || typeof node.value !== "string" || node.tag && node.tag !== "tag:yaml.org,2002:str")) {
        const msg = "With stringKeys, all keys must be strings";
        onError(tag ?? token, "NON_STRING_KEY", msg);
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        if (token.type === "scalar" && token.source === "")
          node.comment = comment;
        else
          node.commentBefore = comment;
      }
      if (ctx2.options.keepSourceTokens && isSrcToken)
        node.srcToken = token;
      return node;
    }
    function composeEmptyNode(ctx2, offset, before, pos, { spaceBefore, comment, anchor, tag, end }, onError) {
      const token = {
        type: "scalar",
        offset: utilEmptyScalarPosition.emptyScalarPosition(offset, before, pos),
        indent: -1,
        source: ""
      };
      const node = composeScalar.composeScalar(ctx2, token, tag, onError);
      if (anchor) {
        node.anchor = anchor.source.substring(1);
        if (node.anchor === "")
          onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        node.comment = comment;
        node.range[2] = end;
      }
      return node;
    }
    function composeAlias({ options }, { offset, source, end }, onError) {
      const alias = new Alias.Alias(source.substring(1));
      if (alias.source === "")
        onError(offset, "BAD_ALIAS", "Alias cannot be an empty string");
      if (alias.source.endsWith(":"))
        onError(offset + source.length - 1, "BAD_ALIAS", "Alias ending in : is ambiguous", true);
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, options.strict, onError);
      alias.range = [offset, valueEnd, re.offset];
      if (re.comment)
        alias.comment = re.comment;
      return alias;
    }
    exports2.composeEmptyNode = composeEmptyNode;
    exports2.composeNode = composeNode;
  }
});

// node_modules/yaml/dist/compose/compose-doc.js
var require_compose_doc = __commonJS({
  "node_modules/yaml/dist/compose/compose-doc.js"(exports2) {
    "use strict";
    var Document = require_Document();
    var composeNode = require_compose_node();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    function composeDoc(options, directives, { offset, start, value, end }, onError) {
      const opts = Object.assign({ _directives: directives }, options);
      const doc = new Document.Document(void 0, opts);
      const ctx2 = {
        atKey: false,
        atRoot: true,
        directives: doc.directives,
        options: doc.options,
        schema: doc.schema
      };
      const props = resolveProps.resolveProps(start, {
        indicator: "doc-start",
        next: value ?? end?.[0],
        offset,
        onError,
        parentIndent: 0,
        startOnNewline: true
      });
      if (props.found) {
        doc.directives.docStart = true;
        if (value && (value.type === "block-map" || value.type === "block-seq") && !props.hasNewline)
          onError(props.end, "MISSING_CHAR", "Block collection cannot start on same line with directives-end marker");
      }
      doc.contents = value ? composeNode.composeNode(ctx2, value, props, onError) : composeNode.composeEmptyNode(ctx2, props.end, start, null, props, onError);
      const contentEnd = doc.contents.range[2];
      const re = resolveEnd.resolveEnd(end, contentEnd, false, onError);
      if (re.comment)
        doc.comment = re.comment;
      doc.range = [offset, contentEnd, re.offset];
      return doc;
    }
    exports2.composeDoc = composeDoc;
  }
});

// node_modules/yaml/dist/compose/composer.js
var require_composer = __commonJS({
  "node_modules/yaml/dist/compose/composer.js"(exports2) {
    "use strict";
    var node_process = require("process");
    var directives = require_directives();
    var Document = require_Document();
    var errors = require_errors();
    var identity = require_identity();
    var composeDoc = require_compose_doc();
    var resolveEnd = require_resolve_end();
    function getErrorPos(src) {
      if (typeof src === "number")
        return [src, src + 1];
      if (Array.isArray(src))
        return src.length === 2 ? src : [src[0], src[1]];
      const { offset, source } = src;
      return [offset, offset + (typeof source === "string" ? source.length : 1)];
    }
    function parsePrelude(prelude) {
      let comment = "";
      let atComment = false;
      let afterEmptyLine = false;
      for (let i = 0; i < prelude.length; ++i) {
        const source = prelude[i];
        switch (source[0]) {
          case "#":
            comment += (comment === "" ? "" : afterEmptyLine ? "\n\n" : "\n") + (source.substring(1) || " ");
            atComment = true;
            afterEmptyLine = false;
            break;
          case "%":
            if (prelude[i + 1]?.[0] !== "#")
              i += 1;
            atComment = false;
            break;
          default:
            if (!atComment)
              afterEmptyLine = true;
            atComment = false;
        }
      }
      return { comment, afterEmptyLine };
    }
    var Composer = class {
      constructor(options = {}) {
        this.doc = null;
        this.atDirectives = false;
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
        this.onError = (source, code, message, warning) => {
          const pos = getErrorPos(source);
          if (warning)
            this.warnings.push(new errors.YAMLWarning(pos, code, message));
          else
            this.errors.push(new errors.YAMLParseError(pos, code, message));
        };
        this.directives = new directives.Directives({ version: options.version || "1.2" });
        this.options = options;
      }
      decorate(doc, afterDoc) {
        const { comment, afterEmptyLine } = parsePrelude(this.prelude);
        if (comment) {
          const dc = doc.contents;
          if (afterDoc) {
            doc.comment = doc.comment ? `${doc.comment}
${comment}` : comment;
          } else if (afterEmptyLine || doc.directives.docStart || !dc) {
            doc.commentBefore = comment;
          } else if (identity.isCollection(dc) && !dc.flow && dc.items.length > 0) {
            let it = dc.items[0];
            if (identity.isPair(it))
              it = it.key;
            const cb = it.commentBefore;
            it.commentBefore = cb ? `${comment}
${cb}` : comment;
          } else {
            const cb = dc.commentBefore;
            dc.commentBefore = cb ? `${comment}
${cb}` : comment;
          }
        }
        if (afterDoc) {
          for (let i = 0; i < this.errors.length; ++i)
            doc.errors.push(this.errors[i]);
          for (let i = 0; i < this.warnings.length; ++i)
            doc.warnings.push(this.warnings[i]);
        } else {
          doc.errors = this.errors;
          doc.warnings = this.warnings;
        }
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
      }
      /**
       * Current stream status information.
       *
       * Mostly useful at the end of input for an empty stream.
       */
      streamInfo() {
        return {
          comment: parsePrelude(this.prelude).comment,
          directives: this.directives,
          errors: this.errors,
          warnings: this.warnings
        };
      }
      /**
       * Compose tokens into documents.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *compose(tokens, forceDoc = false, endOffset = -1) {
        for (const token of tokens)
          yield* this.next(token);
        yield* this.end(forceDoc, endOffset);
      }
      /** Advance the composer by one CST token. */
      *next(token) {
        if (node_process.env.LOG_STREAM)
          console.dir(token, { depth: null });
        switch (token.type) {
          case "directive":
            this.directives.add(token.source, (offset, message, warning) => {
              const pos = getErrorPos(token);
              pos[0] += offset;
              this.onError(pos, "BAD_DIRECTIVE", message, warning);
            });
            this.prelude.push(token.source);
            this.atDirectives = true;
            break;
          case "document": {
            const doc = composeDoc.composeDoc(this.options, this.directives, token, this.onError);
            if (this.atDirectives && !doc.directives.docStart)
              this.onError(token, "MISSING_CHAR", "Missing directives-end/doc-start indicator line");
            this.decorate(doc, false);
            if (this.doc)
              yield this.doc;
            this.doc = doc;
            this.atDirectives = false;
            break;
          }
          case "byte-order-mark":
          case "space":
            break;
          case "comment":
          case "newline":
            this.prelude.push(token.source);
            break;
          case "error": {
            const msg = token.source ? `${token.message}: ${JSON.stringify(token.source)}` : token.message;
            const error = new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg);
            if (this.atDirectives || !this.doc)
              this.errors.push(error);
            else
              this.doc.errors.push(error);
            break;
          }
          case "doc-end": {
            if (!this.doc) {
              const msg = "Unexpected doc-end without preceding document";
              this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg));
              break;
            }
            this.doc.directives.docEnd = true;
            const end = resolveEnd.resolveEnd(token.end, token.offset + token.source.length, this.doc.options.strict, this.onError);
            this.decorate(this.doc, true);
            if (end.comment) {
              const dc = this.doc.comment;
              this.doc.comment = dc ? `${dc}
${end.comment}` : end.comment;
            }
            this.doc.range[2] = end.offset;
            break;
          }
          default:
            this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", `Unsupported token ${token.type}`));
        }
      }
      /**
       * Call at end of input to yield any remaining document.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *end(forceDoc = false, endOffset = -1) {
        if (this.doc) {
          this.decorate(this.doc, true);
          yield this.doc;
          this.doc = null;
        } else if (forceDoc) {
          const opts = Object.assign({ _directives: this.directives }, this.options);
          const doc = new Document.Document(void 0, opts);
          if (this.atDirectives)
            this.onError(endOffset, "MISSING_CHAR", "Missing directives-end indicator line");
          doc.range = [0, endOffset, endOffset];
          this.decorate(doc, false);
          yield doc;
        }
      }
    };
    exports2.Composer = Composer;
  }
});

// node_modules/yaml/dist/parse/cst-scalar.js
var require_cst_scalar = __commonJS({
  "node_modules/yaml/dist/parse/cst-scalar.js"(exports2) {
    "use strict";
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    var errors = require_errors();
    var stringifyString = require_stringifyString();
    function resolveAsScalar(token, strict = true, onError) {
      if (token) {
        const _onError = (pos, code, message) => {
          const offset = typeof pos === "number" ? pos : Array.isArray(pos) ? pos[0] : pos.offset;
          if (onError)
            onError(offset, code, message);
          else
            throw new errors.YAMLParseError([offset, offset + 1], code, message);
        };
        switch (token.type) {
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return resolveFlowScalar.resolveFlowScalar(token, strict, _onError);
          case "block-scalar":
            return resolveBlockScalar.resolveBlockScalar({ options: { strict } }, token, _onError);
        }
      }
      return null;
    }
    function createScalarToken(value, context) {
      const { implicitKey = false, indent, inFlow = false, offset = -1, type = "PLAIN" } = context;
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey,
        indent: indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      const end = context.end ?? [
        { type: "newline", offset: -1, indent, source: "\n" }
      ];
      switch (source[0]) {
        case "|":
        case ">": {
          const he = source.indexOf("\n");
          const head = source.substring(0, he);
          const body = source.substring(he + 1) + "\n";
          const props = [
            { type: "block-scalar-header", offset, indent, source: head }
          ];
          if (!addEndtoBlockProps(props, end))
            props.push({ type: "newline", offset: -1, indent, source: "\n" });
          return { type: "block-scalar", offset, indent, props, source: body };
        }
        case '"':
          return { type: "double-quoted-scalar", offset, indent, source, end };
        case "'":
          return { type: "single-quoted-scalar", offset, indent, source, end };
        default:
          return { type: "scalar", offset, indent, source, end };
      }
    }
    function setScalarValue(token, value, context = {}) {
      let { afterKey = false, implicitKey = false, inFlow = false, type } = context;
      let indent = "indent" in token ? token.indent : null;
      if (afterKey && typeof indent === "number")
        indent += 2;
      if (!type)
        switch (token.type) {
          case "single-quoted-scalar":
            type = "QUOTE_SINGLE";
            break;
          case "double-quoted-scalar":
            type = "QUOTE_DOUBLE";
            break;
          case "block-scalar": {
            const header = token.props[0];
            if (header.type !== "block-scalar-header")
              throw new Error("Invalid block scalar header");
            type = header.source[0] === ">" ? "BLOCK_FOLDED" : "BLOCK_LITERAL";
            break;
          }
          default:
            type = "PLAIN";
        }
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey: implicitKey || indent === null,
        indent: indent !== null && indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      switch (source[0]) {
        case "|":
        case ">":
          setBlockScalarValue(token, source);
          break;
        case '"':
          setFlowScalarValue(token, source, "double-quoted-scalar");
          break;
        case "'":
          setFlowScalarValue(token, source, "single-quoted-scalar");
          break;
        default:
          setFlowScalarValue(token, source, "scalar");
      }
    }
    function setBlockScalarValue(token, source) {
      const he = source.indexOf("\n");
      const head = source.substring(0, he);
      const body = source.substring(he + 1) + "\n";
      if (token.type === "block-scalar") {
        const header = token.props[0];
        if (header.type !== "block-scalar-header")
          throw new Error("Invalid block scalar header");
        header.source = head;
        token.source = body;
      } else {
        const { offset } = token;
        const indent = "indent" in token ? token.indent : -1;
        const props = [
          { type: "block-scalar-header", offset, indent, source: head }
        ];
        if (!addEndtoBlockProps(props, "end" in token ? token.end : void 0))
          props.push({ type: "newline", offset: -1, indent, source: "\n" });
        for (const key of Object.keys(token))
          if (key !== "type" && key !== "offset")
            delete token[key];
        Object.assign(token, { type: "block-scalar", indent, props, source: body });
      }
    }
    function addEndtoBlockProps(props, end) {
      if (end)
        for (const st of end)
          switch (st.type) {
            case "space":
            case "comment":
              props.push(st);
              break;
            case "newline":
              props.push(st);
              return true;
          }
      return false;
    }
    function setFlowScalarValue(token, source, type) {
      switch (token.type) {
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          token.type = type;
          token.source = source;
          break;
        case "block-scalar": {
          const end = token.props.slice(1);
          let oa = source.length;
          if (token.props[0].type === "block-scalar-header")
            oa -= token.props[0].source.length;
          for (const tok of end)
            tok.offset += oa;
          delete token.props;
          Object.assign(token, { type, source, end });
          break;
        }
        case "block-map":
        case "block-seq": {
          const offset = token.offset + source.length;
          const nl = { type: "newline", offset, indent: token.indent, source: "\n" };
          delete token.items;
          Object.assign(token, { type, source, end: [nl] });
          break;
        }
        default: {
          const indent = "indent" in token ? token.indent : -1;
          const end = "end" in token && Array.isArray(token.end) ? token.end.filter((st) => st.type === "space" || st.type === "comment" || st.type === "newline") : [];
          for (const key of Object.keys(token))
            if (key !== "type" && key !== "offset")
              delete token[key];
          Object.assign(token, { type, indent, source, end });
        }
      }
    }
    exports2.createScalarToken = createScalarToken;
    exports2.resolveAsScalar = resolveAsScalar;
    exports2.setScalarValue = setScalarValue;
  }
});

// node_modules/yaml/dist/parse/cst-stringify.js
var require_cst_stringify = __commonJS({
  "node_modules/yaml/dist/parse/cst-stringify.js"(exports2) {
    "use strict";
    var stringify = (cst) => "type" in cst ? stringifyToken(cst) : stringifyItem(cst);
    function stringifyToken(token) {
      switch (token.type) {
        case "block-scalar": {
          let res = "";
          for (const tok of token.props)
            res += stringifyToken(tok);
          return res + token.source;
        }
        case "block-map":
        case "block-seq": {
          let res = "";
          for (const item of token.items)
            res += stringifyItem(item);
          return res;
        }
        case "flow-collection": {
          let res = token.start.source;
          for (const item of token.items)
            res += stringifyItem(item);
          for (const st of token.end)
            res += st.source;
          return res;
        }
        case "document": {
          let res = stringifyItem(token);
          if (token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
        default: {
          let res = token.source;
          if ("end" in token && token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
      }
    }
    function stringifyItem({ start, key, sep, value }) {
      let res = "";
      for (const st of start)
        res += st.source;
      if (key)
        res += stringifyToken(key);
      if (sep)
        for (const st of sep)
          res += st.source;
      if (value)
        res += stringifyToken(value);
      return res;
    }
    exports2.stringify = stringify;
  }
});

// node_modules/yaml/dist/parse/cst-visit.js
var require_cst_visit = __commonJS({
  "node_modules/yaml/dist/parse/cst-visit.js"(exports2) {
    "use strict";
    var BREAK = /* @__PURE__ */ Symbol("break visit");
    var SKIP = /* @__PURE__ */ Symbol("skip children");
    var REMOVE = /* @__PURE__ */ Symbol("remove item");
    function visit(cst, visitor) {
      if ("type" in cst && cst.type === "document")
        cst = { start: cst.start, value: cst.value };
      _visit(Object.freeze([]), cst, visitor);
    }
    visit.BREAK = BREAK;
    visit.SKIP = SKIP;
    visit.REMOVE = REMOVE;
    visit.itemAtPath = (cst, path) => {
      let item = cst;
      for (const [field, index] of path) {
        const tok = item?.[field];
        if (tok && "items" in tok) {
          item = tok.items[index];
        } else
          return void 0;
      }
      return item;
    };
    visit.parentCollection = (cst, path) => {
      const parent = visit.itemAtPath(cst, path.slice(0, -1));
      const field = path[path.length - 1][0];
      const coll = parent?.[field];
      if (coll && "items" in coll)
        return coll;
      throw new Error("Parent collection not found");
    };
    function _visit(path, item, visitor) {
      let ctrl = visitor(item, path);
      if (typeof ctrl === "symbol")
        return ctrl;
      for (const field of ["key", "value"]) {
        const token = item[field];
        if (token && "items" in token) {
          for (let i = 0; i < token.items.length; ++i) {
            const ci = _visit(Object.freeze(path.concat([[field, i]])), token.items[i], visitor);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              token.items.splice(i, 1);
              i -= 1;
            }
          }
          if (typeof ctrl === "function" && field === "key")
            ctrl = ctrl(item, path);
        }
      }
      return typeof ctrl === "function" ? ctrl(item, path) : ctrl;
    }
    exports2.visit = visit;
  }
});

// node_modules/yaml/dist/parse/cst.js
var require_cst = __commonJS({
  "node_modules/yaml/dist/parse/cst.js"(exports2) {
    "use strict";
    var cstScalar = require_cst_scalar();
    var cstStringify = require_cst_stringify();
    var cstVisit = require_cst_visit();
    var BOM = "\uFEFF";
    var DOCUMENT = "";
    var FLOW_END = "";
    var SCALAR = "";
    var isCollection = (token) => !!token && "items" in token;
    var isScalar = (token) => !!token && (token.type === "scalar" || token.type === "single-quoted-scalar" || token.type === "double-quoted-scalar" || token.type === "block-scalar");
    function prettyToken(token) {
      switch (token) {
        case BOM:
          return "<BOM>";
        case DOCUMENT:
          return "<DOC>";
        case FLOW_END:
          return "<FLOW_END>";
        case SCALAR:
          return "<SCALAR>";
        default:
          return JSON.stringify(token);
      }
    }
    function tokenType(source) {
      switch (source) {
        case BOM:
          return "byte-order-mark";
        case DOCUMENT:
          return "doc-mode";
        case FLOW_END:
          return "flow-error-end";
        case SCALAR:
          return "scalar";
        case "---":
          return "doc-start";
        case "...":
          return "doc-end";
        case "":
        case "\n":
        case "\r\n":
          return "newline";
        case "-":
          return "seq-item-ind";
        case "?":
          return "explicit-key-ind";
        case ":":
          return "map-value-ind";
        case "{":
          return "flow-map-start";
        case "}":
          return "flow-map-end";
        case "[":
          return "flow-seq-start";
        case "]":
          return "flow-seq-end";
        case ",":
          return "comma";
      }
      switch (source[0]) {
        case " ":
        case "	":
          return "space";
        case "#":
          return "comment";
        case "%":
          return "directive-line";
        case "*":
          return "alias";
        case "&":
          return "anchor";
        case "!":
          return "tag";
        case "'":
          return "single-quoted-scalar";
        case '"':
          return "double-quoted-scalar";
        case "|":
        case ">":
          return "block-scalar-header";
      }
      return null;
    }
    exports2.createScalarToken = cstScalar.createScalarToken;
    exports2.resolveAsScalar = cstScalar.resolveAsScalar;
    exports2.setScalarValue = cstScalar.setScalarValue;
    exports2.stringify = cstStringify.stringify;
    exports2.visit = cstVisit.visit;
    exports2.BOM = BOM;
    exports2.DOCUMENT = DOCUMENT;
    exports2.FLOW_END = FLOW_END;
    exports2.SCALAR = SCALAR;
    exports2.isCollection = isCollection;
    exports2.isScalar = isScalar;
    exports2.prettyToken = prettyToken;
    exports2.tokenType = tokenType;
  }
});

// node_modules/yaml/dist/parse/lexer.js
var require_lexer = __commonJS({
  "node_modules/yaml/dist/parse/lexer.js"(exports2) {
    "use strict";
    var cst = require_cst();
    function isEmpty(ch) {
      switch (ch) {
        case void 0:
        case " ":
        case "\n":
        case "\r":
        case "	":
          return true;
        default:
          return false;
      }
    }
    var hexDigits = new Set("0123456789ABCDEFabcdef");
    var tagChars = new Set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-#;/?:@&=+$_.!~*'()");
    var flowIndicatorChars = new Set(",[]{}");
    var invalidAnchorChars = new Set(" ,[]{}\n\r	");
    var isNotAnchorChar = (ch) => !ch || invalidAnchorChars.has(ch);
    var Lexer = class {
      constructor() {
        this.atEnd = false;
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        this.buffer = "";
        this.flowKey = false;
        this.flowLevel = 0;
        this.indentNext = 0;
        this.indentValue = 0;
        this.lineEndPos = null;
        this.next = null;
        this.pos = 0;
      }
      /**
       * Generate YAML tokens from the `source` string. If `incomplete`,
       * a part of the last line may be left as a buffer for the next call.
       *
       * @returns A generator of lexical tokens
       */
      *lex(source, incomplete = false) {
        if (source) {
          if (typeof source !== "string")
            throw TypeError("source is not a string");
          this.buffer = this.buffer ? this.buffer + source : source;
          this.lineEndPos = null;
        }
        this.atEnd = !incomplete;
        let next = this.next ?? "stream";
        while (next && (incomplete || this.hasChars(1)))
          next = yield* this.parseNext(next);
      }
      atLineEnd() {
        let i = this.pos;
        let ch = this.buffer[i];
        while (ch === " " || ch === "	")
          ch = this.buffer[++i];
        if (!ch || ch === "#" || ch === "\n")
          return true;
        if (ch === "\r")
          return this.buffer[i + 1] === "\n";
        return false;
      }
      charAt(n) {
        return this.buffer[this.pos + n];
      }
      continueScalar(offset) {
        let ch = this.buffer[offset];
        if (this.indentNext > 0) {
          let indent = 0;
          while (ch === " ")
            ch = this.buffer[++indent + offset];
          if (ch === "\r") {
            const next = this.buffer[indent + offset + 1];
            if (next === "\n" || !next && !this.atEnd)
              return offset + indent + 1;
          }
          return ch === "\n" || indent >= this.indentNext || !ch && !this.atEnd ? offset + indent : -1;
        }
        if (ch === "-" || ch === ".") {
          const dt = this.buffer.substr(offset, 3);
          if ((dt === "---" || dt === "...") && isEmpty(this.buffer[offset + 3]))
            return -1;
        }
        return offset;
      }
      getLine() {
        let end = this.lineEndPos;
        if (typeof end !== "number" || end !== -1 && end < this.pos) {
          end = this.buffer.indexOf("\n", this.pos);
          this.lineEndPos = end;
        }
        if (end === -1)
          return this.atEnd ? this.buffer.substring(this.pos) : null;
        if (this.buffer[end - 1] === "\r")
          end -= 1;
        return this.buffer.substring(this.pos, end);
      }
      hasChars(n) {
        return this.pos + n <= this.buffer.length;
      }
      setNext(state) {
        this.buffer = this.buffer.substring(this.pos);
        this.pos = 0;
        this.lineEndPos = null;
        this.next = state;
        return null;
      }
      peek(n) {
        return this.buffer.substr(this.pos, n);
      }
      *parseNext(next) {
        switch (next) {
          case "stream":
            return yield* this.parseStream();
          case "line-start":
            return yield* this.parseLineStart();
          case "block-start":
            return yield* this.parseBlockStart();
          case "doc":
            return yield* this.parseDocument();
          case "flow":
            return yield* this.parseFlowCollection();
          case "quoted-scalar":
            return yield* this.parseQuotedScalar();
          case "block-scalar":
            return yield* this.parseBlockScalar();
          case "plain-scalar":
            return yield* this.parsePlainScalar();
        }
      }
      *parseStream() {
        let line = this.getLine();
        if (line === null)
          return this.setNext("stream");
        if (line[0] === cst.BOM) {
          yield* this.pushCount(1);
          line = line.substring(1);
        }
        if (line[0] === "%") {
          let dirEnd = line.length;
          let cs = line.indexOf("#");
          while (cs !== -1) {
            const ch = line[cs - 1];
            if (ch === " " || ch === "	") {
              dirEnd = cs - 1;
              break;
            } else {
              cs = line.indexOf("#", cs + 1);
            }
          }
          while (true) {
            const ch = line[dirEnd - 1];
            if (ch === " " || ch === "	")
              dirEnd -= 1;
            else
              break;
          }
          const n = (yield* this.pushCount(dirEnd)) + (yield* this.pushSpaces(true));
          yield* this.pushCount(line.length - n);
          this.pushNewline();
          return "stream";
        }
        if (this.atLineEnd()) {
          const sp = yield* this.pushSpaces(true);
          yield* this.pushCount(line.length - sp);
          yield* this.pushNewline();
          return "stream";
        }
        yield cst.DOCUMENT;
        return yield* this.parseLineStart();
      }
      *parseLineStart() {
        const ch = this.charAt(0);
        if (!ch && !this.atEnd)
          return this.setNext("line-start");
        if (ch === "-" || ch === ".") {
          if (!this.atEnd && !this.hasChars(4))
            return this.setNext("line-start");
          const s = this.peek(3);
          if ((s === "---" || s === "...") && isEmpty(this.charAt(3))) {
            yield* this.pushCount(3);
            this.indentValue = 0;
            this.indentNext = 0;
            return s === "---" ? "doc" : "stream";
          }
        }
        this.indentValue = yield* this.pushSpaces(false);
        if (this.indentNext > this.indentValue && !isEmpty(this.charAt(1)))
          this.indentNext = this.indentValue;
        return yield* this.parseBlockStart();
      }
      *parseBlockStart() {
        const [ch0, ch1] = this.peek(2);
        if (!ch1 && !this.atEnd)
          return this.setNext("block-start");
        if ((ch0 === "-" || ch0 === "?" || ch0 === ":") && isEmpty(ch1)) {
          const n = (yield* this.pushCount(1)) + (yield* this.pushSpaces(true));
          this.indentNext = this.indentValue + 1;
          this.indentValue += n;
          return "block-start";
        }
        return "doc";
      }
      *parseDocument() {
        yield* this.pushSpaces(true);
        const line = this.getLine();
        if (line === null)
          return this.setNext("doc");
        let n = yield* this.pushIndicators();
        switch (line[n]) {
          case "#":
            yield* this.pushCount(line.length - n);
          // fallthrough
          case void 0:
            yield* this.pushNewline();
            return yield* this.parseLineStart();
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel = 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            return "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "doc";
          case '"':
          case "'":
            return yield* this.parseQuotedScalar();
          case "|":
          case ">":
            n += yield* this.parseBlockScalarHeader();
            n += yield* this.pushSpaces(true);
            yield* this.pushCount(line.length - n);
            yield* this.pushNewline();
            return yield* this.parseBlockScalar();
          default:
            return yield* this.parsePlainScalar();
        }
      }
      *parseFlowCollection() {
        let nl, sp;
        let indent = -1;
        do {
          nl = yield* this.pushNewline();
          if (nl > 0) {
            sp = yield* this.pushSpaces(false);
            this.indentValue = indent = sp;
          } else {
            sp = 0;
          }
          sp += yield* this.pushSpaces(true);
        } while (nl + sp > 0);
        const line = this.getLine();
        if (line === null)
          return this.setNext("flow");
        if (indent !== -1 && indent < this.indentNext && line[0] !== "#" || indent === 0 && (line.startsWith("---") || line.startsWith("...")) && isEmpty(line[3])) {
          const atFlowEndMarker = indent === this.indentNext - 1 && this.flowLevel === 1 && (line[0] === "]" || line[0] === "}");
          if (!atFlowEndMarker) {
            this.flowLevel = 0;
            yield cst.FLOW_END;
            return yield* this.parseLineStart();
          }
        }
        let n = 0;
        while (line[n] === ",") {
          n += yield* this.pushCount(1);
          n += yield* this.pushSpaces(true);
          this.flowKey = false;
        }
        n += yield* this.pushIndicators();
        switch (line[n]) {
          case void 0:
            return "flow";
          case "#":
            yield* this.pushCount(line.length - n);
            return "flow";
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel += 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            this.flowKey = true;
            this.flowLevel -= 1;
            return this.flowLevel ? "flow" : "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "flow";
          case '"':
          case "'":
            this.flowKey = true;
            return yield* this.parseQuotedScalar();
          case ":": {
            const next = this.charAt(1);
            if (this.flowKey || isEmpty(next) || next === ",") {
              this.flowKey = false;
              yield* this.pushCount(1);
              yield* this.pushSpaces(true);
              return "flow";
            }
          }
          // fallthrough
          default:
            this.flowKey = false;
            return yield* this.parsePlainScalar();
        }
      }
      *parseQuotedScalar() {
        const quote = this.charAt(0);
        let end = this.buffer.indexOf(quote, this.pos + 1);
        if (quote === "'") {
          while (end !== -1 && this.buffer[end + 1] === "'")
            end = this.buffer.indexOf("'", end + 2);
        } else {
          while (end !== -1) {
            let n = 0;
            while (this.buffer[end - 1 - n] === "\\")
              n += 1;
            if (n % 2 === 0)
              break;
            end = this.buffer.indexOf('"', end + 1);
          }
        }
        const qb = this.buffer.substring(0, end);
        let nl = qb.indexOf("\n", this.pos);
        if (nl !== -1) {
          while (nl !== -1) {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = qb.indexOf("\n", cs);
          }
          if (nl !== -1) {
            end = nl - (qb[nl - 1] === "\r" ? 2 : 1);
          }
        }
        if (end === -1) {
          if (!this.atEnd)
            return this.setNext("quoted-scalar");
          end = this.buffer.length;
        }
        yield* this.pushToIndex(end + 1, false);
        return this.flowLevel ? "flow" : "doc";
      }
      *parseBlockScalarHeader() {
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        let i = this.pos;
        while (true) {
          const ch = this.buffer[++i];
          if (ch === "+")
            this.blockScalarKeep = true;
          else if (ch > "0" && ch <= "9")
            this.blockScalarIndent = Number(ch) - 1;
          else if (ch !== "-")
            break;
        }
        return yield* this.pushUntil((ch) => isEmpty(ch) || ch === "#");
      }
      *parseBlockScalar() {
        let nl = this.pos - 1;
        let indent = 0;
        let ch;
        loop: for (let i2 = this.pos; ch = this.buffer[i2]; ++i2) {
          switch (ch) {
            case " ":
              indent += 1;
              break;
            case "\n":
              nl = i2;
              indent = 0;
              break;
            case "\r": {
              const next = this.buffer[i2 + 1];
              if (!next && !this.atEnd)
                return this.setNext("block-scalar");
              if (next === "\n")
                break;
            }
            // fallthrough
            default:
              break loop;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("block-scalar");
        if (indent >= this.indentNext) {
          if (this.blockScalarIndent === -1)
            this.indentNext = indent;
          else {
            this.indentNext = this.blockScalarIndent + (this.indentNext === 0 ? 1 : this.indentNext);
          }
          do {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = this.buffer.indexOf("\n", cs);
          } while (nl !== -1);
          if (nl === -1) {
            if (!this.atEnd)
              return this.setNext("block-scalar");
            nl = this.buffer.length;
          }
        }
        let i = nl + 1;
        ch = this.buffer[i];
        while (ch === " ")
          ch = this.buffer[++i];
        if (ch === "	") {
          while (ch === "	" || ch === " " || ch === "\r" || ch === "\n")
            ch = this.buffer[++i];
          nl = i - 1;
        } else if (!this.blockScalarKeep) {
          do {
            let i2 = nl - 1;
            let ch2 = this.buffer[i2];
            if (ch2 === "\r")
              ch2 = this.buffer[--i2];
            const lastChar = i2;
            while (ch2 === " ")
              ch2 = this.buffer[--i2];
            if (ch2 === "\n" && i2 >= this.pos && i2 + 1 + indent > lastChar)
              nl = i2;
            else
              break;
          } while (true);
        }
        yield cst.SCALAR;
        yield* this.pushToIndex(nl + 1, true);
        return yield* this.parseLineStart();
      }
      *parsePlainScalar() {
        const inFlow = this.flowLevel > 0;
        let end = this.pos - 1;
        let i = this.pos - 1;
        let ch;
        while (ch = this.buffer[++i]) {
          if (ch === ":") {
            const next = this.buffer[i + 1];
            if (isEmpty(next) || inFlow && flowIndicatorChars.has(next))
              break;
            end = i;
          } else if (isEmpty(ch)) {
            let next = this.buffer[i + 1];
            if (ch === "\r") {
              if (next === "\n") {
                i += 1;
                ch = "\n";
                next = this.buffer[i + 1];
              } else
                end = i;
            }
            if (next === "#" || inFlow && flowIndicatorChars.has(next))
              break;
            if (ch === "\n") {
              const cs = this.continueScalar(i + 1);
              if (cs === -1)
                break;
              i = Math.max(i, cs - 2);
            }
          } else {
            if (inFlow && flowIndicatorChars.has(ch))
              break;
            end = i;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("plain-scalar");
        yield cst.SCALAR;
        yield* this.pushToIndex(end + 1, true);
        return inFlow ? "flow" : "doc";
      }
      *pushCount(n) {
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos += n;
          return n;
        }
        return 0;
      }
      *pushToIndex(i, allowEmpty) {
        const s = this.buffer.slice(this.pos, i);
        if (s) {
          yield s;
          this.pos += s.length;
          return s.length;
        } else if (allowEmpty)
          yield "";
        return 0;
      }
      *pushIndicators() {
        let n = 0;
        loop: while (true) {
          switch (this.charAt(0)) {
            case "!":
              n += yield* this.pushTag();
              n += yield* this.pushSpaces(true);
              continue loop;
            case "&":
              n += yield* this.pushUntil(isNotAnchorChar);
              n += yield* this.pushSpaces(true);
              continue loop;
            case "-":
            // this is an error
            case "?":
            // this is an error outside flow collections
            case ":": {
              const inFlow = this.flowLevel > 0;
              const ch1 = this.charAt(1);
              if (isEmpty(ch1) || inFlow && flowIndicatorChars.has(ch1)) {
                if (!inFlow)
                  this.indentNext = this.indentValue + 1;
                else if (this.flowKey)
                  this.flowKey = false;
                n += yield* this.pushCount(1);
                n += yield* this.pushSpaces(true);
                continue loop;
              }
            }
          }
          break loop;
        }
        return n;
      }
      *pushTag() {
        if (this.charAt(1) === "<") {
          let i = this.pos + 2;
          let ch = this.buffer[i];
          while (!isEmpty(ch) && ch !== ">")
            ch = this.buffer[++i];
          return yield* this.pushToIndex(ch === ">" ? i + 1 : i, false);
        } else {
          let i = this.pos + 1;
          let ch = this.buffer[i];
          while (ch) {
            if (tagChars.has(ch))
              ch = this.buffer[++i];
            else if (ch === "%" && hexDigits.has(this.buffer[i + 1]) && hexDigits.has(this.buffer[i + 2])) {
              ch = this.buffer[i += 3];
            } else
              break;
          }
          return yield* this.pushToIndex(i, false);
        }
      }
      *pushNewline() {
        const ch = this.buffer[this.pos];
        if (ch === "\n")
          return yield* this.pushCount(1);
        else if (ch === "\r" && this.charAt(1) === "\n")
          return yield* this.pushCount(2);
        else
          return 0;
      }
      *pushSpaces(allowTabs) {
        let i = this.pos - 1;
        let ch;
        do {
          ch = this.buffer[++i];
        } while (ch === " " || allowTabs && ch === "	");
        const n = i - this.pos;
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos = i;
        }
        return n;
      }
      *pushUntil(test) {
        let i = this.pos;
        let ch = this.buffer[i];
        while (!test(ch))
          ch = this.buffer[++i];
        return yield* this.pushToIndex(i, false);
      }
    };
    exports2.Lexer = Lexer;
  }
});

// node_modules/yaml/dist/parse/line-counter.js
var require_line_counter = __commonJS({
  "node_modules/yaml/dist/parse/line-counter.js"(exports2) {
    "use strict";
    var LineCounter = class {
      constructor() {
        this.lineStarts = [];
        this.addNewLine = (offset) => this.lineStarts.push(offset);
        this.linePos = (offset) => {
          let low = 0;
          let high = this.lineStarts.length;
          while (low < high) {
            const mid = low + high >> 1;
            if (this.lineStarts[mid] < offset)
              low = mid + 1;
            else
              high = mid;
          }
          if (this.lineStarts[low] === offset)
            return { line: low + 1, col: 1 };
          if (low === 0)
            return { line: 0, col: offset };
          const start = this.lineStarts[low - 1];
          return { line: low, col: offset - start + 1 };
        };
      }
    };
    exports2.LineCounter = LineCounter;
  }
});

// node_modules/yaml/dist/parse/parser.js
var require_parser = __commonJS({
  "node_modules/yaml/dist/parse/parser.js"(exports2) {
    "use strict";
    var node_process = require("process");
    var cst = require_cst();
    var lexer = require_lexer();
    function includesToken(list, type) {
      for (let i = 0; i < list.length; ++i)
        if (list[i].type === type)
          return true;
      return false;
    }
    function findNonEmptyIndex(list) {
      for (let i = 0; i < list.length; ++i) {
        switch (list[i].type) {
          case "space":
          case "comment":
          case "newline":
            break;
          default:
            return i;
        }
      }
      return -1;
    }
    function isFlowToken(token) {
      switch (token?.type) {
        case "alias":
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "flow-collection":
          return true;
        default:
          return false;
      }
    }
    function getPrevProps(parent) {
      switch (parent.type) {
        case "document":
          return parent.start;
        case "block-map": {
          const it = parent.items[parent.items.length - 1];
          return it.sep ?? it.start;
        }
        case "block-seq":
          return parent.items[parent.items.length - 1].start;
        /* istanbul ignore next should not happen */
        default:
          return [];
      }
    }
    function getFirstKeyStartProps(prev) {
      if (prev.length === 0)
        return [];
      let i = prev.length;
      loop: while (--i >= 0) {
        switch (prev[i].type) {
          case "doc-start":
          case "explicit-key-ind":
          case "map-value-ind":
          case "seq-item-ind":
          case "newline":
            break loop;
        }
      }
      while (prev[++i]?.type === "space") {
      }
      return prev.splice(i, prev.length);
    }
    function arrayPushArray(target, source) {
      if (source.length < 1e5)
        Array.prototype.push.apply(target, source);
      else
        for (let i = 0; i < source.length; ++i)
          target.push(source[i]);
    }
    function fixFlowSeqItems(fc) {
      if (fc.start.type === "flow-seq-start") {
        for (const it of fc.items) {
          if (it.sep && !it.value && !includesToken(it.start, "explicit-key-ind") && !includesToken(it.sep, "map-value-ind")) {
            if (it.key)
              it.value = it.key;
            delete it.key;
            if (isFlowToken(it.value)) {
              if (it.value.end)
                arrayPushArray(it.value.end, it.sep);
              else
                it.value.end = it.sep;
            } else
              arrayPushArray(it.start, it.sep);
            delete it.sep;
          }
        }
      }
    }
    var Parser = class {
      /**
       * @param onNewLine - If defined, called separately with the start position of
       *   each new line (in `parse()`, including the start of input).
       */
      constructor(onNewLine) {
        this.atNewLine = true;
        this.atScalar = false;
        this.indent = 0;
        this.offset = 0;
        this.onKeyLine = false;
        this.stack = [];
        this.source = "";
        this.type = "";
        this.lexer = new lexer.Lexer();
        this.onNewLine = onNewLine;
      }
      /**
       * Parse `source` as a YAML stream.
       * If `incomplete`, a part of the last line may be left as a buffer for the next call.
       *
       * Errors are not thrown, but yielded as `{ type: 'error', message }` tokens.
       *
       * @returns A generator of tokens representing each directive, document, and other structure.
       */
      *parse(source, incomplete = false) {
        if (this.onNewLine && this.offset === 0)
          this.onNewLine(0);
        for (const lexeme of this.lexer.lex(source, incomplete))
          yield* this.next(lexeme);
        if (!incomplete)
          yield* this.end();
      }
      /**
       * Advance the parser by the `source` of one lexical token.
       */
      *next(source) {
        this.source = source;
        if (node_process.env.LOG_TOKENS)
          console.log("|", cst.prettyToken(source));
        if (this.atScalar) {
          this.atScalar = false;
          yield* this.step();
          this.offset += source.length;
          return;
        }
        const type = cst.tokenType(source);
        if (!type) {
          const message = `Not a YAML token: ${source}`;
          yield* this.pop({ type: "error", offset: this.offset, message, source });
          this.offset += source.length;
        } else if (type === "scalar") {
          this.atNewLine = false;
          this.atScalar = true;
          this.type = "scalar";
        } else {
          this.type = type;
          yield* this.step();
          switch (type) {
            case "newline":
              this.atNewLine = true;
              this.indent = 0;
              if (this.onNewLine)
                this.onNewLine(this.offset + source.length);
              break;
            case "space":
              if (this.atNewLine && source[0] === " ")
                this.indent += source.length;
              break;
            case "explicit-key-ind":
            case "map-value-ind":
            case "seq-item-ind":
              if (this.atNewLine)
                this.indent += source.length;
              break;
            case "doc-mode":
            case "flow-error-end":
              return;
            default:
              this.atNewLine = false;
          }
          this.offset += source.length;
        }
      }
      /** Call at end of input to push out any remaining constructions */
      *end() {
        while (this.stack.length > 0)
          yield* this.pop();
      }
      get sourceToken() {
        const st = {
          type: this.type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
        return st;
      }
      *step() {
        const top = this.peek(1);
        if (this.type === "doc-end" && top?.type !== "doc-end") {
          while (this.stack.length > 0)
            yield* this.pop();
          this.stack.push({
            type: "doc-end",
            offset: this.offset,
            source: this.source
          });
          return;
        }
        if (!top)
          return yield* this.stream();
        switch (top.type) {
          case "document":
            return yield* this.document(top);
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return yield* this.scalar(top);
          case "block-scalar":
            return yield* this.blockScalar(top);
          case "block-map":
            return yield* this.blockMap(top);
          case "block-seq":
            return yield* this.blockSequence(top);
          case "flow-collection":
            return yield* this.flowCollection(top);
          case "doc-end":
            return yield* this.documentEnd(top);
        }
        yield* this.pop();
      }
      peek(n) {
        return this.stack[this.stack.length - n];
      }
      *pop(error) {
        const token = error ?? this.stack.pop();
        if (!token) {
          const message = "Tried to pop an empty stack";
          yield { type: "error", offset: this.offset, source: "", message };
        } else if (this.stack.length === 0) {
          yield token;
        } else {
          const top = this.peek(1);
          if (token.type === "block-scalar") {
            token.indent = "indent" in top ? top.indent : 0;
          } else if (token.type === "flow-collection" && top.type === "document") {
            token.indent = 0;
          }
          if (token.type === "flow-collection")
            fixFlowSeqItems(token);
          switch (top.type) {
            case "document":
              top.value = token;
              break;
            case "block-scalar":
              top.props.push(token);
              break;
            case "block-map": {
              const it = top.items[top.items.length - 1];
              if (it.value) {
                top.items.push({ start: [], key: token, sep: [] });
                this.onKeyLine = true;
                return;
              } else if (it.sep) {
                it.value = token;
              } else {
                Object.assign(it, { key: token, sep: [] });
                this.onKeyLine = !it.explicitKey;
                return;
              }
              break;
            }
            case "block-seq": {
              const it = top.items[top.items.length - 1];
              if (it.value)
                top.items.push({ start: [], value: token });
              else
                it.value = token;
              break;
            }
            case "flow-collection": {
              const it = top.items[top.items.length - 1];
              if (!it || it.value)
                top.items.push({ start: [], key: token, sep: [] });
              else if (it.sep)
                it.value = token;
              else
                Object.assign(it, { key: token, sep: [] });
              return;
            }
            /* istanbul ignore next should not happen */
            default:
              yield* this.pop();
              yield* this.pop(token);
          }
          if ((top.type === "document" || top.type === "block-map" || top.type === "block-seq") && (token.type === "block-map" || token.type === "block-seq")) {
            const last = token.items[token.items.length - 1];
            if (last && !last.sep && !last.value && last.start.length > 0 && findNonEmptyIndex(last.start) === -1 && (token.indent === 0 || last.start.every((st) => st.type !== "comment" || st.indent < token.indent))) {
              if (top.type === "document")
                top.end = last.start;
              else
                top.items.push({ start: last.start });
              token.items.splice(-1, 1);
            }
          }
        }
      }
      *stream() {
        switch (this.type) {
          case "directive-line":
            yield { type: "directive", offset: this.offset, source: this.source };
            return;
          case "byte-order-mark":
          case "space":
          case "comment":
          case "newline":
            yield this.sourceToken;
            return;
          case "doc-mode":
          case "doc-start": {
            const doc = {
              type: "document",
              offset: this.offset,
              start: []
            };
            if (this.type === "doc-start")
              doc.start.push(this.sourceToken);
            this.stack.push(doc);
            return;
          }
        }
        yield {
          type: "error",
          offset: this.offset,
          message: `Unexpected ${this.type} token in YAML stream`,
          source: this.source
        };
      }
      *document(doc) {
        if (doc.value)
          return yield* this.lineEnd(doc);
        switch (this.type) {
          case "doc-start": {
            if (findNonEmptyIndex(doc.start) !== -1) {
              yield* this.pop();
              yield* this.step();
            } else
              doc.start.push(this.sourceToken);
            return;
          }
          case "anchor":
          case "tag":
          case "space":
          case "comment":
          case "newline":
            doc.start.push(this.sourceToken);
            return;
        }
        const bv = this.startBlockValue(doc);
        if (bv)
          this.stack.push(bv);
        else {
          yield {
            type: "error",
            offset: this.offset,
            message: `Unexpected ${this.type} token in YAML document`,
            source: this.source
          };
        }
      }
      *scalar(scalar) {
        if (this.type === "map-value-ind") {
          const prev = getPrevProps(this.peek(2));
          const start = getFirstKeyStartProps(prev);
          let sep;
          if (scalar.end) {
            sep = scalar.end;
            sep.push(this.sourceToken);
            delete scalar.end;
          } else
            sep = [this.sourceToken];
          const map = {
            type: "block-map",
            offset: scalar.offset,
            indent: scalar.indent,
            items: [{ start, key: scalar, sep }]
          };
          this.onKeyLine = true;
          this.stack[this.stack.length - 1] = map;
        } else
          yield* this.lineEnd(scalar);
      }
      *blockScalar(scalar) {
        switch (this.type) {
          case "space":
          case "comment":
          case "newline":
            scalar.props.push(this.sourceToken);
            return;
          case "scalar":
            scalar.source = this.source;
            this.atNewLine = true;
            this.indent = 0;
            if (this.onNewLine) {
              let nl = this.source.indexOf("\n") + 1;
              while (nl !== 0) {
                this.onNewLine(this.offset + nl);
                nl = this.source.indexOf("\n", nl) + 1;
              }
            }
            yield* this.pop();
            break;
          /* istanbul ignore next should not happen */
          default:
            yield* this.pop();
            yield* this.step();
        }
      }
      *blockMap(map) {
        const it = map.items[map.items.length - 1];
        switch (this.type) {
          case "newline":
            this.onKeyLine = false;
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                map.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              it.start.push(this.sourceToken);
            }
            return;
          case "space":
          case "comment":
            if (it.value) {
              map.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              if (this.atIndentedComment(it.start, map.indent)) {
                const prev = map.items[map.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  map.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
        }
        if (this.indent >= map.indent) {
          const atMapIndent = !this.onKeyLine && this.indent === map.indent;
          const atNextItem = atMapIndent && (it.sep || it.explicitKey) && this.type !== "seq-item-ind";
          let start = [];
          if (atNextItem && it.sep && !it.value) {
            const nl = [];
            for (let i = 0; i < it.sep.length; ++i) {
              const st = it.sep[i];
              switch (st.type) {
                case "newline":
                  nl.push(i);
                  break;
                case "space":
                  break;
                case "comment":
                  if (st.indent > map.indent)
                    nl.length = 0;
                  break;
                default:
                  nl.length = 0;
              }
            }
            if (nl.length >= 2)
              start = it.sep.splice(nl[1]);
          }
          switch (this.type) {
            case "anchor":
            case "tag":
              if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map.items.push({ start });
                this.onKeyLine = true;
              } else if (it.sep) {
                it.sep.push(this.sourceToken);
              } else {
                it.start.push(this.sourceToken);
              }
              return;
            case "explicit-key-ind":
              if (!it.sep && !it.explicitKey) {
                it.start.push(this.sourceToken);
                it.explicitKey = true;
              } else if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map.items.push({ start, explicitKey: true });
              } else {
                this.stack.push({
                  type: "block-map",
                  offset: this.offset,
                  indent: this.indent,
                  items: [{ start: [this.sourceToken], explicitKey: true }]
                });
              }
              this.onKeyLine = true;
              return;
            case "map-value-ind":
              if (it.explicitKey) {
                if (!it.sep) {
                  if (includesToken(it.start, "newline")) {
                    Object.assign(it, { key: null, sep: [this.sourceToken] });
                  } else {
                    const start2 = getFirstKeyStartProps(it.start);
                    this.stack.push({
                      type: "block-map",
                      offset: this.offset,
                      indent: this.indent,
                      items: [{ start: start2, key: null, sep: [this.sourceToken] }]
                    });
                  }
                } else if (it.value) {
                  map.items.push({ start: [], key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start, key: null, sep: [this.sourceToken] }]
                  });
                } else if (isFlowToken(it.key) && !includesToken(it.sep, "newline")) {
                  const start2 = getFirstKeyStartProps(it.start);
                  const key = it.key;
                  const sep = it.sep;
                  sep.push(this.sourceToken);
                  delete it.key;
                  delete it.sep;
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: start2, key, sep }]
                  });
                } else if (start.length > 0) {
                  it.sep = it.sep.concat(start, this.sourceToken);
                } else {
                  it.sep.push(this.sourceToken);
                }
              } else {
                if (!it.sep) {
                  Object.assign(it, { key: null, sep: [this.sourceToken] });
                } else if (it.value || atNextItem) {
                  map.items.push({ start, key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: [], key: null, sep: [this.sourceToken] }]
                  });
                } else {
                  it.sep.push(this.sourceToken);
                }
              }
              this.onKeyLine = true;
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs = this.flowScalar(this.type);
              if (atNextItem || it.value) {
                map.items.push({ start, key: fs, sep: [] });
                this.onKeyLine = true;
              } else if (it.sep) {
                this.stack.push(fs);
              } else {
                Object.assign(it, { key: fs, sep: [] });
                this.onKeyLine = true;
              }
              return;
            }
            default: {
              const bv = this.startBlockValue(map);
              if (bv) {
                if (bv.type === "block-seq") {
                  if (!it.explicitKey && it.sep && !includesToken(it.sep, "newline")) {
                    yield* this.pop({
                      type: "error",
                      offset: this.offset,
                      message: "Unexpected block-seq-ind on same line with key",
                      source: this.source
                    });
                    return;
                  }
                } else if (atMapIndent) {
                  map.items.push({ start });
                }
                this.stack.push(bv);
                return;
              }
            }
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *blockSequence(seq) {
        const it = seq.items[seq.items.length - 1];
        switch (this.type) {
          case "newline":
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                seq.items.push({ start: [this.sourceToken] });
            } else
              it.start.push(this.sourceToken);
            return;
          case "space":
          case "comment":
            if (it.value)
              seq.items.push({ start: [this.sourceToken] });
            else {
              if (this.atIndentedComment(it.start, seq.indent)) {
                const prev = seq.items[seq.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  seq.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
          case "anchor":
          case "tag":
            if (it.value || this.indent <= seq.indent)
              break;
            it.start.push(this.sourceToken);
            return;
          case "seq-item-ind":
            if (this.indent !== seq.indent)
              break;
            if (it.value || includesToken(it.start, "seq-item-ind"))
              seq.items.push({ start: [this.sourceToken] });
            else
              it.start.push(this.sourceToken);
            return;
        }
        if (this.indent > seq.indent) {
          const bv = this.startBlockValue(seq);
          if (bv) {
            this.stack.push(bv);
            return;
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *flowCollection(fc) {
        const it = fc.items[fc.items.length - 1];
        if (this.type === "flow-error-end") {
          let top;
          do {
            yield* this.pop();
            top = this.peek(1);
          } while (top?.type === "flow-collection");
        } else if (fc.end.length === 0) {
          switch (this.type) {
            case "comma":
            case "explicit-key-ind":
              if (!it || it.sep)
                fc.items.push({ start: [this.sourceToken] });
              else
                it.start.push(this.sourceToken);
              return;
            case "map-value-ind":
              if (!it || it.value)
                fc.items.push({ start: [], key: null, sep: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                Object.assign(it, { key: null, sep: [this.sourceToken] });
              return;
            case "space":
            case "comment":
            case "newline":
            case "anchor":
            case "tag":
              if (!it || it.value)
                fc.items.push({ start: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                it.start.push(this.sourceToken);
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs = this.flowScalar(this.type);
              if (!it || it.value)
                fc.items.push({ start: [], key: fs, sep: [] });
              else if (it.sep)
                this.stack.push(fs);
              else
                Object.assign(it, { key: fs, sep: [] });
              return;
            }
            case "flow-map-end":
            case "flow-seq-end":
              fc.end.push(this.sourceToken);
              return;
          }
          const bv = this.startBlockValue(fc);
          if (bv)
            this.stack.push(bv);
          else {
            yield* this.pop();
            yield* this.step();
          }
        } else {
          const parent = this.peek(2);
          if (parent.type === "block-map" && (this.type === "map-value-ind" && parent.indent === fc.indent || this.type === "newline" && !parent.items[parent.items.length - 1].sep)) {
            yield* this.pop();
            yield* this.step();
          } else if (this.type === "map-value-ind" && parent.type !== "flow-collection") {
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            fixFlowSeqItems(fc);
            const sep = fc.end.splice(1, fc.end.length);
            sep.push(this.sourceToken);
            const map = {
              type: "block-map",
              offset: fc.offset,
              indent: fc.indent,
              items: [{ start, key: fc, sep }]
            };
            this.onKeyLine = true;
            this.stack[this.stack.length - 1] = map;
          } else {
            yield* this.lineEnd(fc);
          }
        }
      }
      flowScalar(type) {
        if (this.onNewLine) {
          let nl = this.source.indexOf("\n") + 1;
          while (nl !== 0) {
            this.onNewLine(this.offset + nl);
            nl = this.source.indexOf("\n", nl) + 1;
          }
        }
        return {
          type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
      }
      startBlockValue(parent) {
        switch (this.type) {
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return this.flowScalar(this.type);
          case "block-scalar-header":
            return {
              type: "block-scalar",
              offset: this.offset,
              indent: this.indent,
              props: [this.sourceToken],
              source: ""
            };
          case "flow-map-start":
          case "flow-seq-start":
            return {
              type: "flow-collection",
              offset: this.offset,
              indent: this.indent,
              start: this.sourceToken,
              items: [],
              end: []
            };
          case "seq-item-ind":
            return {
              type: "block-seq",
              offset: this.offset,
              indent: this.indent,
              items: [{ start: [this.sourceToken] }]
            };
          case "explicit-key-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            start.push(this.sourceToken);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, explicitKey: true }]
            };
          }
          case "map-value-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, key: null, sep: [this.sourceToken] }]
            };
          }
        }
        return null;
      }
      atIndentedComment(start, indent) {
        if (this.type !== "comment")
          return false;
        if (this.indent <= indent)
          return false;
        return start.every((st) => st.type === "newline" || st.type === "space");
      }
      *documentEnd(docEnd) {
        if (this.type !== "doc-mode") {
          if (docEnd.end)
            docEnd.end.push(this.sourceToken);
          else
            docEnd.end = [this.sourceToken];
          if (this.type === "newline")
            yield* this.pop();
        }
      }
      *lineEnd(token) {
        switch (this.type) {
          case "comma":
          case "doc-start":
          case "doc-end":
          case "flow-seq-end":
          case "flow-map-end":
          case "map-value-ind":
            yield* this.pop();
            yield* this.step();
            break;
          case "newline":
            this.onKeyLine = false;
          // fallthrough
          case "space":
          case "comment":
          default:
            if (token.end)
              token.end.push(this.sourceToken);
            else
              token.end = [this.sourceToken];
            if (this.type === "newline")
              yield* this.pop();
        }
      }
    };
    exports2.Parser = Parser;
  }
});

// node_modules/yaml/dist/public-api.js
var require_public_api = __commonJS({
  "node_modules/yaml/dist/public-api.js"(exports2) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var errors = require_errors();
    var log = require_log();
    var identity = require_identity();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    function parseOptions(options) {
      const prettyErrors = options.prettyErrors !== false;
      const lineCounter$1 = options.lineCounter || prettyErrors && new lineCounter.LineCounter() || null;
      return { lineCounter: lineCounter$1, prettyErrors };
    }
    function parseAllDocuments(source, options = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options);
      const docs = Array.from(composer$1.compose(parser$1.parse(source)));
      if (prettyErrors && lineCounter2)
        for (const doc of docs) {
          doc.errors.forEach(errors.prettifyError(source, lineCounter2));
          doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
        }
      if (docs.length > 0)
        return docs;
      return Object.assign([], { empty: true }, composer$1.streamInfo());
    }
    function parseDocument(source, options = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options);
      let doc = null;
      for (const _doc of composer$1.compose(parser$1.parse(source), true, source.length)) {
        if (!doc)
          doc = _doc;
        else if (doc.options.logLevel !== "silent") {
          doc.errors.push(new errors.YAMLParseError(_doc.range.slice(0, 2), "MULTIPLE_DOCS", "Source contains multiple documents; please use YAML.parseAllDocuments()"));
          break;
        }
      }
      if (prettyErrors && lineCounter2) {
        doc.errors.forEach(errors.prettifyError(source, lineCounter2));
        doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
      }
      return doc;
    }
    function parse3(src, reviver, options) {
      let _reviver = void 0;
      if (typeof reviver === "function") {
        _reviver = reviver;
      } else if (options === void 0 && reviver && typeof reviver === "object") {
        options = reviver;
      }
      const doc = parseDocument(src, options);
      if (!doc)
        return null;
      doc.warnings.forEach((warning) => log.warn(doc.options.logLevel, warning));
      if (doc.errors.length > 0) {
        if (doc.options.logLevel !== "silent")
          throw doc.errors[0];
        else
          doc.errors = [];
      }
      return doc.toJS(Object.assign({ reviver: _reviver }, options));
    }
    function stringify(value, replacer, options) {
      let _replacer = null;
      if (typeof replacer === "function" || Array.isArray(replacer)) {
        _replacer = replacer;
      } else if (options === void 0 && replacer) {
        options = replacer;
      }
      if (typeof options === "string")
        options = options.length;
      if (typeof options === "number") {
        const indent = Math.round(options);
        options = indent < 1 ? void 0 : indent > 8 ? { indent: 8 } : { indent };
      }
      if (value === void 0) {
        const { keepUndefined } = options ?? replacer ?? {};
        if (!keepUndefined)
          return void 0;
      }
      if (identity.isDocument(value) && !_replacer)
        return value.toString(options);
      return new Document.Document(value, _replacer, options).toString(options);
    }
    exports2.parse = parse3;
    exports2.parseAllDocuments = parseAllDocuments;
    exports2.parseDocument = parseDocument;
    exports2.stringify = stringify;
  }
});

// node_modules/yaml/dist/index.js
var require_dist = __commonJS({
  "node_modules/yaml/dist/index.js"(exports2) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var Schema = require_Schema();
    var errors = require_errors();
    var Alias = require_Alias();
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var cst = require_cst();
    var lexer = require_lexer();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    var publicApi = require_public_api();
    var visit = require_visit();
    exports2.Composer = composer.Composer;
    exports2.Document = Document.Document;
    exports2.Schema = Schema.Schema;
    exports2.YAMLError = errors.YAMLError;
    exports2.YAMLParseError = errors.YAMLParseError;
    exports2.YAMLWarning = errors.YAMLWarning;
    exports2.Alias = Alias.Alias;
    exports2.isAlias = identity.isAlias;
    exports2.isCollection = identity.isCollection;
    exports2.isDocument = identity.isDocument;
    exports2.isMap = identity.isMap;
    exports2.isNode = identity.isNode;
    exports2.isPair = identity.isPair;
    exports2.isScalar = identity.isScalar;
    exports2.isSeq = identity.isSeq;
    exports2.Pair = Pair.Pair;
    exports2.Scalar = Scalar.Scalar;
    exports2.YAMLMap = YAMLMap.YAMLMap;
    exports2.YAMLSeq = YAMLSeq.YAMLSeq;
    exports2.CST = cst;
    exports2.Lexer = lexer.Lexer;
    exports2.LineCounter = lineCounter.LineCounter;
    exports2.Parser = parser.Parser;
    exports2.parse = publicApi.parse;
    exports2.parseAllDocuments = publicApi.parseAllDocuments;
    exports2.parseDocument = publicApi.parseDocument;
    exports2.stringify = publicApi.stringify;
    exports2.visit = visit.visit;
    exports2.visitAsync = visit.visitAsync;
  }
});

// node/server.ts
var import_node_fs3 = require("node:fs");
var import_node_path4 = require("node:path");
var import_node_url = require("node:url");
var import_node_child_process3 = require("node:child_process");
var import_node_crypto4 = require("node:crypto");

// node_modules/@hono/node-server/dist/constants-BLSFu_RU.mjs
var X_ALREADY_SENT = "x-hono-already-sent";

// node_modules/@hono/node-server/dist/index.mjs
var import_node_http = require("node:http");
var import_node_http2 = require("node:http2");
var import_node_stream = require("node:stream");

// node_modules/hono/dist/helper/websocket/index.js
var defineWebSocketHelper = (handler) => {
  return ((...args) => {
    if (typeof args[0] === "function") {
      const [createEvents, options] = args;
      return async function upgradeWebSocket2(c, next) {
        const events = await createEvents(c);
        const result = await handler(c, events, options);
        if (result) {
          return result;
        }
        await next();
      };
    } else {
      const [c, events, options] = args;
      return (async () => {
        const upgraded = await handler(c, events, options);
        if (!upgraded) {
          throw new Error("Failed to upgrade WebSocket");
        }
        return upgraded;
      })();
    }
  });
};

// node_modules/@hono/node-server/dist/index.mjs
var RequestError = class extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = "RequestError";
  }
};
var nonJoinedHeaders = /* @__PURE__ */ new Set([
  "age",
  "authorization",
  "content-length",
  "content-type",
  "etag",
  "expires",
  "from",
  "host",
  "if-modified-since",
  "if-unmodified-since",
  "last-modified",
  "location",
  "max-forwards",
  "proxy-authorization",
  "referer",
  "retry-after",
  "server",
  "user-agent"
]);
var validHeaderName = /^[!#$%&'*+\-.^_`|~\dA-Za-z]+$/;
var isHttpWhitespace = (code) => code === 9 || code === 10 || code === 13 || code === 32;
var normalizeHeaderValue = (value) => {
  if (!isHttpWhitespace(value.charCodeAt(0)) && !isHttpWhitespace(value.charCodeAt(value.length - 1))) return value;
  let start = 0;
  let end = value.length;
  while (start < end && isHttpWhitespace(value.charCodeAt(start))) start++;
  while (end > start && isHttpWhitespace(value.charCodeAt(end - 1))) end--;
  return value.slice(start, end);
};
var forbiddenHeaderValue = /[\0\r\n]/;
var GlobalHeaders = globalThis.Headers;
var materializeHeaders = (rawHeaders, HeadersCtor = GlobalHeaders) => {
  const headers = new HeadersCtor();
  for (let i = 0; i < rawHeaders.length; i += 2) {
    const name = rawHeaders[i];
    if (!name.startsWith(":")) headers.append(name, rawHeaders[i + 1]);
  }
  return headers;
};
var RequestHeaders = class {
  #incoming;
  #rawHeaders;
  #headers;
  #invalidValue;
  constructor(incoming) {
    this.#incoming = incoming;
    if (incoming instanceof import_node_http2.Http2ServerRequest) this.#rawHeaders = incoming.rawHeaders.slice();
  }
  get #lazyRawHeaders() {
    return this.#rawHeaders ??= this.#incoming.rawHeaders.slice();
  }
  get #native() {
    if (!this.#headers) {
      this.#headers = materializeHeaders(this.#lazyRawHeaders);
      this.#rawHeaders = void 0;
    }
    return this.#headers;
  }
  #normalizedName(name) {
    if (typeof name !== "string") return;
    if (!validHeaderName.test(name)) throw new TypeError(`Invalid header name: ${name}`);
    return name.toLowerCase();
  }
  #lookupHttp1(lowerName) {
    const headers = this.#incoming instanceof import_node_http2.Http2ServerRequest ? void 0 : this.#incoming.headers;
    if (!headers || nonJoinedHeaders.has(lowerName) || lowerName === "set-cookie" || lowerName === "__proto__") return;
    if (!Object.hasOwn(headers, lowerName)) return null;
    const rawValue = headers[lowerName];
    if (typeof rawValue === "string") {
      const value = normalizeHeaderValue(rawValue);
      return forbiddenHeaderValue.test(value) ? void 0 : value;
    }
  }
  #lookup(rawHeaders, lowerName) {
    const separator = lowerName === "cookie" ? "; " : ", ";
    let value = null;
    for (let i = 0; i < rawHeaders.length; i += 2) {
      const rawName = rawHeaders[i];
      if (rawName.length === lowerName.length && rawName.toLowerCase() === lowerName) {
        const rawValue = normalizeHeaderValue(rawHeaders[i + 1]);
        if (forbiddenHeaderValue.test(rawValue)) {
          this.#invalidValue = true;
          return;
        }
        value = value === null ? rawValue : value + separator + rawValue;
      }
    }
    return value;
  }
  append(name, value) {
    this.#native.append(name, value);
  }
  delete(name) {
    this.#native.delete(name);
  }
  get(name) {
    const lowerName = this.#normalizedName(name);
    if (lowerName && !this.#headers && !this.#invalidValue) {
      const http1Value = this.#lookupHttp1(lowerName);
      if (http1Value !== void 0) return http1Value;
      const value = this.#lookup(this.#lazyRawHeaders, lowerName);
      if (value !== void 0) return value;
    }
    return this.#native.get(name);
  }
  has(name) {
    const lowerName = this.#normalizedName(name);
    if (lowerName && !this.#headers && !this.#invalidValue) {
      const http1Value = this.#lookupHttp1(lowerName);
      if (http1Value !== void 0) return http1Value !== null;
      const value = this.#lookup(this.#lazyRawHeaders, lowerName);
      if (value !== void 0) return value !== null;
    }
    return this.#native.has(name);
  }
  set(name, value) {
    this.#native.set(name, value);
  }
  getSetCookie() {
    return this.#native.getSetCookie();
  }
  keys() {
    return this.#native.keys();
  }
  values() {
    return this.#native.values();
  }
  entries() {
    return this.#native.entries();
  }
  forEach(callback, thisArg) {
    this.#native.forEach((value, key) => {
      callback.call(thisArg, value, key, this);
    });
  }
  [Symbol.iterator]() {
    return this.entries();
  }
};
Object.defineProperty(RequestHeaders.prototype, /* @__PURE__ */ Symbol.for("nodejs.util.inspect.custom"), { value: function(depth, options, inspectFn) {
  return `Headers (lightweight) ${inspectFn(Object.fromEntries(this), {
    ...options,
    depth: depth == null ? null : depth - 1
  })}`;
} });
Object.setPrototypeOf(RequestHeaders.prototype, GlobalHeaders.prototype);
var newHeadersFromIncoming = (incoming) => globalThis.Headers === GlobalHeaders ? new RequestHeaders(incoming) : materializeHeaders(incoming.rawHeaders, globalThis.Headers);
var reValidRequestUrl = /^\/[!#$&-;=?-\[\]_a-z~]*$/;
var reDotSegment = /\/\.\.?(?:[/?#]|$)/;
var reValidHost = /^[a-z0-9._-]+(?::(?:[1-5]\d{3,4}|[6-9]\d{3}))?$/;
var validateRequestTarget = (target) => {
  const backslash = target.indexOf("\\");
  if (backslash !== -1) {
    const query = target.indexOf("?");
    if (query === -1 || backslash < query) throw new RequestError("Backslash in request path");
  }
};
var buildUrl = (scheme, host, incomingUrl) => {
  const url = `${scheme}://${host}${incomingUrl}`;
  if (!reValidHost.test(host)) {
    validateRequestTarget(incomingUrl);
    const urlObj = new URL(url);
    if (urlObj.hostname.length !== host.length && urlObj.hostname !== (host.includes(":") ? host.replace(/:\d+$/, "") : host).toLowerCase()) throw new RequestError("Invalid host header");
    return urlObj.href;
  } else if (incomingUrl.length === 0) return url + "/";
  else {
    if (incomingUrl.charCodeAt(0) !== 47) throw new RequestError("Invalid URL");
    if (!reValidRequestUrl.test(incomingUrl) || reDotSegment.test(incomingUrl)) {
      validateRequestTarget(incomingUrl);
      return new URL(url).href;
    }
    return url;
  }
};
var toRequestError = (e) => {
  if (e instanceof RequestError) return e;
  return new RequestError(e.message, { cause: e });
};
var GlobalRequest = global.Request;
var Request$1 = class Request$12 extends GlobalRequest {
  static [Symbol.hasInstance](instance) {
    if (this === Request$12) return instance instanceof GlobalRequest || Function.prototype[Symbol.hasInstance].call(this, instance);
    return Function.prototype[Symbol.hasInstance].call(this, instance);
  }
  constructor(input, options) {
    if (typeof input === "object" && getRequestCache in input) {
      const hasReplacementBody = options !== void 0 && "body" in options && options.body != null;
      if (input[bodyConsumedDirectlyKey] && !hasReplacementBody) throw new TypeError("Cannot construct a Request with a Request object that has already been used.");
      input = input[getRequestCache]();
    }
    if (typeof options?.body?.getReader !== "undefined") options.duplex ??= "half";
    super(input, options);
  }
};
var wrapBodyStream = /* @__PURE__ */ Symbol("wrapBodyStream");
var byteExactEncodings = /* @__PURE__ */ new Set([
  "latin1",
  "binary",
  "hex",
  "base64",
  "base64url"
]);
var isByteExactEncoding = (encoding) => encoding === null || byteExactEncodings.has(encoding);
var bodyBufferedBeforeDisconnectKey = /* @__PURE__ */ Symbol("bodyBufferedBeforeDisconnect");
var bodyBufferedLengthBeforeDisconnectKey = /* @__PURE__ */ Symbol("bodyBufferedLengthBeforeDisconnect");
var toBufferChunk = (chunk, encoding) => Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding ?? "utf8");
var isRecoverableDisconnectedIncoming = (incoming) => !(incoming instanceof import_node_http2.Http2ServerRequest) && !!incoming.complete && !!incoming.readableAborted && typeof incoming.read === "function" && isByteExactEncoding(incoming.readableEncoding);
var recordBodyBufferedBeforeDisconnect = (incoming) => {
  if (incoming.readableDidRead || !isRecoverableDisconnectedIncoming(incoming)) return;
  const incomingWithRecovery = incoming;
  incomingWithRecovery[bodyBufferedLengthBeforeDisconnectKey] ??= incoming.readableLength;
};
var readBodyBufferedBeforeDisconnect = (incoming, chunks) => {
  if (incoming.readableDidRead && !chunks || !isRecoverableDisconnectedIncoming(incoming)) return;
  const incomingWithRecovery = incoming;
  if (incomingWithRecovery[bodyBufferedBeforeDisconnectKey] !== void 0) return incomingWithRecovery[bodyBufferedBeforeDisconnectKey];
  let result;
  const errored = incoming.errored;
  if (errored && errored.code !== "ECONNRESET") result = errored;
  else if (incomingWithRecovery[bodyBufferedLengthBeforeDisconnectKey] !== void 0 && incoming.readableLength !== incomingWithRecovery[bodyBufferedLengthBeforeDisconnectKey]) result = newBodyUnusableError();
  else {
    const bodyChunks = chunks ?? [];
    let chunk;
    while ((chunk = incoming.read()) !== null) bodyChunks.push(toBufferChunk(chunk, incoming.readableEncoding));
    const buffer = bodyChunks.length === 1 ? bodyChunks[0] : Buffer.concat(bodyChunks);
    result = buffer;
    const contentLength = incoming.headers["content-length"];
    if (typeof contentLength === "string" && /^\d+$/.test(contentLength)) {
      const expectedLength = Number(contentLength);
      if (Number.isSafeInteger(expectedLength) && buffer.length !== expectedLength) result = newBodyUnusableError();
    }
  }
  incomingWithRecovery[bodyBufferedBeforeDisconnectKey] = result;
  return result;
};
var enqueueBufferedBody = (controller, buffered) => {
  if (buffered instanceof Error) {
    controller.error(buffered);
    return;
  }
  if (buffered.length > 0) controller.enqueue(buffered);
  controller.close();
};
var newRequestFromIncoming = (method, url, headers, incoming, abortController) => {
  const init = {
    method,
    headers,
    signal: abortController.signal
  };
  if (method === "TRACE") {
    init.method = "GET";
    const req = new Request$1(url, init);
    Object.defineProperty(req, "method", { get() {
      return "TRACE";
    } });
    return req;
  }
  if (!(method === "GET" || method === "HEAD")) if ("rawBody" in incoming && incoming.rawBody instanceof Buffer) init.body = new ReadableStream({ start(controller) {
    controller.enqueue(incoming.rawBody);
    controller.close();
  } });
  else if (incoming[wrapBodyStream]) {
    let reader;
    init.body = new ReadableStream({ async pull(controller) {
      try {
        if (!reader) {
          const buffered = readBodyBufferedBeforeDisconnect(incoming);
          if (buffered !== void 0) {
            enqueueBufferedBody(controller, buffered);
            return;
          }
        }
        reader ||= import_node_stream.Readable.toWeb(incoming).getReader();
        const { done, value } = await reader.read();
        if (done) controller.close();
        else controller.enqueue(value);
      } catch (error) {
        controller.error(error);
      }
    } });
  } else {
    const buffered = readBodyBufferedBeforeDisconnect(incoming);
    if (buffered !== void 0) init.body = new ReadableStream({ start(controller) {
      enqueueBufferedBody(controller, buffered);
    } });
    else init.body = import_node_stream.Readable.toWeb(incoming);
  }
  return new Request$1(url, init);
};
var getRequestCache = /* @__PURE__ */ Symbol("getRequestCache");
var requestCache = /* @__PURE__ */ Symbol("requestCache");
var incomingKey = /* @__PURE__ */ Symbol("incomingKey");
var urlKey = /* @__PURE__ */ Symbol("urlKey");
var methodKey = /* @__PURE__ */ Symbol("methodKey");
var headersKey = /* @__PURE__ */ Symbol("headersKey");
var abortControllerKey = /* @__PURE__ */ Symbol("abortControllerKey");
var getAbortController = /* @__PURE__ */ Symbol("getAbortController");
var abortRequest = /* @__PURE__ */ Symbol("abortRequest");
var bodyBufferKey = /* @__PURE__ */ Symbol("bodyBuffer");
var bodyReadPromiseKey = /* @__PURE__ */ Symbol("bodyReadPromise");
var bodyConsumedDirectlyKey = /* @__PURE__ */ Symbol("bodyConsumedDirectly");
var bodyLockReaderKey = /* @__PURE__ */ Symbol("bodyLockReader");
var abortReasonKey = /* @__PURE__ */ Symbol("abortReason");
var newBodyUnusableError = () => {
  return /* @__PURE__ */ new TypeError("Body is unusable");
};
var rejectBodyUnusable = () => {
  return Promise.reject(newBodyUnusableError());
};
var textDecoder = new TextDecoder();
var consumeBodyDirectOnce = (request) => {
  if (request[bodyConsumedDirectlyKey]) return rejectBodyUnusable();
  request[bodyConsumedDirectlyKey] = true;
};
var toArrayBuffer = (buf) => {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
};
var contentType = (request) => {
  return (request[headersKey] ||= newHeadersFromIncoming(request[incomingKey])).get("content-type") || "";
};
var methodTokenRegExp = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
var normalizeIncomingMethod = (method) => {
  if (typeof method !== "string" || method.length === 0) return "GET";
  switch (method) {
    case "DELETE":
    case "GET":
    case "HEAD":
    case "OPTIONS":
    case "PATCH":
    case "POST":
    case "PUT":
    case "QUERY":
      return method;
  }
  const upper = method.toUpperCase();
  switch (upper) {
    case "DELETE":
    case "GET":
    case "HEAD":
    case "OPTIONS":
    case "POST":
    case "PUT":
      return upper;
    default:
      return method;
  }
};
var validateDirectReadMethod = (method) => {
  if (!methodTokenRegExp.test(method)) return /* @__PURE__ */ new TypeError(`'${method}' is not a valid HTTP method.`);
  const normalized = method.toUpperCase();
  if (normalized === "CONNECT" || normalized === "TRACK" || normalized === "TRACE" && method !== "TRACE") return /* @__PURE__ */ new TypeError(`'${method}' HTTP method is unsupported.`);
};
var readBodyWithFastPath = (request, method, fromBuffer) => {
  if (request[bodyConsumedDirectlyKey]) return rejectBodyUnusable();
  const methodName = request.method;
  if (methodName === "GET" || methodName === "HEAD") return request[getRequestCache]()[method]();
  const methodValidationError = validateDirectReadMethod(methodName);
  if (methodValidationError) return Promise.reject(methodValidationError);
  if (request[requestCache]) {
    if (methodName !== "TRACE") return request[requestCache][method]();
  }
  const alreadyUsedError = consumeBodyDirectOnce(request);
  if (alreadyUsedError) return alreadyUsedError;
  const raw2 = readRawBodyIfAvailable(request);
  if (raw2) {
    const result = Promise.resolve(fromBuffer(raw2, request));
    request[bodyBufferKey] = void 0;
    return result;
  }
  return readBodyDirect(request).then((buf) => {
    const result = fromBuffer(buf, request);
    request[bodyBufferKey] = void 0;
    return result;
  });
};
var readRawBodyIfAvailable = (request) => {
  const incoming = request[incomingKey];
  if ("rawBody" in incoming && incoming.rawBody instanceof Buffer) return incoming.rawBody;
};
var normalizeAbortError = (request, incoming) => {
  if (incoming.errored) return incoming.errored;
  const reason = request[abortReasonKey];
  if (reason !== void 0) return reason instanceof Error ? reason : new Error(String(reason));
  return /* @__PURE__ */ new Error("Client connection prematurely closed.");
};
var readBodyDirect = (request) => {
  if (request[bodyBufferKey]) return Promise.resolve(request[bodyBufferKey]);
  if (request[bodyReadPromiseKey]) return request[bodyReadPromiseKey];
  const incoming = request[incomingKey];
  if (incoming.readableDidRead) return rejectBodyUnusable();
  const buffered = readBodyBufferedBeforeDisconnect(incoming);
  if (buffered !== void 0) {
    if (buffered instanceof Error) return Promise.reject(buffered);
    request[bodyBufferKey] = buffered;
    return Promise.resolve(buffered);
  }
  const promise = new Promise((resolve, reject) => {
    const chunks = [];
    let settled = false;
    const finish = (callback) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback();
    };
    const recoverCompleteBodyAfterDisconnect = (error) => {
      const streamError = incoming.errored ?? error;
      if (!isRecoverableDisconnectedIncoming(incoming) || streamError && streamError.code !== "ECONNRESET") return false;
      finish(() => {
        const recovered = readBodyBufferedBeforeDisconnect(incoming, chunks);
        if (recovered instanceof Error) reject(recovered);
        else if (recovered === void 0) reject(error ?? normalizeAbortError(request, incoming));
        else {
          request[bodyBufferKey] = recovered;
          resolve(recovered);
        }
      });
      return true;
    };
    const onData = (chunk) => {
      chunks.push(toBufferChunk(chunk, incoming.readableEncoding));
    };
    const onEnd = () => {
      finish(() => {
        const buffer = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
        request[bodyBufferKey] = buffer;
        resolve(buffer);
      });
    };
    const onError = (error) => {
      if (recoverCompleteBodyAfterDisconnect(error)) return;
      finish(() => {
        reject(error);
      });
    };
    const onClose = () => {
      if (incoming.readableEnded) {
        onEnd();
        return;
      }
      if (recoverCompleteBodyAfterDisconnect()) return;
      finish(() => {
        reject(normalizeAbortError(request, incoming));
      });
    };
    const cleanup = () => {
      incoming.off("data", onData);
      incoming.off("end", onEnd);
      incoming.off("error", onError);
      incoming.off("close", onClose);
      request[bodyReadPromiseKey] = void 0;
    };
    incoming.on("data", onData);
    incoming.on("end", onEnd);
    incoming.on("error", onError);
    incoming.on("close", onClose);
    queueMicrotask(() => {
      if (settled) return;
      if (incoming.readableEnded) onEnd();
      else if (incoming.errored) onError(incoming.errored);
      else if (incoming.destroyed) onClose();
    });
  });
  request[bodyReadPromiseKey] = promise;
  return promise;
};
var requestPrototype = {
  get method() {
    return this[methodKey];
  },
  get url() {
    return this[urlKey];
  },
  get headers() {
    return this[headersKey] ||= newHeadersFromIncoming(this[incomingKey]);
  },
  [abortRequest](reason) {
    if (this[abortReasonKey] === void 0) this[abortReasonKey] = reason;
    const abortController = this[abortControllerKey];
    if (abortController && !abortController.signal.aborted) abortController.abort(reason);
  },
  [getAbortController]() {
    this[abortControllerKey] ||= new AbortController();
    if (this[abortReasonKey] !== void 0 && !this[abortControllerKey].signal.aborted) this[abortControllerKey].abort(this[abortReasonKey]);
    return this[abortControllerKey];
  },
  [getRequestCache]() {
    const abortController = this[getAbortController]();
    if (this[requestCache]) return this[requestCache];
    const method = this.method;
    if (this[bodyConsumedDirectlyKey] && !(method === "GET" || method === "HEAD")) {
      this[bodyBufferKey] = void 0;
      const init = {
        method: method === "TRACE" ? "GET" : method,
        headers: this.headers,
        signal: abortController.signal
      };
      if (method !== "TRACE") {
        init.body = new ReadableStream({ start(c) {
          c.close();
        } });
        init.duplex = "half";
      }
      const req = new Request$1(this[urlKey], init);
      if (method === "TRACE") Object.defineProperty(req, "method", { get() {
        return "TRACE";
      } });
      return this[requestCache] = req;
    }
    return this[requestCache] = newRequestFromIncoming(this.method, this[urlKey], this.headers, this[incomingKey], abortController);
  },
  get body() {
    if (!this[bodyConsumedDirectlyKey]) return this[getRequestCache]().body;
    const request = this[getRequestCache]();
    if (!this[bodyLockReaderKey] && request.body) this[bodyLockReaderKey] = request.body.getReader();
    return request.body;
  },
  get bodyUsed() {
    if (this[bodyConsumedDirectlyKey]) return true;
    if (this[requestCache]) return this[requestCache].bodyUsed;
    return false;
  }
};
Object.defineProperty(requestPrototype, "signal", { get() {
  return this[getAbortController]().signal;
} });
[
  "cache",
  "credentials",
  "destination",
  "duplex",
  "integrity",
  "mode",
  "redirect",
  "referrer",
  "referrerPolicy",
  "keepalive"
].forEach((k) => {
  Object.defineProperty(requestPrototype, k, { get() {
    return this[getRequestCache]()[k];
  } });
});
["clone", "formData"].forEach((k) => {
  Object.defineProperty(requestPrototype, k, { value: function() {
    if (this[bodyConsumedDirectlyKey]) {
      if (k === "clone") throw newBodyUnusableError();
      return rejectBodyUnusable();
    }
    return this[getRequestCache]()[k]();
  } });
});
Object.defineProperty(requestPrototype, "text", { value: function() {
  return readBodyWithFastPath(this, "text", (buf) => textDecoder.decode(buf));
} });
Object.defineProperty(requestPrototype, "arrayBuffer", { value: function() {
  return readBodyWithFastPath(this, "arrayBuffer", (buf) => toArrayBuffer(buf));
} });
Object.defineProperty(requestPrototype, "blob", { value: function() {
  return readBodyWithFastPath(this, "blob", (buf, request) => {
    const type = contentType(request);
    const init = type ? { headers: { "content-type": type } } : void 0;
    return new Response(buf, init).blob();
  });
} });
Object.defineProperty(requestPrototype, "bytes", { value: function() {
  return this.arrayBuffer().then((buf) => new Uint8Array(buf));
} });
Object.defineProperty(requestPrototype, "json", { value: function() {
  if (this[bodyConsumedDirectlyKey]) return rejectBodyUnusable();
  return this.text().then(JSON.parse);
} });
Object.defineProperty(requestPrototype, /* @__PURE__ */ Symbol.for("nodejs.util.inspect.custom"), { value: function(depth, options, inspectFn) {
  return `Request (lightweight) ${inspectFn({
    method: this.method,
    url: this.url,
    headers: this.headers,
    nativeRequest: this[requestCache]
  }, {
    ...options,
    depth: depth == null ? null : depth - 1
  })}`;
} });
Object.setPrototypeOf(requestPrototype, Request$1.prototype);
var newRequest = (incoming, defaultHostname) => {
  const req = Object.create(requestPrototype);
  req[incomingKey] = incoming;
  req[methodKey] = normalizeIncomingMethod(incoming.method);
  const incomingUrl = incoming.url || "";
  if (incomingUrl[0] !== "/" && (incomingUrl.startsWith("http://") || incomingUrl.startsWith("https://"))) {
    if (incoming instanceof import_node_http2.Http2ServerRequest) throw new RequestError("Absolute URL for :path is not allowed in HTTP/2");
    try {
      validateRequestTarget(incomingUrl);
      req[urlKey] = new URL(incomingUrl).href;
    } catch (e) {
      throw new RequestError("Invalid absolute URL", { cause: e });
    }
    return req;
  }
  const host = (incoming instanceof import_node_http2.Http2ServerRequest ? incoming.authority : incoming.headers.host) || defaultHostname;
  if (!host) throw new RequestError("Missing host header");
  let scheme;
  if (incoming instanceof import_node_http2.Http2ServerRequest) {
    scheme = incoming.scheme;
    if (!(scheme === "http" || scheme === "https")) throw new RequestError("Unsupported scheme");
  } else scheme = incoming.socket && incoming.socket.encrypted ? "https" : "http";
  try {
    req[urlKey] = buildUrl(scheme, host, incomingUrl);
  } catch (e) {
    if (e instanceof RequestError) throw e;
    else throw new RequestError("Invalid URL", { cause: e });
  }
  return req;
};
var defaultContentType = "text/plain; charset=UTF-8";
var responseCache = /* @__PURE__ */ Symbol("responseCache");
var getResponseCache = /* @__PURE__ */ Symbol("getResponseCache");
var cacheKey = /* @__PURE__ */ Symbol("cache");
var GlobalResponse = global.Response;
var Response$1 = class Response$12 {
  #body;
  #init;
  static [Symbol.hasInstance](instance) {
    if (this === Response$12) return instance instanceof GlobalResponse || Function.prototype[Symbol.hasInstance].call(this, instance);
    return Function.prototype[Symbol.hasInstance].call(this, instance);
  }
  [getResponseCache]() {
    const cache2 = this[cacheKey];
    const liveHeaders = cache2 && cache2[2] instanceof Headers ? cache2[2] : void 0;
    delete this[cacheKey];
    return this[responseCache] ||= new GlobalResponse(this.#body, liveHeaders ? {
      status: this.#init?.status,
      statusText: this.#init?.statusText,
      headers: liveHeaders
    } : this.#init);
  }
  constructor(body, init) {
    let headers;
    this.#body = body;
    if (init instanceof GlobalResponse) {
      const cachedGlobalResponse = init[responseCache];
      if (cachedGlobalResponse) {
        this.#init = cachedGlobalResponse;
        this[getResponseCache]();
        return;
      }
      this.#init = #init in init ? init.#init : init;
      headers = new Headers(init.headers);
    } else this.#init = init;
    if (body == null || typeof body === "string" || typeof body?.getReader !== "undefined" || body instanceof Blob || body instanceof Uint8Array) this[cacheKey] = [
      init?.status || 200,
      body ?? null,
      headers || init?.headers
    ];
  }
  get headers() {
    const cache2 = this[cacheKey];
    if (cache2) {
      if (!(cache2[2] instanceof Headers)) cache2[2] = new Headers(cache2[2] || (cache2[1] === null ? void 0 : { "content-type": defaultContentType }));
      return cache2[2];
    }
    return this[getResponseCache]().headers;
  }
  get status() {
    return this[cacheKey]?.[0] ?? this[getResponseCache]().status;
  }
  get ok() {
    const status = this.status;
    return status >= 200 && status < 300;
  }
};
[
  "body",
  "bodyUsed",
  "redirected",
  "statusText",
  "trailers",
  "type",
  "url"
].forEach((k) => {
  Object.defineProperty(Response$1.prototype, k, { get() {
    return this[getResponseCache]()[k];
  } });
});
[
  "arrayBuffer",
  "blob",
  "bytes",
  "clone",
  "formData",
  "json",
  "text"
].forEach((k) => {
  Object.defineProperty(Response$1.prototype, k, { value: function() {
    return this[getResponseCache]()[k]();
  } });
});
Object.defineProperty(Response$1.prototype, /* @__PURE__ */ Symbol.for("nodejs.util.inspect.custom"), { value: function(depth, options, inspectFn) {
  return `Response (lightweight) ${inspectFn({
    status: this.status,
    headers: this.headers,
    ok: this.ok,
    nativeResponse: this[responseCache]
  }, {
    ...options,
    depth: depth == null ? null : depth - 1
  })}`;
} });
Object.setPrototypeOf(Response$1, GlobalResponse);
Object.setPrototypeOf(Response$1.prototype, GlobalResponse.prototype);
var validRedirectUrl = /^https?:\/\/[!#-;=?-[\]_a-z~A-Z]+$/;
var parseRedirectUrl = (url) => {
  if (url instanceof URL) return url.href;
  if (validRedirectUrl.test(url)) return url;
  return new URL(url).href;
};
var validRedirectStatuses = /* @__PURE__ */ new Set([
  301,
  302,
  303,
  307,
  308
]);
Object.defineProperty(Response$1, "redirect", {
  value: function redirect(url, status = 302) {
    if (!validRedirectStatuses.has(status)) throw new RangeError("Invalid status code");
    return new Response$1(null, {
      status,
      headers: { location: parseRedirectUrl(url) }
    });
  },
  writable: true,
  configurable: true
});
Object.defineProperty(Response$1, "json", {
  value: function json(data, init) {
    const body = JSON.stringify(data);
    if (body === void 0) throw new TypeError("The data is not JSON serializable");
    const initHeaders = init?.headers;
    let headers;
    if (initHeaders) {
      headers = new Headers(initHeaders);
      if (!headers.has("content-type")) headers.set("content-type", "application/json");
    } else headers = { "content-type": "application/json" };
    return new Response$1(body, {
      status: init?.status ?? 200,
      statusText: init?.statusText,
      headers
    });
  },
  writable: true,
  configurable: true
});
async function readWithoutBlocking(readPromise) {
  return Promise.race([readPromise, Promise.resolve().then(() => Promise.resolve(void 0))]);
}
function writeFromReadableStreamDefaultReader(reader, writable, currentReadPromise) {
  const cancel = (error) => {
    reader.cancel(error).catch(() => {
    });
  };
  const stream = writable.stream;
  if (writable.destroyed || stream?.closed || stream?.destroyed) {
    cancel();
    return reader.closed;
  }
  writable.on("close", cancel);
  writable.on("error", cancel);
  (currentReadPromise ?? reader.read()).then(flow, handleStreamError);
  return reader.closed.finally(() => {
    writable.off("close", cancel);
    writable.off("error", cancel);
  });
  function handleStreamError(error) {
    if (error) writable.destroy(error);
  }
  function onDrain() {
    reader.read().then(flow, handleStreamError);
  }
  function flow({ done, value }) {
    try {
      if (done) writable.end();
      else if (!writable.write(value)) writable.once("drain", onDrain);
      else reader.read().then(flow, handleStreamError);
    } catch (e) {
      handleStreamError(e);
    }
  }
}
function writeFromReadableStream(stream, writable) {
  if (stream.locked) throw new TypeError("ReadableStream is locked.");
  else if (writable.destroyed) {
    stream.cancel().catch(() => {
    });
    return;
  }
  return writeFromReadableStreamDefaultReader(stream.getReader(), writable);
}
var buildOutgoingHttpHeaders = (headers, defaultContentType2) => {
  const res = {};
  if (!(headers instanceof Headers)) headers = new Headers(headers ?? void 0);
  if (headers.has("set-cookie")) {
    const cookies = [];
    for (const [k, v] of headers) if (k === "set-cookie") cookies.push(v);
    else res[k] = v;
    if (cookies.length > 0) res["set-cookie"] = cookies;
  } else for (const [k, v] of headers) res[k] = v;
  if (defaultContentType2) res["content-type"] ??= defaultContentType2;
  return res;
};
var outgoingEnded = /* @__PURE__ */ Symbol("outgoingEnded");
var incomingDraining = /* @__PURE__ */ Symbol("incomingDraining");
var DRAIN_TIMEOUT_MS = 500;
var MAX_DRAIN_BYTES = 64 * 1024 * 1024;
var drainIncoming = (incoming) => {
  const incomingWithDrainState = incoming;
  if (incoming.destroyed || incomingWithDrainState[incomingDraining]) return;
  incomingWithDrainState[incomingDraining] = true;
  if (incoming instanceof import_node_http2.Http2ServerRequest) {
    try {
      incoming.stream?.close?.(import_node_http2.constants.NGHTTP2_NO_ERROR);
    } catch {
    }
    return;
  }
  let bytesRead = 0;
  const cleanup = () => {
    clearTimeout(timer);
    incoming.off("data", onData);
    incoming.off("end", cleanup);
    incoming.off("error", cleanup);
  };
  const forceClose = () => {
    cleanup();
    const socket = incoming.socket;
    if (socket && !socket.destroyed) {
      if (typeof socket.destroySoon === "function") socket.destroySoon();
      else if (typeof socket.destroy === "function") socket.destroy();
    }
  };
  const timer = setTimeout(forceClose, DRAIN_TIMEOUT_MS);
  timer.unref?.();
  const onData = (chunk) => {
    bytesRead += chunk.length;
    if (bytesRead > MAX_DRAIN_BYTES) forceClose();
  };
  incoming.on("data", onData);
  incoming.on("end", cleanup);
  incoming.on("error", cleanup);
  incoming.resume();
};
var makeCloseHandler = (req, incoming, outgoing, needsBodyCleanup) => () => {
  if (incoming.errored) {
    recordBodyBufferedBeforeDisconnect(incoming);
    req[abortRequest](incoming.errored.toString());
  } else if (!outgoing.writableFinished || incoming instanceof import_node_http2.Http2ServerRequest && incoming.aborted) {
    recordBodyBufferedBeforeDisconnect(incoming);
    req[abortRequest]("Client connection prematurely closed.");
  }
  if (needsBodyCleanup && !incoming.readableEnded) setTimeout(() => {
    if (!incoming.readableEnded) setTimeout(() => {
      drainIncoming(incoming);
    });
  });
};
var isImmediateCacheableResponse = (res) => {
  if (!(cacheKey in res)) return false;
  const body = res[cacheKey][1];
  return body === null || typeof body === "string" || body instanceof Uint8Array;
};
var handleRequestError = () => new Response(null, { status: 400 });
var handleFetchError = (e) => new Response(null, { status: e instanceof Error && (e.name === "TimeoutError" || e.constructor.name === "TimeoutError") ? 504 : 500 });
var handleResponseError = (e, outgoing) => {
  const err = e instanceof Error ? e : new Error("unknown error", { cause: e });
  if (err.code === "ERR_STREAM_PREMATURE_CLOSE") console.info("The user aborted a request.");
  else {
    console.error(e);
    if (!outgoing.headersSent) {
      if (outgoing instanceof import_node_http.ServerResponse) outgoing._contentLength = null;
      outgoing.writeHead(500, { "Content-Type": "text/plain" });
    }
    outgoing.end(`Error: ${err.message}`);
    outgoing.destroy(err);
  }
};
var flushHeaders = (outgoing) => {
  if ("flushHeaders" in outgoing && outgoing.writable) outgoing.flushHeaders();
};
var trySetContentLength = (outgoing, status, length) => {
  const http1 = outgoing;
  if (http1._contentLength === null && http1._hasBody && http1.useChunkedEncodingByDefault && !http1._removedContLen && status >= 200 && status !== 204 && status !== 304 && !outgoing.hasHeader("content-length") && !outgoing.hasHeader("transfer-encoding") && !outgoing.hasHeader("trailer")) {
    http1._contentLength = length;
    return true;
  }
  return false;
};
var writeDefaultHeaders = (outgoing, status, length) => {
  if (trySetContentLength(outgoing, status, length)) outgoing.writeHead(status, { "Content-Type": defaultContentType });
  else outgoing.writeHead(status, {
    "Content-Type": defaultContentType,
    "Content-Length": length
  });
};
var responseViaCache = async (res, outgoing) => {
  let [status, body, header] = res[cacheKey];
  if (!header) {
    if (body === null) {
      outgoing.writeHead(status);
      outgoing.end();
    } else if (typeof body === "string") {
      writeDefaultHeaders(outgoing, status, Buffer.byteLength(body));
      outgoing.end(body);
    } else if (body instanceof Uint8Array) {
      writeDefaultHeaders(outgoing, status, body.byteLength);
      outgoing.end(body);
    } else if (body instanceof Blob) {
      writeDefaultHeaders(outgoing, status, body.size);
      outgoing.end(new Uint8Array(await body.arrayBuffer()));
    } else {
      outgoing.writeHead(status, { "Content-Type": defaultContentType });
      flushHeaders(outgoing);
      await writeFromReadableStream(body, outgoing)?.catch((e) => handleResponseError(e, outgoing));
    }
    outgoing[outgoingEnded]?.();
    return;
  }
  let hasContentLength = false;
  let plainHeaders = false;
  let canAutoLength = true;
  if (header instanceof Headers) {
    hasContentLength = header.has("content-length");
    header = buildOutgoingHttpHeaders(header, body === null ? void 0 : defaultContentType);
  } else if (Array.isArray(header)) {
    const headerObj = new Headers(header);
    hasContentLength = headerObj.has("content-length");
    header = buildOutgoingHttpHeaders(headerObj, body === null ? void 0 : defaultContentType);
  } else {
    plainHeaders = true;
    for (const key in header) {
      if (key.length === 14 && key.toLowerCase() === "content-length") {
        hasContentLength = true;
        break;
      }
      if (key.length === 17 && key.toLowerCase() === "transfer-encoding" || key.length === 7 && key.toLowerCase() === "trailer") canAutoLength = false;
    }
  }
  if (!hasContentLength) {
    let length;
    if (typeof body === "string") length = Buffer.byteLength(body);
    else if (body instanceof Uint8Array) length = body.byteLength;
    else if (body instanceof Blob) length = body.size;
    if (length !== void 0 && (!plainHeaders || !canAutoLength || !trySetContentLength(outgoing, status, length))) {
      if (plainHeaders) header = { ...header };
      header["Content-Length"] = length;
    }
  }
  outgoing.writeHead(status, header);
  if (body == null) outgoing.end();
  else if (typeof body === "string" || body instanceof Uint8Array) outgoing.end(body);
  else if (body instanceof Blob) outgoing.end(new Uint8Array(await body.arrayBuffer()));
  else {
    flushHeaders(outgoing);
    await writeFromReadableStream(body, outgoing)?.catch((e) => handleResponseError(e, outgoing));
  }
  outgoing[outgoingEnded]?.();
};
var isPromise = (res) => typeof res.then === "function";
var responseViaResponseObject = async (res, outgoing, options = {}) => {
  if (isPromise(res)) if (options.errorHandler) try {
    res = await res;
  } catch (err) {
    const errRes = await options.errorHandler(err);
    if (!errRes) return;
    res = errRes;
  }
  else res = await res.catch(handleFetchError);
  if (cacheKey in res) return responseViaCache(res, outgoing);
  const resHeaderRecord = buildOutgoingHttpHeaders(res.headers, res.body === null ? void 0 : defaultContentType);
  if (res.body) {
    const reader = res.body.getReader();
    const values = [];
    let done = false;
    let currentReadPromise = void 0;
    if (resHeaderRecord["transfer-encoding"] !== "chunked") {
      let maxReadCount = 2;
      for (let i = 0; i < maxReadCount; i++) {
        currentReadPromise ||= reader.read();
        const chunk = await readWithoutBlocking(currentReadPromise);
        if (!chunk) {
          if (i === 1) {
            await new Promise((resolve) => setTimeout(resolve));
            maxReadCount = 3;
            continue;
          }
          break;
        }
        currentReadPromise = void 0;
        if (chunk.value) values.push(chunk.value);
        if (chunk.done) {
          done = true;
          break;
        }
      }
      if (done && !("content-length" in resHeaderRecord)) resHeaderRecord["content-length"] = values.reduce((acc, value) => acc + value.length, 0);
    }
    outgoing.writeHead(res.status, resHeaderRecord);
    values.forEach((value) => {
      outgoing.write(value);
    });
    if (done) outgoing.end();
    else {
      if (values.length === 0) flushHeaders(outgoing);
      await writeFromReadableStreamDefaultReader(reader, outgoing, currentReadPromise);
    }
  } else if (resHeaderRecord[X_ALREADY_SENT]) {
  } else {
    outgoing.writeHead(res.status, resHeaderRecord);
    outgoing.end();
  }
  outgoing[outgoingEnded]?.();
};
var getRequestListener = (fetchCallback, options = {}) => {
  const autoCleanupIncoming = options.autoCleanupIncoming ?? true;
  if (options.overrideGlobalObjects !== false && global.Request !== Request$1) {
    Object.defineProperty(global, "Request", { value: Request$1 });
    Object.defineProperty(global, "Response", { value: Response$1 });
  }
  return async (incoming, outgoing) => {
    let res, req;
    let needsBodyCleanup = false;
    let closeHandlerAttached = false;
    const ensureCloseHandler = () => {
      if (!req || closeHandlerAttached) return;
      closeHandlerAttached = true;
      outgoing.on("close", makeCloseHandler(req, incoming, outgoing, needsBodyCleanup));
    };
    try {
      req = newRequest(incoming, options.hostname);
      needsBodyCleanup = autoCleanupIncoming && !(incoming.method === "GET" || incoming.method === "HEAD");
      if (needsBodyCleanup) {
        incoming[wrapBodyStream] = true;
        if (incoming instanceof import_node_http2.Http2ServerRequest) outgoing[outgoingEnded] = () => {
          if (!incoming.readableEnded) setTimeout(() => {
            if (!incoming.readableEnded) setTimeout(() => {
              incoming.destroy();
              outgoing.destroy();
            });
          });
        };
      }
      res = fetchCallback(req, {
        incoming,
        outgoing
      });
      if (!isPromise(res) && isImmediateCacheableResponse(res)) {
        if (needsBodyCleanup && !incoming.readableEnded) outgoing.once("finish", () => {
          if (!incoming.readableEnded) drainIncoming(incoming);
        });
        return responseViaCache(res, outgoing);
      }
      ensureCloseHandler();
    } catch (e) {
      if (!res) if (options.errorHandler) {
        ensureCloseHandler();
        res = await options.errorHandler(req ? e : toRequestError(e));
        if (!res) return;
      } else if (!req) res = handleRequestError();
      else res = handleFetchError(e);
      else return handleResponseError(e, outgoing);
    }
    try {
      return await responseViaResponseObject(res, outgoing, options);
    } catch (e) {
      return handleResponseError(e, outgoing);
    }
  };
};
var CloseEvent = globalThis.CloseEvent ?? class extends Event {
  #eventInitDict;
  constructor(type, eventInitDict = {}) {
    super(type, eventInitDict);
    this.#eventInitDict = eventInitDict;
  }
  get wasClean() {
    return this.#eventInitDict.wasClean ?? false;
  }
  get code() {
    return this.#eventInitDict.code ?? 0;
  }
  get reason() {
    return this.#eventInitDict.reason ?? "";
  }
};
var ErrorEvent = globalThis.ErrorEvent ?? class extends Event {
  #eventInitDict;
  constructor(type, eventInitDict = {}) {
    super(type, eventInitDict);
    this.#eventInitDict = eventInitDict;
  }
  get message() {
    return this.#eventInitDict.message ?? "";
  }
  get filename() {
    return this.#eventInitDict.filename ?? "";
  }
  get lineno() {
    return this.#eventInitDict.lineno ?? 0;
  }
  get colno() {
    return this.#eventInitDict.colno ?? 0;
  }
  get error() {
    return this.#eventInitDict.error ?? null;
  }
};
var generateConnectionSymbol = () => /* @__PURE__ */ Symbol("connection");
var CONNECTION_SYMBOL_KEY = /* @__PURE__ */ Symbol("CONNECTION_SYMBOL_KEY");
var WAIT_FOR_WEBSOCKET_SYMBOL = /* @__PURE__ */ Symbol("WAIT_FOR_WEBSOCKET_SYMBOL");
var responseHeadersToSkip = /* @__PURE__ */ new Set([
  "connection",
  "content-length",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "sec-websocket-accept",
  "sec-websocket-extensions",
  "sec-websocket-protocol"
]);
var appendResponseHeaders = (headers, responseHeaders) => {
  if (!responseHeaders) return;
  responseHeaders.forEach((value, key) => {
    if (responseHeadersToSkip.has(key.toLowerCase())) return;
    headers.push(`${key}: ${value}`);
  });
};
var rejectUpgradeRequest = (socket, status, responseHeaders) => {
  if (socket.destroyed) return;
  const responseLines = ["Connection: close", "Content-Length: 0"];
  appendResponseHeaders(responseLines, responseHeaders);
  socket.end(`HTTP/1.1 ${status.toString()} ${import_node_http.STATUS_CODES[status] ?? ""}\r
${responseLines.join("\r\n")}\r
\r
`);
};
var createUpgradeRequest = (request) => {
  const protocol = request.socket.encrypted ? "https" : "http";
  const incomingUrl = request.url ?? "/";
  let url;
  if (incomingUrl[0] !== "/" && (incomingUrl.startsWith("http://") || incomingUrl.startsWith("https://"))) {
    validateRequestTarget(incomingUrl);
    url = new URL(incomingUrl).href;
  } else url = buildUrl(protocol, request.headers.host ?? "localhost", incomingUrl);
  const headers = new Headers();
  for (const key in request.headers) {
    const value = request.headers[key];
    if (!value) continue;
    headers.append(key, Array.isArray(value) ? value[0] : value);
  }
  return new Request(url, { headers });
};
var setupWebSocket = (options) => {
  const { server, fetchCallback, wss } = options;
  const waiterMap = /* @__PURE__ */ new Map();
  wss.on("connection", (ws, request) => {
    const waiter = waiterMap.get(request);
    if (waiter) {
      waiter.resolve(ws);
      waiterMap.delete(request);
    }
  });
  const rejectWaiter = (request) => {
    const waiter = waiterMap.get(request);
    if (waiter) {
      waiterMap.delete(request);
      waiter.reject(/* @__PURE__ */ new Error("WebSocket handshake aborted"));
    }
  };
  const waitForWebSocket = (request, connectionSymbol) => {
    return new Promise((resolve, reject) => {
      waiterMap.set(request, {
        resolve,
        reject,
        connectionSymbol
      });
    });
  };
  server.on("upgrade", async (request, socket, head) => {
    const ignoreSocketError = () => {
    };
    socket.on("error", ignoreSocketError);
    if (request.headers.upgrade?.toLowerCase() !== "websocket") {
      if (server.listenerCount("upgrade") === 1) rejectUpgradeRequest(socket, 400);
      return;
    }
    const reclaimWaiterOnClose = () => rejectWaiter(request);
    socket.once("close", reclaimWaiterOnClose);
    const env2 = {
      incoming: request,
      outgoing: void 0,
      wss,
      [WAIT_FOR_WEBSOCKET_SYMBOL]: waitForWebSocket
    };
    let status = 400;
    let responseHeaders;
    try {
      const response = await fetchCallback(createUpgradeRequest(request), env2);
      if (response instanceof Response) {
        status = response.status;
        responseHeaders = response.headers;
      }
    } catch (error) {
      if (server.listenerCount("upgrade") === 1) rejectUpgradeRequest(socket, error instanceof RequestError ? 400 : 500);
      return;
    }
    if (socket.destroyed) {
      rejectWaiter(request);
      return;
    }
    const waiter = waiterMap.get(request);
    if (!waiter || waiter.connectionSymbol !== env2[CONNECTION_SYMBOL_KEY]) {
      rejectWaiter(request);
      if (server.listenerCount("upgrade") === 1) rejectUpgradeRequest(socket, status, responseHeaders);
      return;
    }
    const addResponseHeaders = (headers) => {
      appendResponseHeaders(headers, responseHeaders);
    };
    wss.on("headers", addResponseHeaders);
    try {
      wss.handleUpgrade(request, socket, head, (ws) => {
        socket.off("close", reclaimWaiterOnClose);
        socket.off("error", ignoreSocketError);
        wss.emit("connection", ws, request);
      });
    } finally {
      wss.off("headers", addResponseHeaders);
    }
  });
  server.on("close", () => {
    wss.close();
  });
};
var upgradeWebSocket = defineWebSocketHelper(async (c, events, options) => {
  if (c.req.header("upgrade")?.toLowerCase() !== "websocket") return;
  const env2 = c.env;
  const waitForWebSocket = env2[WAIT_FOR_WEBSOCKET_SYMBOL];
  if (!waitForWebSocket || !env2.incoming) return new Response(null, { status: 500 });
  const connectionSymbol = generateConnectionSymbol();
  env2[CONNECTION_SYMBOL_KEY] = connectionSymbol;
  (async () => {
    let ws;
    try {
      ws = await waitForWebSocket(env2.incoming, connectionSymbol);
    } catch {
      return;
    }
    const messagesReceivedInStarting = [];
    const bufferMessage = (data, isBinary) => {
      messagesReceivedInStarting.push([data, isBinary]);
    };
    ws.on("message", bufferMessage);
    const ctx2 = {
      binaryType: "arraybuffer",
      close(code, reason) {
        ws.close(code, reason);
      },
      protocol: ws.protocol,
      raw: ws,
      get readyState() {
        return ws.readyState;
      },
      send(source, opts) {
        ws.send(source, { compress: opts?.compress });
      },
      url: new URL(c.req.url)
    };
    try {
      events?.onOpen?.(new Event("open"), ctx2);
    } catch (e) {
      (options?.onError ?? console.error)(e);
    }
    const handleMessage = (data, isBinary) => {
      const datas = Array.isArray(data) ? data : [data];
      for (const data2 of datas) try {
        events?.onMessage?.(new MessageEvent("message", { data: isBinary ? data2 instanceof ArrayBuffer ? data2 : data2.buffer.slice(data2.byteOffset, data2.byteOffset + data2.byteLength) : typeof data2 === "string" ? data2 : Buffer.from(data2).toString("utf-8") }), ctx2);
      } catch (e) {
        (options?.onError ?? console.error)(e);
      }
    };
    ws.off("message", bufferMessage);
    for (const message of messagesReceivedInStarting) handleMessage(...message);
    ws.on("message", (data, isBinary) => {
      handleMessage(data, isBinary);
    });
    ws.on("close", (code, reason) => {
      try {
        events?.onClose?.(new CloseEvent("close", {
          code,
          reason: reason.toString()
        }), ctx2);
      } catch (e) {
        (options?.onError ?? console.error)(e);
      }
    });
    ws.on("error", (error) => {
      try {
        events?.onError?.(new ErrorEvent("error", { error }), ctx2);
      } catch (e) {
        (options?.onError ?? console.error)(e);
      }
    });
  })();
  return new Response();
});
var createAdaptorServer = (options) => {
  const fetchCallback = options.fetch;
  const requestListener = getRequestListener(fetchCallback, {
    hostname: options.hostname,
    overrideGlobalObjects: options.overrideGlobalObjects,
    autoCleanupIncoming: options.autoCleanupIncoming
  });
  const server = (options.createServer || import_node_http.createServer)(options.serverOptions || {}, requestListener);
  if (options.websocket && options.websocket.server) {
    if (options.websocket.server.options.noServer !== true) throw new Error("WebSocket server must be created with { noServer: true } option");
    setupWebSocket({
      server,
      fetchCallback,
      wss: options.websocket.server
    });
  }
  return server;
};
var serve = (options, listeningListener) => {
  const server = createAdaptorServer(options);
  server.listen(options?.port ?? 3e3, options.hostname, () => {
    const serverInfo = server.address();
    listeningListener && listeningListener(serverInfo);
  });
  return server;
};

// node_modules/hono/dist/compose.js
var compose = (middleware, onError, onNotFound) => {
  return (context, next) => {
    let index = -1;
    return dispatch(0);
    async function dispatch(i) {
      if (i <= index) {
        throw new Error("next() called multiple times");
      }
      index = i;
      let res;
      let isError = false;
      let handler;
      if (middleware[i]) {
        handler = middleware[i][0][0];
        context.req.routeIndex = i;
      } else {
        handler = i === middleware.length && next || void 0;
      }
      if (handler) {
        try {
          res = await handler(context, () => dispatch(i + 1));
        } catch (err) {
          if (err instanceof Error && onError) {
            context.error = err;
            res = await onError(err, context);
            isError = true;
          } else {
            throw err;
          }
        }
      } else {
        if (context.finalized === false && onNotFound) {
          res = await onNotFound(context);
        }
      }
      if (res && (context.finalized === false || isError)) {
        context.res = res;
      }
      return context;
    }
  };
};

// node_modules/hono/dist/request/constants.js
var GET_MATCH_RESULT = /* @__PURE__ */ Symbol();

// node_modules/hono/dist/utils/buffer.js
var bufferToFormData = (arrayBuffer, contentType2) => {
  const response = new Response(arrayBuffer, {
    headers: {
      // Normalize the media type (case-insensitive) while keeping parameters like the boundary
      "Content-Type": contentType2.replace(/^[^;]+/, (mediaType) => mediaType.toLowerCase())
    }
  });
  return response.formData();
};

// node_modules/hono/dist/utils/body.js
var MAX_NESTING_DEPTH = 32;
var MAX_NESTED_OBJECTS = 1e4;
var isRawRequest = (request) => "headers" in request;
var parseBody = async (request, options = /* @__PURE__ */ Object.create(null)) => {
  const { all = false, dot = false } = options;
  const headers = isRawRequest(request) ? request.headers : request.raw.headers;
  const contentType2 = headers.get("Content-Type");
  const mediaType = contentType2?.split(";")[0].trim().toLowerCase();
  if (mediaType === "multipart/form-data" || mediaType === "application/x-www-form-urlencoded") {
    return parseFormData(request, { all, dot });
  }
  return {};
};
async function parseFormData(request, options) {
  if (!isRawRequest(request) && request.bodyCache.formData) {
    return convertFormDataToBodyData(
      await request.bodyCache.formData,
      options
    );
  }
  const headers = isRawRequest(request) ? request.headers : request.raw.headers;
  const arrayBuffer = await request.arrayBuffer();
  const formDataPromise = bufferToFormData(arrayBuffer, headers.get("Content-Type") || "");
  if (!isRawRequest(request)) {
    request.bodyCache.formData = formDataPromise;
  }
  const formData = await formDataPromise;
  if (formData) {
    return convertFormDataToBodyData(formData, options);
  }
  return {};
}
function convertFormDataToBodyData(formData, options) {
  const form = /* @__PURE__ */ Object.create(null);
  const nestingState = { count: 0 };
  formData.forEach((value, key) => {
    const shouldParseAllValues = options.all || key.endsWith("[]");
    if (!shouldParseAllValues) {
      form[key] = value;
    } else {
      handleParsingAllValues(form, key, value);
    }
  });
  if (options.dot) {
    Object.entries(form).forEach(([key, value]) => {
      const shouldParseDotValues = key.includes(".");
      if (shouldParseDotValues) {
        handleParsingNestedValues(form, key, value, nestingState);
        delete form[key];
      }
    });
  }
  return form;
}
var handleParsingAllValues = (form, key, value) => {
  if (form[key] !== void 0) {
    if (Array.isArray(form[key])) {
      ;
      form[key].push(value);
    } else {
      form[key] = [form[key], value];
    }
  } else {
    if (!key.endsWith("[]")) {
      form[key] = value;
    } else {
      form[key] = [value];
    }
  }
};
var handleParsingNestedValues = (form, key, value, state) => {
  if (/(?:^|\.)__proto__\./.test(key)) {
    return;
  }
  let nestedForm = form;
  const keys = key.split(".", MAX_NESTING_DEPTH + 2);
  if (keys.length > MAX_NESTING_DEPTH + 1) {
    throwNestingLimitExceeded();
  }
  keys.forEach((key2, index) => {
    if (index === keys.length - 1) {
      nestedForm[key2] = value;
    } else {
      if (!nestedForm[key2] || typeof nestedForm[key2] !== "object" || Array.isArray(nestedForm[key2]) || nestedForm[key2] instanceof File) {
        if (state.count++ >= MAX_NESTED_OBJECTS) {
          throwNestingLimitExceeded();
        }
        nestedForm[key2] = /* @__PURE__ */ Object.create(null);
      }
      nestedForm = nestedForm[key2];
    }
  });
};
var throwNestingLimitExceeded = () => {
  throw new Error("Nesting limit exceeded");
};

// node_modules/hono/dist/utils/url.js
var splitPath = (path) => {
  const paths = path.split("/");
  if (paths[0] === "") {
    paths.shift();
  }
  return paths;
};
var splitRoutingPath = (routePath) => {
  const { groups, path } = extractGroupsFromPath(routePath);
  const paths = splitPath(path);
  return replaceGroupMarks(paths, groups);
};
var extractGroupsFromPath = (path) => {
  const groups = [];
  path = path.replace(/\{[^}]+\}/g, (match2, index) => {
    const mark = `@${index}`;
    groups.push([mark, match2]);
    return mark;
  });
  return { groups, path };
};
var replaceGroupMarks = (paths, groups) => {
  for (let i = groups.length - 1; i >= 0; i--) {
    const [mark] = groups[i];
    for (let j = paths.length - 1; j >= 0; j--) {
      if (paths[j].includes(mark)) {
        paths[j] = paths[j].replace(mark, groups[i][1]);
        break;
      }
    }
  }
  return paths;
};
var patternCache = {};
var getPattern = (label, next) => {
  if (label === "*") {
    return "*";
  }
  const match2 = label.match(/^\:([^\{\}]+)(?:\{(.+)\})?$/);
  if (match2) {
    const cacheKey2 = `${label}#${next}`;
    if (!patternCache[cacheKey2]) {
      if (match2[2]) {
        patternCache[cacheKey2] = next && next[0] !== ":" && next[0] !== "*" ? [cacheKey2, match2[1], new RegExp(`^${match2[2]}(?=/${next})`)] : [label, match2[1], new RegExp(`^${match2[2]}$`)];
      } else {
        patternCache[cacheKey2] = [label, match2[1], true];
      }
    }
    return patternCache[cacheKey2];
  }
  return null;
};
var tryDecode = (str, decoder) => {
  try {
    return decoder(str);
  } catch {
    return str.replace(/(?:%[0-9A-Fa-f]{2})+/g, (match2) => {
      try {
        return decoder(match2);
      } catch {
        return match2;
      }
    });
  }
};
var tryDecodeURI = (str) => tryDecode(str, decodeURI);
var getPath = (request) => {
  const url = request.url;
  const start = url.indexOf("/", url.indexOf(":") + 4);
  let i = start;
  for (; i < url.length; i++) {
    const charCode = url.charCodeAt(i);
    if (charCode === 37) {
      const queryIndex = url.indexOf("?", i);
      const hashIndex = url.indexOf("#", i);
      const end = queryIndex === -1 ? hashIndex === -1 ? void 0 : hashIndex : hashIndex === -1 ? queryIndex : Math.min(queryIndex, hashIndex);
      const path = url.slice(start, end);
      return tryDecodeURI(path.includes("%25") ? path.replace(/%25/g, "%2525") : path);
    } else if (charCode === 63 || charCode === 35) {
      break;
    }
  }
  return url.slice(start, i);
};
var getPathNoStrict = (request) => {
  const result = getPath(request);
  return result.length > 1 && result.at(-1) === "/" ? result.slice(0, -1) : result;
};
var mergePath = (base, sub, ...rest) => {
  if (rest.length) {
    sub = mergePath(sub, ...rest);
  }
  return `${base?.[0] === "/" ? "" : "/"}${base}${sub === "/" ? "" : `${base?.at(-1) === "/" ? "" : "/"}${sub?.[0] === "/" ? sub.slice(1) : sub}`}`;
};
var checkOptionalParameter = (path) => {
  if (path.charCodeAt(path.length - 1) !== 63 || !path.includes(":")) {
    return null;
  }
  const segments = path.split("/");
  const results = [];
  let basePath = "";
  segments.forEach((segment) => {
    if (segment !== "" && !/\:/.test(segment)) {
      basePath += "/" + segment;
    } else if (/\:/.test(segment)) {
      if (segment.charCodeAt(segment.length - 1) === 63) {
        if (results.length === 0 && basePath === "") {
          results.push("/");
        } else {
          results.push(basePath);
        }
        const optionalSegment = segment.slice(0, -1);
        basePath += "/" + optionalSegment;
        results.push(basePath);
      } else {
        basePath += "/" + segment;
      }
    }
  });
  return results.filter((v, i, a) => a.indexOf(v) === i);
};
var tryDecodeURIComponent = (str) => str.indexOf("%") !== -1 ? tryDecode(str, decodeURIComponent_) : str;
var _decodeURI = (value) => {
  if (value.indexOf("+") !== -1) {
    value = value.replace(/\+/g, " ");
  }
  return tryDecodeURIComponent(value);
};
var _getQueryParam = (url, key, multiple) => {
  const hashIndex = url.indexOf("#", 8);
  if (hashIndex !== -1) {
    url = url.slice(0, hashIndex);
  }
  let encoded;
  if (!multiple && key && key.indexOf("%") === -1 && key.indexOf("+") === -1) {
    let keyIndex2 = url.indexOf("?", 8);
    if (keyIndex2 === -1) {
      return void 0;
    }
    if (!url.startsWith(key, keyIndex2 + 1)) {
      keyIndex2 = url.indexOf(`&${key}`, keyIndex2 + 1);
    }
    while (keyIndex2 !== -1) {
      const trailingKeyCode = url.charCodeAt(keyIndex2 + key.length + 1);
      if (trailingKeyCode === 61) {
        const valueIndex = keyIndex2 + key.length + 2;
        const endIndex = url.indexOf("&", valueIndex);
        return _decodeURI(url.slice(valueIndex, endIndex === -1 ? void 0 : endIndex));
      } else if (trailingKeyCode == 38 || isNaN(trailingKeyCode)) {
        return "";
      }
      keyIndex2 = url.indexOf(`&${key}`, keyIndex2 + 1);
    }
    encoded = /[%+]/.test(url);
    if (!encoded) {
      return void 0;
    }
  }
  const results = /* @__PURE__ */ Object.create(null);
  encoded ??= /[%+]/.test(url);
  let keyIndex = url.indexOf("?", 8);
  while (keyIndex !== -1) {
    const nextKeyIndex = url.indexOf("&", keyIndex + 1);
    let valueIndex = url.indexOf("=", keyIndex);
    if (valueIndex > nextKeyIndex && nextKeyIndex !== -1) {
      valueIndex = -1;
    }
    let name = url.slice(
      keyIndex + 1,
      valueIndex === -1 ? nextKeyIndex === -1 ? void 0 : nextKeyIndex : valueIndex
    );
    if (encoded) {
      name = _decodeURI(name);
    }
    keyIndex = nextKeyIndex;
    if (name === "") {
      continue;
    }
    let value;
    if (valueIndex === -1) {
      value = "";
    } else {
      value = url.slice(valueIndex + 1, nextKeyIndex === -1 ? void 0 : nextKeyIndex);
      if (encoded) {
        value = _decodeURI(value);
      }
    }
    if (multiple) {
      if (!(results[name] && Array.isArray(results[name]))) {
        results[name] = [];
      }
      ;
      results[name].push(value);
    } else {
      results[name] ??= value;
    }
  }
  return key ? results[key] : results;
};
var getQueryParam = _getQueryParam;
var getQueryParams = (url, key) => {
  return _getQueryParam(url, key, true);
};
var decodeURIComponent_ = decodeURIComponent;

// node_modules/hono/dist/request.js
var HonoRequest = class {
  /**
   * `.raw` can get the raw Request object.
   *
   * @see {@link https://hono.dev/docs/api/request#raw}
   *
   * @example
   * ```ts
   * // For Cloudflare Workers
   * app.post('/', async (c) => {
   *   const metadata = c.req.raw.cf?.hostMetadata?
   *   ...
   * })
   * ```
   */
  raw;
  #validatedData;
  // Short name of validatedData
  #matchResult;
  routeIndex = 0;
  /**
   * `.path` can get the pathname of the request.
   *
   * @see {@link https://hono.dev/docs/api/request#path}
   *
   * @example
   * ```ts
   * app.get('/about/me', (c) => {
   *   const pathname = c.req.path // `/about/me`
   * })
   * ```
   */
  path;
  bodyCache = {};
  constructor(request, path = "/", matchResult = [[]]) {
    this.raw = request;
    this.path = path;
    this.#matchResult = matchResult;
  }
  param(key) {
    return key ? this.#getDecodedParam(key) : this.#getAllDecodedParams();
  }
  #getDecodedParam(key) {
    const paramKey = this.#matchResult[0][this.routeIndex]?.[1][key];
    const param = this.#getParamValue(paramKey);
    return param && tryDecodeURIComponent(param);
  }
  #getAllDecodedParams() {
    const decoded = {};
    const keys = Object.keys(this.#matchResult[0][this.routeIndex]?.[1] ?? {});
    for (const key of keys) {
      const value = this.#getParamValue(this.#matchResult[0][this.routeIndex][1][key]);
      if (value !== void 0) {
        decoded[key] = tryDecodeURIComponent(value);
      }
    }
    return decoded;
  }
  #getParamValue(paramKey) {
    return this.#matchResult[1] ? this.#matchResult[1][paramKey] : paramKey;
  }
  query(key) {
    return getQueryParam(this.url, key);
  }
  queries(key) {
    return getQueryParams(this.url, key);
  }
  header(name) {
    if (name) {
      return this.raw.headers.get(name) ?? void 0;
    }
    const headerData = /* @__PURE__ */ Object.create(null);
    this.raw.headers.forEach((value, key) => {
      headerData[key] = value;
    });
    return headerData;
  }
  async parseBody(options) {
    return parseBody(this, options);
  }
  #cachedBody = (key) => {
    const { bodyCache, raw: raw2 } = this;
    const cachedBody = bodyCache[key];
    if (cachedBody) {
      return cachedBody;
    }
    for (const anyCachedKey in bodyCache) {
      return bodyCache[anyCachedKey].then((body) => {
        if (anyCachedKey === "json") {
          body = JSON.stringify(body);
        }
        return new Response(body)[key]();
      });
    }
    return bodyCache[key] = raw2[key]();
  };
  /**
   * `.json()` can parse Request body of type `application/json`
   *
   * @see {@link https://hono.dev/docs/api/request#json}
   *
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.json()
   * })
   * ```
   */
  json() {
    return this.#cachedBody("text").then((text) => JSON.parse(text));
  }
  /**
   * `.text()` can parse Request body of type `text/plain`
   *
   * @see {@link https://hono.dev/docs/api/request#text}
   *
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.text()
   * })
   * ```
   */
  text() {
    return this.#cachedBody("text");
  }
  /**
   * `.arrayBuffer()` parse Request body as an `ArrayBuffer`
   *
   * @see {@link https://hono.dev/docs/api/request#arraybuffer}
   *
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.arrayBuffer()
   * })
   * ```
   */
  arrayBuffer() {
    return this.#cachedBody("arrayBuffer");
  }
  /**
   * `.bytes()` parses the request body as a `Uint8Array`.
   *
   * @see {@link https://hono.dev/docs/api/request#bytes}
   *
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.bytes()
   * })
   * ```
   */
  bytes() {
    return this.#cachedBody("arrayBuffer").then((buffer) => new Uint8Array(buffer));
  }
  /**
   * Parses the request body as a `Blob`.
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.blob();
   * });
   * ```
   * @see https://hono.dev/docs/api/request#blob
   */
  blob() {
    return this.#cachedBody("blob");
  }
  /**
   * Parses the request body as `FormData`.
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.formData();
   * });
   * ```
   * @see https://hono.dev/docs/api/request#formdata
   */
  formData() {
    return this.#cachedBody("formData");
  }
  /**
   * Adds validated data to the request.
   *
   * @param target - The target of the validation.
   * @param data - The validated data to add.
   */
  addValidatedData(target, data) {
    ;
    (this.#validatedData ??= {})[target] = data;
  }
  valid(target) {
    return this.#validatedData?.[target];
  }
  /**
   * `.url()` can get the request url strings.
   *
   * @see {@link https://hono.dev/docs/api/request#url}
   *
   * @example
   * ```ts
   * app.get('/about/me', (c) => {
   *   const url = c.req.url // `http://localhost:8787/about/me`
   *   ...
   * })
   * ```
   */
  get url() {
    return this.raw.url;
  }
  /**
   * `.method()` can get the method name of the request.
   *
   * @see {@link https://hono.dev/docs/api/request#method}
   *
   * @example
   * ```ts
   * app.get('/about/me', (c) => {
   *   const method = c.req.method // `GET`
   * })
   * ```
   */
  get method() {
    return this.raw.method;
  }
  get [GET_MATCH_RESULT]() {
    return this.#matchResult;
  }
  /**
   * `.matchedRoutes()` can return a matched route in the handler
   *
   * @deprecated
   *
   * Use matchedRoutes helper defined in "hono/route" instead.
   *
   * @see {@link https://hono.dev/docs/api/request#matchedroutes}
   *
   * @example
   * ```ts
   * app.use('*', async function logger(c, next) {
   *   await next()
   *   c.req.matchedRoutes.forEach(({ handler, method, path }, i) => {
   *     const name = handler.name || (handler.length < 2 ? '[handler]' : '[middleware]')
   *     console.log(
   *       method,
   *       ' ',
   *       path,
   *       ' '.repeat(Math.max(10 - path.length, 0)),
   *       name,
   *       i === c.req.routeIndex ? '<- respond from here' : ''
   *     )
   *   })
   * })
   * ```
   */
  get matchedRoutes() {
    return this.#matchResult[0].map(([[, route]]) => route);
  }
  /**
   * `routePath()` can retrieve the path registered within the handler
   *
   * @deprecated
   *
   * Use routePath helper defined in "hono/route" instead.
   *
   * @see {@link https://hono.dev/docs/api/request#routepath}
   *
   * @example
   * ```ts
   * app.get('/posts/:id', (c) => {
   *   return c.json({ path: c.req.routePath })
   * })
   * ```
   */
  get routePath() {
    return this.#matchResult[0].map(([[, route]]) => route)[this.routeIndex].path;
  }
};

// node_modules/hono/dist/utils/html.js
var HtmlEscapedCallbackPhase = {
  Stringify: 1,
  BeforeStream: 2,
  Stream: 3
};
var raw = (value, callbacks) => {
  const escapedString = new String(value);
  escapedString.isEscaped = true;
  escapedString.callbacks = callbacks;
  return escapedString;
};
var resolveCallback = async (str, phase, preserveCallbacks, context, buffer) => {
  if (typeof str === "object" && !(str instanceof String)) {
    if (!(str instanceof Promise)) {
      str = str.toString();
    }
    if (str instanceof Promise) {
      str = await str;
    }
  }
  const callbacks = str.callbacks;
  if (!callbacks?.length) {
    return Promise.resolve(str);
  }
  if (buffer) {
    buffer[0] += str;
  } else {
    buffer = [str];
  }
  const resStr = Promise.all(callbacks.map((c) => c({ phase, buffer, context }))).then(
    (res) => Promise.all(
      res.filter(Boolean).map((str2) => resolveCallback(str2, phase, false, context, buffer))
    ).then(() => buffer[0])
  );
  if (preserveCallbacks) {
    return raw(await resStr, callbacks);
  } else {
    return resStr;
  }
};

// node_modules/hono/dist/context.js
var TEXT_PLAIN = "text/plain; charset=UTF-8";
var setDefaultContentType = (contentType2, headers) => {
  return {
    "Content-Type": contentType2,
    ...headers
  };
};
var createResponseInstance = (body, init) => new Response(body, init);
var Context = class {
  #rawRequest;
  #req;
  /**
   * `.env` can get bindings (environment variables, secrets, KV namespaces, D1 database, R2 bucket etc.) in Cloudflare Workers.
   *
   * @see {@link https://hono.dev/docs/api/context#env}
   *
   * @example
   * ```ts
   * // Environment object for Cloudflare Workers
   * app.get('*', async c => {
   *   const counter = c.env.COUNTER
   * })
   * ```
   */
  env = {};
  #var;
  finalized = false;
  /**
   * `.error` can get the error object from the middleware if the Handler throws an error.
   *
   * @see {@link https://hono.dev/docs/api/context#error}
   *
   * @example
   * ```ts
   * app.use('*', async (c, next) => {
   *   await next()
   *   if (c.error) {
   *     // do something...
   *   }
   * })
   * ```
   */
  error;
  #status;
  #executionCtx;
  #res;
  #layout;
  #renderer;
  #notFoundHandler;
  #preparedHeaders;
  #matchResult;
  #path;
  /**
   * Creates an instance of the Context class.
   *
   * @param req - The Request object.
   * @param options - Optional configuration options for the context.
   */
  constructor(req, options) {
    this.#rawRequest = req;
    if (options) {
      this.#executionCtx = options.executionCtx;
      this.env = options.env;
      this.#notFoundHandler = options.notFoundHandler;
      this.#path = options.path;
      this.#matchResult = options.matchResult;
    }
  }
  /**
   * `.req` is the instance of {@link HonoRequest}.
   */
  get req() {
    this.#req ??= new HonoRequest(this.#rawRequest, this.#path, this.#matchResult);
    return this.#req;
  }
  /**
   * @see {@link https://hono.dev/docs/api/context#event}
   * The FetchEvent associated with the current request.
   *
   * @throws Will throw an error if the context does not have a FetchEvent.
   */
  get event() {
    if (this.#executionCtx && "respondWith" in this.#executionCtx) {
      return this.#executionCtx;
    } else {
      throw Error("This context has no FetchEvent");
    }
  }
  /**
   * @see {@link https://hono.dev/docs/api/context#executionctx}
   * The ExecutionContext associated with the current request.
   *
   * @throws Will throw an error if the context does not have an ExecutionContext.
   */
  get executionCtx() {
    if (this.#executionCtx) {
      return this.#executionCtx;
    } else {
      throw Error("This context has no ExecutionContext");
    }
  }
  /**
   * @see {@link https://hono.dev/docs/api/context#res}
   * The Response object for the current request.
   */
  get res() {
    return this.#res ||= createResponseInstance(null, {
      headers: this.#preparedHeaders ??= new Headers()
    });
  }
  /**
   * Sets the Response object for the current request.
   *
   * @param _res - The Response object to set.
   */
  set res(_res) {
    if (this.#res && _res) {
      _res = createResponseInstance(_res.body, _res);
      for (const [k, v] of this.#res.headers.entries()) {
        if (k === "content-type") {
          continue;
        }
        if (k === "set-cookie") {
          const cookies = this.#res.headers.getSetCookie();
          _res.headers.delete("set-cookie");
          for (const cookie of cookies) {
            _res.headers.append("set-cookie", cookie);
          }
        } else {
          _res.headers.set(k, v);
        }
      }
    }
    this.#res = _res;
    this.finalized = true;
  }
  /**
   * `.render()` can create a response within a layout.
   *
   * @see {@link https://hono.dev/docs/api/context#render-setrenderer}
   *
   * @example
   * ```ts
   * app.get('/', (c) => {
   *   return c.render('Hello!')
   * })
   * ```
   */
  render = (...args) => {
    this.#renderer ??= (content) => this.html(content);
    return this.#renderer(...args);
  };
  /**
   * Sets the layout for the response.
   *
   * @param layout - The layout to set.
   * @returns The layout function.
   */
  setLayout = (layout) => this.#layout = layout;
  /**
   * Gets the current layout for the response.
   *
   * @returns The current layout function.
   */
  getLayout = () => this.#layout;
  /**
   * `.setRenderer()` can set the layout in the custom middleware.
   *
   * @see {@link https://hono.dev/docs/api/context#render-setrenderer}
   *
   * @example
   * ```tsx
   * app.use('*', async (c, next) => {
   *   c.setRenderer((content) => {
   *     return c.html(
   *       <html>
   *         <body>
   *           <p>{content}</p>
   *         </body>
   *       </html>
   *     )
   *   })
   *   await next()
   * })
   * ```
   */
  setRenderer = (renderer) => {
    this.#renderer = renderer;
  };
  /**
   * `.header()` can set headers.
   *
   * @see {@link https://hono.dev/docs/api/context#header}
   *
   * @example
   * ```ts
   * app.get('/welcome', (c) => {
   *   // Set headers
   *   c.header('X-Message', 'Hello!')
   *   c.header('Content-Type', 'text/plain')
   *
   *   // Append multiple headers using the append option (e.g. Vary)
   *   c.header('Vary', 'Accept-Encoding', { append: true })
   *   c.header('Vary', 'User-Agent', { append: true })
   *
   *   return c.body('Thank you for coming')
   * })
   * ```
   */
  header = (name, value, options) => {
    if (this.finalized) {
      this.#res = createResponseInstance(this.#res.body, this.#res);
    }
    const headers = this.#res ? this.#res.headers : this.#preparedHeaders ??= new Headers();
    if (value === void 0) {
      headers.delete(name);
    } else if (options?.append) {
      headers.append(name, value);
    } else {
      headers.set(name, value);
    }
  };
  status = (status) => {
    this.#status = status;
  };
  /**
   * `.set()` can set the value specified by the key.
   *
   * @see {@link https://hono.dev/docs/api/context#set-get}
   *
   * @example
   * ```ts
   * app.use('*', async (c, next) => {
   *   c.set('message', 'Hono is hot!!')
   *   await next()
   * })
   * ```
   */
  set = (key, value) => {
    this.#var ??= /* @__PURE__ */ new Map();
    this.#var.set(key, value);
  };
  /**
   * `.get()` can use the value specified by the key.
   *
   * @see {@link https://hono.dev/docs/api/context#set-get}
   *
   * @example
   * ```ts
   * app.get('/', (c) => {
   *   const message = c.get('message')
   *   return c.text(`The message is "${message}"`)
   * })
   * ```
   */
  get = (key) => {
    return this.#var ? this.#var.get(key) : void 0;
  };
  /**
   * `.var` can access the value of a variable.
   *
   * @see {@link https://hono.dev/docs/api/context#var}
   *
   * @example
   * ```ts
   * const result = c.var.client.oneMethod()
   * ```
   */
  // c.var.propName is a read-only
  get var() {
    if (!this.#var) {
      return {};
    }
    return Object.fromEntries(this.#var);
  }
  #newResponse(data, arg, headers) {
    let responseHeaders = this.#res ? new Headers(this.#res.headers) : this.#preparedHeaders;
    if (typeof arg === "object" && arg.headers) {
      responseHeaders ??= new Headers();
      for (const [key, value] of new Headers(arg.headers)) {
        if (key === "set-cookie") {
          responseHeaders.append(key, value);
        } else {
          responseHeaders.set(key, value);
        }
      }
    }
    if (headers) {
      if (!responseHeaders) {
        let count = 0;
        for (const k in headers) {
          if (++count > 1 || typeof headers[k] !== "string") {
            responseHeaders = new Headers();
            break;
          }
        }
      }
      if (responseHeaders) {
        for (const k in headers) {
          const v = headers[k];
          if (typeof v === "string") {
            responseHeaders.set(k, v);
          } else {
            responseHeaders.delete(k);
            for (const v2 of v) {
              responseHeaders.append(k, v2);
            }
          }
        }
      }
    }
    const status = typeof arg === "number" ? arg : arg?.status ?? this.#status;
    return createResponseInstance(data, {
      status,
      headers: responseHeaders ?? headers
    });
  }
  newResponse = (...args) => this.#newResponse(...args);
  /**
   * `.body()` can return the HTTP response.
   * You can set headers with `.header()` and set HTTP status code with `.status`.
   * This can also be set in `.text()`, `.json()` and so on.
   *
   * @see {@link https://hono.dev/docs/api/context#body}
   *
   * @example
   * ```ts
   * app.get('/welcome', (c) => {
   *   // Set headers
   *   c.header('X-Message', 'Hello!')
   *   c.header('Content-Type', 'text/plain')
   *   // Set HTTP status code
   *   c.status(201)
   *
   *   // Return the response body
   *   return c.body('Thank you for coming')
   * })
   * ```
   */
  body = (data, arg, headers) => this.#newResponse(data, arg, headers);
  /**
   * `.text()` can render text as `Content-Type:text/plain`.
   *
   * @see {@link https://hono.dev/docs/api/context#text}
   *
   * @example
   * ```ts
   * app.get('/say', (c) => {
   *   return c.text('Hello!')
   * })
   * ```
   */
  text = (text, arg, headers) => {
    return !this.#preparedHeaders && !this.#status && !arg && !headers && !this.finalized ? new Response(text) : this.#newResponse(
      text,
      arg,
      setDefaultContentType(TEXT_PLAIN, headers)
    );
  };
  /**
   * `.json()` can render JSON as `Content-Type:application/json`.
   *
   * @see {@link https://hono.dev/docs/api/context#json}
   *
   * @example
   * ```ts
   * app.get('/api', (c) => {
   *   return c.json({ message: 'Hello!' })
   * })
   * ```
   */
  json = (object, arg, headers) => {
    return this.#newResponse(
      JSON.stringify(object),
      arg,
      setDefaultContentType("application/json", headers)
    );
  };
  html = (html, arg, headers) => {
    const res = (html2) => this.#newResponse(html2, arg, setDefaultContentType("text/html; charset=UTF-8", headers));
    return typeof html === "object" ? resolveCallback(html, HtmlEscapedCallbackPhase.Stringify, false, {}).then(res) : res(html);
  };
  /**
   * `.redirect()` can Redirect, default status code is 302.
   *
   * @see {@link https://hono.dev/docs/api/context#redirect}
   *
   * @example
   * ```ts
   * app.get('/redirect', (c) => {
   *   return c.redirect('/')
   * })
   * app.get('/redirect-permanently', (c) => {
   *   return c.redirect('/', 301)
   * })
   * ```
   */
  redirect = (location, status) => {
    const locationString = String(location);
    this.header(
      "Location",
      // Multibyes should be encoded
      // eslint-disable-next-line no-control-regex
      !/[^\x00-\xFF]/.test(locationString) ? locationString : encodeURI(locationString)
    );
    return this.newResponse(null, status ?? 302);
  };
  /**
   * `.notFound()` can return the Not Found Response.
   *
   * @see {@link https://hono.dev/docs/api/context#notfound}
   *
   * @example
   * ```ts
   * app.get('/notfound', (c) => {
   *   return c.notFound()
   * })
   * ```
   */
  notFound = () => {
    this.#notFoundHandler ??= () => createResponseInstance();
    return this.#notFoundHandler(this);
  };
};

// node_modules/hono/dist/router.js
var METHOD_NAME_ALL = "ALL";
var METHOD_NAME_ALL_LOWERCASE = "all";
var METHODS = ["get", "post", "put", "delete", "options", "patch", "query"];
var MESSAGE_MATCHER_IS_ALREADY_BUILT = "Can not add a route since the matcher is already built.";
var UnsupportedPathError = class extends Error {
};

// node_modules/hono/dist/utils/constants.js
var COMPOSED_HANDLER = "__COMPOSED_HANDLER";

// node_modules/hono/dist/hono-base.js
var notFoundHandler = (c) => {
  return c.text("404 Not Found", 404);
};
var errorHandler = (err, c) => {
  if ("getResponse" in err) {
    const res = err.getResponse();
    return c.newResponse(res.body, res);
  }
  console.error(err);
  return c.text("Internal Server Error", 500);
};
var Hono = class _Hono {
  get;
  post;
  put;
  delete;
  options;
  patch;
  query;
  all;
  on;
  use;
  /*
    This class is like an abstract class and does not have a router.
    To use it, inherit the class and implement router in the constructor.
  */
  router;
  getPath;
  // Cannot use `#` because it requires visibility at JavaScript runtime.
  _basePath = "/";
  #path = "/";
  routes = [];
  constructor(options = {}) {
    const allMethods = [...METHODS, METHOD_NAME_ALL_LOWERCASE];
    allMethods.forEach((method) => {
      this[method] = (args1, ...args) => {
        if (typeof args1 === "string") {
          this.#path = args1;
        } else {
          this.#addRoute(method, this.#path, args1);
        }
        args.forEach((handler) => {
          this.#addRoute(method, this.#path, handler);
        });
        return this;
      };
    });
    this.on = (method, path, ...handlers) => {
      for (const p of [path].flat()) {
        this.#path = p;
        for (const m of [method].flat()) {
          handlers.map((handler) => {
            this.#addRoute(m.toUpperCase(), this.#path, handler);
          });
        }
      }
      return this;
    };
    this.use = (arg1, ...handlers) => {
      if (typeof arg1 === "string") {
        this.#path = arg1;
      } else {
        this.#path = "*";
        handlers.unshift(arg1);
      }
      handlers.forEach((handler) => {
        this.#addRoute(METHOD_NAME_ALL, this.#path, handler);
      });
      return this;
    };
    const { strict, ...optionsWithoutStrict } = options;
    Object.assign(this, optionsWithoutStrict);
    this.getPath = strict ?? true ? options.getPath ?? getPath : getPathNoStrict;
  }
  #clone() {
    const clone = new _Hono({
      router: this.router,
      getPath: this.getPath
    });
    clone.errorHandler = this.errorHandler;
    clone.#notFoundHandler = this.#notFoundHandler;
    clone.routes = this.routes;
    return clone;
  }
  #notFoundHandler = notFoundHandler;
  // Cannot use `#` because it requires visibility at JavaScript runtime.
  errorHandler = errorHandler;
  /**
   * `.route()` allows grouping other Hono instance in routes.
   *
   * @see {@link https://hono.dev/docs/api/routing#grouping}
   *
   * @param {string} path - base Path
   * @param {Hono} app - other Hono instance
   * @returns {Hono} routed Hono instance
   *
   * @example
   * ```ts
   * const app = new Hono()
   * const app2 = new Hono()
   *
   * app2.get("/user", (c) => c.text("user"))
   * app.route("/api", app2) // GET /api/user
   * ```
   */
  route(path, app2) {
    const subApp = this.basePath(path);
    app2.routes.map((r) => {
      let handler;
      if (app2.errorHandler === errorHandler) {
        handler = r.handler;
      } else {
        handler = async (c, next) => (await compose([], app2.errorHandler)(c, () => r.handler(c, next))).res;
        handler[COMPOSED_HANDLER] = r.handler;
      }
      subApp.#addRoute(r.method, r.path, handler, r.basePath);
    });
    return this;
  }
  /**
   * `.basePath()` allows base paths to be specified.
   *
   * @see {@link https://hono.dev/docs/api/routing#base-path}
   *
   * @param {string} path - base Path
   * @returns {Hono} changed Hono instance
   *
   * @example
   * ```ts
   * const api = new Hono().basePath('/api')
   * ```
   */
  basePath(path) {
    const subApp = this.#clone();
    subApp._basePath = mergePath(this._basePath, path);
    return subApp;
  }
  /**
   * `.onError()` handles an error and returns a customized Response.
   *
   * @see {@link https://hono.dev/docs/api/hono#error-handling}
   *
   * @param {ErrorHandler} handler - request Handler for error
   * @returns {Hono} changed Hono instance
   *
   * @example
   * ```ts
   * app.onError((err, c) => {
   *   console.error(`${err}`)
   *   return c.text('Custom Error Message', 500)
   * })
   * ```
   */
  onError = (handler) => {
    this.errorHandler = handler;
    return this;
  };
  /**
   * `.notFound()` allows you to customize a Not Found Response.
   *
   * @see {@link https://hono.dev/docs/api/hono#not-found}
   *
   * @param {NotFoundHandler} handler - request handler for not-found
   * @returns {Hono} changed Hono instance
   *
   * @example
   * ```ts
   * app.notFound((c) => {
   *   return c.text('Custom 404 Message', 404)
   * })
   * ```
   */
  notFound = (handler) => {
    this.#notFoundHandler = handler;
    return this;
  };
  /**
   * `.mount()` allows you to mount applications built with other frameworks into your Hono application.
   *
   * @see {@link https://hono.dev/docs/api/hono#mount}
   *
   * @param {string} path - base Path
   * @param {Function} applicationHandler - other Request Handler
   * @param {MountOptions} [options] - options of `.mount()`
   * @returns {Hono} mounted Hono instance
   *
   * @example
   * ```ts
   * import { Router as IttyRouter } from 'itty-router'
   * import { Hono } from 'hono'
   * // Create itty-router application
   * const ittyRouter = IttyRouter()
   * // GET /itty-router/hello
   * ittyRouter.get('/hello', () => new Response('Hello from itty-router'))
   *
   * const app = new Hono()
   * app.mount('/itty-router', ittyRouter.handle)
   * ```
   *
   * @example
   * ```ts
   * const app = new Hono()
   * // Send the request to another application without modification.
   * app.mount('/app', anotherApp, {
   *   replaceRequest: (req) => req,
   * })
   * ```
   */
  mount(path, applicationHandler, options) {
    let replaceRequest;
    let optionHandler;
    if (options) {
      if (typeof options === "function") {
        optionHandler = options;
      } else {
        optionHandler = options.optionHandler;
        if (options.replaceRequest === false) {
          replaceRequest = (request) => request;
        } else {
          replaceRequest = options.replaceRequest;
        }
      }
    }
    const getOptions = optionHandler ? (c) => {
      const options2 = optionHandler(c);
      return Array.isArray(options2) ? options2 : [options2];
    } : (c) => {
      let executionContext = void 0;
      try {
        executionContext = c.executionCtx;
      } catch {
      }
      return [c.env, executionContext];
    };
    replaceRequest ||= (() => {
      const mergedPath = mergePath(this._basePath, path);
      const pathPrefixLength = mergedPath === "/" ? 0 : mergedPath.length;
      return (request) => {
        const url = new URL(request.url);
        url.pathname = this.getPath(request).slice(pathPrefixLength) || "/";
        return new Request(url, request);
      };
    })();
    const handler = async (c, next) => {
      const res = await applicationHandler(replaceRequest(c.req.raw), ...getOptions(c));
      if (res) {
        return res;
      }
      await next();
    };
    this.#addRoute(METHOD_NAME_ALL, mergePath(path, "*"), handler);
    return this;
  }
  #addRoute(method, path, handler, baseRoutePath) {
    method = method.toUpperCase();
    path = mergePath(this._basePath, path);
    const r = {
      basePath: baseRoutePath !== void 0 ? mergePath(this._basePath, baseRoutePath) : this._basePath,
      path,
      method,
      handler
    };
    this.router.add(method, path, [handler, r]);
    this.routes.push(r);
  }
  #handleError(err, c) {
    if (err instanceof Error) {
      return this.errorHandler(err, c);
    }
    throw err;
  }
  #dispatch(request, executionCtx, env2, method) {
    if (method === "HEAD") {
      return (async () => new Response(null, await this.#dispatch(request, executionCtx, env2, "GET")))();
    }
    const path = this.getPath(request, { env: env2 });
    const matchResult = this.router.match(method, path);
    const c = new Context(request, {
      path,
      matchResult,
      env: env2,
      executionCtx,
      notFoundHandler: this.#notFoundHandler
    });
    if (matchResult[0].length === 1) {
      let res;
      try {
        res = matchResult[0][0][0][0](c, async () => {
          c.res = await this.#notFoundHandler(c);
        });
      } catch (err) {
        return this.#handleError(err, c);
      }
      return res instanceof Promise ? res.then(
        (resolved) => resolved || (c.finalized ? c.res : this.#notFoundHandler(c))
      ).catch((err) => this.#handleError(err, c)) : res ?? this.#notFoundHandler(c);
    }
    const composed = compose(matchResult[0], this.errorHandler, this.#notFoundHandler);
    return (async () => {
      try {
        const context = await composed(c);
        if (!context.finalized) {
          throw new Error(
            "Context is not finalized. Did you forget to return a Response object or `await next()`?"
          );
        }
        return context.res;
      } catch (err) {
        return this.#handleError(err, c);
      }
    })();
  }
  /**
   * `.fetch()` will be entry point of your app.
   *
   * @see {@link https://hono.dev/docs/api/hono#fetch}
   *
   * @param {Request} request - request Object of request
   * @param {Env} env - env Object
   * @param {ExecutionContext} executionCtx - context of execution
   * @returns {Response | Promise<Response>} response of request
   *
   */
  fetch = (request, ...rest) => {
    return this.#dispatch(request, rest[1], rest[0], request.method);
  };
  /**
   * `.request()` is a useful method for testing.
   * You can pass a URL or pathname to send a GET request.
   * app will return a Response object.
   * ```ts
   * test('GET /hello is ok', async () => {
   *   const res = await app.request('/hello')
   *   expect(res.status).toBe(200)
   * })
   * ```
   * @see https://hono.dev/docs/api/hono#request
   */
  request = (input, requestInit, Env, executionCtx) => {
    if (input instanceof Request) {
      return this.fetch(requestInit ? new Request(input, requestInit) : input, Env, executionCtx);
    }
    input = input.toString();
    return this.fetch(
      new Request(
        /^https?:\/\//.test(input) ? input : `http://localhost${mergePath("/", input)}`,
        requestInit
      ),
      Env,
      executionCtx
    );
  };
  /**
   * `.fire()` automatically adds a global fetch event listener.
   * This can be useful for environments that adhere to the Service Worker API, such as non-ES module Cloudflare Workers.
   * @deprecated
   * Use `fire` from `hono/service-worker` instead.
   * ```ts
   * import { Hono } from 'hono'
   * import { fire } from 'hono/service-worker'
   *
   * const app = new Hono()
   * // ...
   * fire(app)
   * ```
   * @see https://hono.dev/docs/api/hono#fire
   * @see https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API
   * @see https://developers.cloudflare.com/workers/reference/migrate-to-module-workers/
   */
  fire = () => {
    addEventListener("fetch", (event) => {
      event.respondWith(this.#dispatch(event.request, event, void 0, event.request.method));
    });
  };
};

// node_modules/hono/dist/router/utils.js
var createNullObject = () => /* @__PURE__ */ Object.create(null);

// node_modules/hono/dist/router/reg-exp-router/matcher.js
var emptyParam = [];
function match(method, path) {
  const matchers = this.buildAllMatchers();
  const match2 = ((method2, path2) => {
    const matcher = matchers[method2] || matchers[METHOD_NAME_ALL];
    const staticMatch = matcher[2][path2];
    if (staticMatch) {
      return staticMatch;
    }
    const match3 = path2.match(matcher[0]);
    if (!match3) {
      return [[], emptyParam];
    }
    const index = match3.indexOf("", 1);
    return [matcher[1][index], match3];
  });
  this.match = match2;
  return match2(method, path);
}

// node_modules/hono/dist/router/reg-exp-router/node.js
var LABEL_REG_EXP_STR = "[^/]+";
var ONLY_WILDCARD_REG_EXP_STR = ".*";
var TAIL_WILDCARD_REG_EXP_STR = "(?:|/.*)";
var PATH_ERROR = /* @__PURE__ */ Symbol();
var regExpMetaChars = new Set(".\\+*[^]$()");
function compareKey(a, b) {
  if (a.length === 1) {
    return b.length === 1 ? a < b ? -1 : 1 : -1;
  }
  if (b.length === 1) {
    return 1;
  }
  if (a === ONLY_WILDCARD_REG_EXP_STR || a === TAIL_WILDCARD_REG_EXP_STR) {
    return b === TAIL_WILDCARD_REG_EXP_STR ? -1 : 1;
  } else if (b === ONLY_WILDCARD_REG_EXP_STR || b === TAIL_WILDCARD_REG_EXP_STR) {
    return -1;
  }
  if (a === LABEL_REG_EXP_STR) {
    return 1;
  } else if (b === LABEL_REG_EXP_STR) {
    return -1;
  }
  return a.length === b.length ? a < b ? -1 : 1 : b.length - a.length;
}
var Node = class _Node {
  // handler index of a dynamic path, or -1 for a static path terminal
  #index;
  #varIndex;
  #children = createNullObject();
  insert(tokens, index, paramMap, context, isStatic) {
    let node = this;
    for (let i = 0, len = tokens.length; i < len; i++) {
      const token = tokens[i];
      const pattern = token.length === 1 ? token === "*" ? i === len - 1 ? ["", "", ONLY_WILDCARD_REG_EXP_STR] : ["", "", LABEL_REG_EXP_STR] : null : token === "/*" ? ["", "", TAIL_WILDCARD_REG_EXP_STR] : token.match(/^\:([^\{\}]+)(?:\{(.+)\})?$/);
      let nextNode;
      if (pattern) {
        const name = pattern[1];
        let regexpStr = pattern[2] || LABEL_REG_EXP_STR;
        if (name && pattern[2]) {
          if (regexpStr === ".*") {
            throw PATH_ERROR;
          }
          regexpStr = regexpStr.replace(/^\((?!\?:)(?=[^)]+\)$)/, "(?:");
          if (/\((?!\?:)/.test(regexpStr)) {
            throw PATH_ERROR;
          }
          if (regexpStr.length === 1 && regExpMetaChars.has(regexpStr)) {
            throw PATH_ERROR;
          }
        }
        nextNode = node.#children[regexpStr];
        if (!nextNode) {
          if (regexpStr !== ONLY_WILDCARD_REG_EXP_STR && regexpStr !== TAIL_WILDCARD_REG_EXP_STR) {
            for (const k in node.#children) {
              if (
                // a single-char pattern coexists with single-char literals as a literal does
                (regexpStr.length > 1 || k.length > 1) && k !== ONLY_WILDCARD_REG_EXP_STR && k !== TAIL_WILDCARD_REG_EXP_STR
              ) {
                throw PATH_ERROR;
              }
            }
          }
          nextNode = node.#children[regexpStr] = new _Node();
        }
        if (name !== "") {
          nextNode.#varIndex ??= context.varIndex++;
          paramMap.push([name, nextNode.#varIndex]);
        }
      } else {
        nextNode = node.#children[token];
        if (!nextNode) {
          for (const k in node.#children) {
            if (k.length > 1 && k !== ONLY_WILDCARD_REG_EXP_STR && k !== TAIL_WILDCARD_REG_EXP_STR) {
              throw PATH_ERROR;
            }
          }
          nextNode = node.#children[token] = new _Node();
        }
      }
      node = nextNode;
    }
    if (node.#index !== void 0) {
      throw PATH_ERROR;
    }
    node.#index = isStatic ? -1 : index;
  }
  buildRegExpStr() {
    const childKeys = Object.keys(this.#children).sort(compareKey);
    const strList = childKeys.map((k) => {
      const c = this.#children[k];
      const childStr = c.buildRegExpStr();
      return childStr === "" ? "" : (typeof c.#varIndex === "number" ? `(${k})@${c.#varIndex}` : regExpMetaChars.has(k) ? `\\${k}` : k) + childStr;
    }).filter(Boolean);
    if (typeof this.#index === "number" && this.#index !== -1) {
      strList.unshift(`#${this.#index}`);
    }
    if (strList.length === 0) {
      return "";
    }
    if (strList.length === 1) {
      return strList[0];
    }
    return "(?:" + strList.join("|") + ")";
  }
};

// node_modules/hono/dist/router/reg-exp-router/trie.js
var Trie = class {
  #context = { varIndex: 0 };
  #root = new Node();
  #index = 0;
  // dynamic path -> [handler index, param assoc]; static paths are not registered
  paths = createNullObject();
  insert(path, isStatic) {
    if (isStatic) {
      this.#root.insert(path.split(""), 0, [], this.#context, true);
      return;
    }
    const paramAssoc = [];
    const groups = [];
    let markedPath = path;
    for (let i = 0; ; ) {
      let replaced = false;
      markedPath = markedPath.replace(/\{[^}]+\}/g, (m) => {
        const mark = `@\\${i}`;
        groups[i] = [mark, m];
        i++;
        replaced = true;
        return mark;
      });
      if (!replaced) {
        break;
      }
    }
    const tokens = markedPath.match(/(?::[^\/]+)|(?:\/\*$)|./g) || [];
    for (let i = groups.length - 1; i >= 0; i--) {
      const [mark] = groups[i];
      for (let j = tokens.length - 1; j >= 0; j--) {
        if (tokens[j].indexOf(mark) !== -1) {
          tokens[j] = tokens[j].replace(mark, groups[i][1]);
          break;
        }
      }
    }
    this.#root.insert(tokens, this.#index, paramAssoc, this.#context, false);
    this.paths[path] = [this.#index++, paramAssoc];
  }
  buildRegExp() {
    let regexp = this.#root.buildRegExpStr();
    if (regexp === "") {
      return [/^$/, [], []];
    }
    let captureIndex = 0;
    const indexReplacementMap = [];
    const paramReplacementMap = [];
    regexp = regexp.replace(/#(\d+)|@(\d+)|\.\*\$/g, (_, handlerIndex, paramIndex) => {
      if (handlerIndex !== void 0) {
        indexReplacementMap[++captureIndex] = Number(handlerIndex);
        return "$()";
      }
      if (paramIndex !== void 0) {
        paramReplacementMap[Number(paramIndex)] = ++captureIndex;
        return "";
      }
      return "";
    });
    return [new RegExp(`^${regexp}`), indexReplacementMap, paramReplacementMap];
  }
};

// node_modules/hono/dist/router/reg-exp-router/router.js
var wildcardRegExpCache = createNullObject();
function buildWildcardRegExp(path) {
  return wildcardRegExpCache[path] ??= new RegExp(
    `^${path.replace(
      /\/:[^/{}]+(?:\{\[\^\/]\+})?(?=[/{]|$)|\/?\*$|([.\\+*[^\]$()?{}|])/g,
      (match2, metaChar) => metaChar ? `\\${metaChar}` : match2 === "/*" ? TAIL_WILDCARD_REG_EXP_STR : match2 === "*" ? ONLY_WILDCARD_REG_EXP_STR : `/:${LABEL_REG_EXP_STR}`
    )}$`
  );
}
function findMiddleware(middleware, path) {
  for (const k of Object.keys(middleware).sort((a, b) => b.length - a.length)) {
    if (buildWildcardRegExp(k).test(path)) {
      return [...middleware[k]];
    }
  }
  return void 0;
}
var RegExpRouter = class {
  name = "RegExpRouter";
  #middleware;
  #routes;
  #tries;
  constructor() {
    this.#middleware = { [METHOD_NAME_ALL]: createNullObject() };
    this.#routes = { [METHOD_NAME_ALL]: createNullObject() };
    this.#tries = { [METHOD_NAME_ALL]: new Trie() };
  }
  #insertPath(method, path) {
    try {
      this.#tries[method].insert(path, !/\*|\/:/.test(path));
    } catch (e) {
      throw e === PATH_ERROR ? new UnsupportedPathError(path) : e;
    }
  }
  add(method, path, handler) {
    const middleware = this.#middleware;
    const routes = this.#routes;
    if (!middleware) {
      throw new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT);
    }
    if (!middleware[method]) {
      this.#tries[method] = new Trie();
      for (const handlerMap of [middleware, routes]) {
        handlerMap[method] = createNullObject();
        for (const p in handlerMap[METHOD_NAME_ALL]) {
          handlerMap[method][p] = [...handlerMap[METHOD_NAME_ALL][p]];
          this.#insertPath(method, p);
        }
      }
    }
    if (path === "/*") {
      path = "*";
    }
    const methods = method === METHOD_NAME_ALL ? Object.keys(middleware) : [method];
    if (/\*$/.test(path)) {
      const re = buildWildcardRegExp(path);
      for (const m of methods) {
        if (!middleware[m][path]) {
          this.#insertPath(m, path);
          middleware[m][path] = findMiddleware(middleware[m], path) || findMiddleware(middleware[METHOD_NAME_ALL], path) || [];
        }
      }
      for (const handlerMap of [middleware, routes]) {
        for (const m of methods) {
          for (const p in handlerMap[m]) {
            re.test(p) && handlerMap[m][p].push([handler, path]);
          }
        }
      }
      return;
    }
    const paths = checkOptionalParameter(path) || [path];
    for (const path2 of paths) {
      for (const m of methods) {
        if (!routes[m][path2]) {
          this.#insertPath(m, path2);
          routes[m][path2] = findMiddleware(middleware[m], path2) || findMiddleware(middleware[METHOD_NAME_ALL], path2) || [];
        }
        routes[m][path2].push([handler, path2]);
      }
    }
  }
  match = match;
  buildAllMatchers() {
    const matchers = createNullObject();
    for (const method of Object.keys(this.#routes)) {
      matchers[method] = this.#buildMatcher(method);
    }
    this.#middleware = this.#routes = this.#tries = void 0;
    wildcardRegExpCache = createNullObject();
    return matchers;
  }
  #buildMatcher(method) {
    const middleware = this.#middleware[method];
    const routes = this.#routes[method];
    const trie = this.#tries[method];
    const staticMap = createNullObject();
    const handlerData = [];
    const [regexp, indexReplacementMap, paramReplacementMap] = trie.buildRegExp();
    for (const r of [middleware, routes]) {
      for (const path in r) {
        const handlers = r[path];
        const pathData = trie.paths[path];
        if (!pathData) {
          staticMap[path] = [handlers.map(([h]) => [h, createNullObject()]), emptyParam];
          continue;
        }
        handlerData[pathData[0]] = handlers.map(([h, handlerPath]) => [
          h,
          trie.paths[handlerPath][1].reduceRight((map, [key], i) => {
            map[key] = paramReplacementMap[pathData[1][i][1]];
            return map;
          }, createNullObject())
        ]);
      }
    }
    return [regexp, indexReplacementMap.map((i) => handlerData[i]), staticMap];
  }
};

// node_modules/hono/dist/router/smart-router/router.js
var SmartRouter = class {
  name = "SmartRouter";
  #routers = [];
  #routes = [];
  constructor(init) {
    this.#routers = init.routers;
  }
  add(method, path, handler) {
    if (!this.#routes) {
      throw new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT);
    }
    this.#routes.push([method, path, handler]);
  }
  match(method, path) {
    if (!this.#routes) {
      throw new Error("Fatal error");
    }
    const routers = this.#routers;
    const routes = this.#routes;
    const len = routers.length;
    let i = 0;
    let res;
    for (; i < len; i++) {
      const router = routers[i];
      try {
        for (let i2 = 0, len2 = routes.length; i2 < len2; i2++) {
          router.add(...routes[i2]);
        }
        res = router.match(method, path);
      } catch (e) {
        if (e instanceof UnsupportedPathError) {
          continue;
        }
        throw e;
      }
      this.match = router.match.bind(router);
      this.#routers = [router];
      this.#routes = void 0;
      break;
    }
    if (i === len) {
      throw new Error("Fatal error");
    }
    this.name = `SmartRouter + ${this.activeRouter.name}`;
    return res;
  }
  get activeRouter() {
    if (this.#routes || this.#routers.length !== 1) {
      throw new Error("No active router has been determined yet.");
    }
    return this.#routers[0];
  }
};

// node_modules/hono/dist/router/trie-router/node.js
var emptyParams = createNullObject();
var order = 0;
var Node2 = class _Node2 {
  #methods = [];
  #children = createNullObject();
  #patterns = [];
  #pattern;
  #params = emptyParams;
  insert(method, path, handler) {
    let curNode = this;
    const parts = splitRoutingPath(path);
    const possibleKeys = /* @__PURE__ */ new Set();
    let i = 0;
    for (const p of parts) {
      const nextP = parts[++i];
      const pattern = getPattern(p, nextP) || (nextP === void 0 && p && p.indexOf("*") === p.length - 1 ? p : null);
      const isParam = Array.isArray(pattern);
      const key = isParam ? pattern[0] : pattern || p;
      const child = curNode.#children[key] ||= new _Node2();
      if (pattern && !child.#pattern) {
        child.#pattern = pattern;
        curNode.#patterns.push(child);
      }
      curNode = child;
      if (isParam) {
        possibleKeys.add(pattern[1]);
      }
    }
    curNode.#methods.push({
      [method]: {
        handler,
        possibleKeys: [...possibleKeys],
        score: ++order
      }
    });
  }
  #pushHandlerSets(handlerSets, node, method, nodeParams, params) {
    for (let i = 0, len = node.#methods.length; i < len; i++) {
      const m = node.#methods[i];
      const handlerSet = m[method] || m[METHOD_NAME_ALL];
      if (handlerSet) {
        handlerSet.params = createNullObject();
        handlerSets.push(handlerSet);
        for (let i2 = 0, len2 = handlerSet.possibleKeys.length; i2 < len2; i2++) {
          const key = handlerSet.possibleKeys[i2];
          handlerSet.params[key] = params?.[key] && !i2 ? params[key] : nodeParams[key] ?? params?.[key];
        }
      }
    }
  }
  search(method, path) {
    const handlerSets = [];
    this.#params = emptyParams;
    const curNode = this;
    let curNodes = [curNode];
    const parts = splitPath(path);
    const curNodesQueue = [];
    const len = parts.length;
    let partOffsets = null;
    for (let i = 0; i < len; i++) {
      const part = parts[i];
      const isLast = i === len - 1;
      const tempNodes = [];
      for (let j = 0, len2 = curNodes.length; j < len2; j++) {
        const node = curNodes[j];
        const nextNode = node.#children[part];
        if (nextNode) {
          nextNode.#params = node.#params;
          if (isLast) {
            if (nextNode.#children["*"]) {
              this.#pushHandlerSets(handlerSets, nextNode.#children["*"], method, node.#params);
            }
            this.#pushHandlerSets(handlerSets, nextNode, method, node.#params);
          } else {
            tempNodes.push(nextNode);
          }
        }
        for (const child of node.#patterns) {
          const pattern = child.#pattern;
          const params = node.#params === emptyParams ? {} : { ...node.#params };
          if (typeof pattern === "string") {
            if (pattern === "*" || part.startsWith(pattern.slice(0, -1))) {
              this.#pushHandlerSets(handlerSets, child, method, node.#params);
              if (pattern === "*") {
                child.#params = params;
                tempNodes.push(child);
              }
            }
            continue;
          }
          const [, name, matcher] = pattern;
          if (!part && matcher === true) {
            continue;
          }
          if (matcher !== true) {
            if (!partOffsets) {
              partOffsets = [];
              let offset = path[0] === "/" ? 1 : 0;
              for (let p = 0; p < len; p++) {
                partOffsets[p] = offset;
                offset += parts[p].length + 1;
              }
            }
            const restPathString = path.slice(partOffsets[i]);
            const m = matcher.exec(restPathString);
            if (m) {
              params[name] = m[0];
              this.#pushHandlerSets(handlerSets, child, method, node.#params, params);
              if (m[0].length === restPathString.length && child.#children["*"]) {
                this.#pushHandlerSets(
                  handlerSets,
                  child.#children["*"],
                  method,
                  node.#params,
                  params
                );
              }
              for (const _ in child.#children) {
                child.#params = params;
                const componentCount = m[0].match(/\//g)?.length ?? 0;
                const targetCurNodes = curNodesQueue[componentCount] ||= [];
                targetCurNodes.push(child);
                break;
              }
              continue;
            }
          }
          if (matcher === true || matcher.test(part)) {
            params[name] = part;
            if (isLast) {
              this.#pushHandlerSets(handlerSets, child, method, params, node.#params);
              if (child.#children["*"]) {
                this.#pushHandlerSets(
                  handlerSets,
                  child.#children["*"],
                  method,
                  params,
                  node.#params
                );
              }
            } else {
              child.#params = params;
              tempNodes.push(child);
            }
          }
        }
      }
      const shifted = curNodesQueue.shift();
      curNodes = shifted ? tempNodes.concat(shifted) : tempNodes;
    }
    if (handlerSets[1]) {
      handlerSets.sort((a, b) => {
        return a.score - b.score;
      });
    }
    return [handlerSets.map(({ handler, params }) => [handler, params])];
  }
};

// node_modules/hono/dist/router/trie-router/router.js
var TrieRouter = class {
  name = "TrieRouter";
  #node = new Node2();
  add(method, path, handler) {
    for (const result of checkOptionalParameter(path) || [path]) {
      this.#node.insert(method, result, handler);
    }
  }
  match(method, path) {
    return this.#node.search(method, path);
  }
};

// node_modules/hono/dist/hono.js
var Hono2 = class extends Hono {
  /**
   * Creates an instance of the Hono class.
   *
   * @param options - Optional configuration options for the Hono instance.
   */
  constructor(options = {}) {
    super(options);
    this.router = options.router ?? new SmartRouter({
      routers: [new RegExpRouter(), new TrieRouter()]
    });
  }
};

// node_modules/hono/dist/utils/cookie.js
var validCookieNameRegEx = /^[\w!#$%&'*.^`|~+-]+$/;
var relaxedCookieNameRegEx = /^[!#-:<>-[\]-~]+$/;
var validCookieValueRegEx = /^[ !#-:<-[\]-~]*$/;
var trimCookieWhitespace = (value) => {
  let start = 0;
  let end = value.length;
  while (start < end) {
    const charCode = value.charCodeAt(start);
    if (charCode !== 32 && charCode !== 9) {
      break;
    }
    start++;
  }
  while (end > start) {
    const charCode = value.charCodeAt(end - 1);
    if (charCode !== 32 && charCode !== 9) {
      break;
    }
    end--;
  }
  return start === 0 && end === value.length ? value : value.slice(start, end);
};
var parse = (cookie, name) => {
  if (name && cookie.indexOf(name) === -1) {
    return {};
  }
  const pairs = cookie.split(";");
  const parsedCookie = /* @__PURE__ */ Object.create(null);
  for (const pairStr of pairs) {
    const valueStartPos = pairStr.indexOf("=");
    if (valueStartPos === -1) {
      continue;
    }
    const cookieName = trimCookieWhitespace(pairStr.substring(0, valueStartPos));
    if (name && name !== cookieName || !relaxedCookieNameRegEx.test(cookieName) || cookieName in parsedCookie) {
      continue;
    }
    let cookieValue = trimCookieWhitespace(pairStr.substring(valueStartPos + 1));
    if (cookieValue.startsWith('"') && cookieValue.endsWith('"')) {
      cookieValue = cookieValue.slice(1, -1);
    }
    if (validCookieValueRegEx.test(cookieValue)) {
      parsedCookie[cookieName] = tryDecodeURIComponent(cookieValue);
      if (name) {
        break;
      }
    }
  }
  return parsedCookie;
};
var _serialize = (name, value, opt = {}) => {
  if (!validCookieNameRegEx.test(name)) {
    throw new Error("Invalid cookie name");
  }
  let cookie = `${name}=${value}`;
  if (name.startsWith("__Secure-") && !opt.secure) {
    throw new Error("__Secure- Cookie must have Secure attributes");
  }
  if (name.startsWith("__Host-")) {
    if (!opt.secure) {
      throw new Error("__Host- Cookie must have Secure attributes");
    }
    if (opt.path !== "/") {
      throw new Error('__Host- Cookie must have Path attributes with "/"');
    }
    if (opt.domain) {
      throw new Error("__Host- Cookie must not have Domain attributes");
    }
  }
  for (const key of ["domain", "path", "sameSite", "priority"]) {
    if (opt[key] && /[;\r\n]/.test(opt[key])) {
      throw new Error(`${key} must not contain ";", "\\r", or "\\n"`);
    }
  }
  if (opt && typeof opt.maxAge === "number" && opt.maxAge >= 0) {
    if (opt.maxAge > 3456e4) {
      throw new Error(
        "Cookies Max-Age SHOULD NOT be greater than 400 days (34560000 seconds) in duration."
      );
    }
    cookie += `; Max-Age=${opt.maxAge | 0}`;
  }
  if (opt.domain && opt.prefix !== "host") {
    cookie += `; Domain=${opt.domain}`;
  }
  if (opt.path) {
    cookie += `; Path=${opt.path}`;
  }
  if (opt.expires) {
    if (opt.expires.getTime() - Date.now() > 3456e7) {
      throw new Error(
        "Cookies Expires SHOULD NOT be greater than 400 days (34560000 seconds) in the future."
      );
    }
    cookie += `; Expires=${opt.expires.toUTCString()}`;
  }
  if (opt.httpOnly) {
    cookie += "; HttpOnly";
  }
  if (opt.secure) {
    cookie += "; Secure";
  }
  if (opt.sameSite) {
    cookie += `; SameSite=${opt.sameSite.charAt(0).toUpperCase() + opt.sameSite.slice(1)}`;
  }
  if (opt.priority) {
    cookie += `; Priority=${opt.priority.charAt(0).toUpperCase() + opt.priority.slice(1)}`;
  }
  if (opt.partitioned) {
    if (!opt.secure) {
      throw new Error("Partitioned Cookie must have Secure attributes");
    }
    cookie += "; Partitioned";
  }
  return cookie;
};
var serialize = (name, value, opt) => {
  value = encodeURIComponent(value);
  return _serialize(name, value, opt);
};

// node_modules/hono/dist/helper/cookie/index.js
var getCookie = (c, key, prefix) => {
  const cookie = c.req.raw.headers.get("Cookie");
  if (typeof key === "string") {
    if (!cookie) {
      return void 0;
    }
    let finalKey = key;
    if (prefix === "secure") {
      finalKey = "__Secure-" + key;
    } else if (prefix === "host") {
      finalKey = "__Host-" + key;
    }
    const obj2 = parse(cookie, finalKey);
    return obj2[finalKey];
  }
  if (!cookie) {
    return {};
  }
  const obj = parse(cookie);
  return obj;
};
var generateCookie = (name, value, opt) => {
  let cookie;
  if (opt?.prefix === "secure") {
    cookie = serialize("__Secure-" + name, value, { path: "/", ...opt, secure: true });
  } else if (opt?.prefix === "host") {
    cookie = serialize("__Host-" + name, value, {
      ...opt,
      path: "/",
      secure: true,
      domain: void 0
    });
  } else {
    cookie = serialize(name, value, { path: "/", ...opt });
  }
  return cookie;
};
var setCookie = (c, name, value, opt) => {
  const cookie = generateCookie(name, value, opt);
  c.header("Set-Cookie", cookie, { append: true });
};
var deleteCookie = (c, name, opt) => {
  const deletedCookie = getCookie(c, name, opt?.prefix);
  setCookie(c, name, "", { ...opt, maxAge: 0 });
  return deletedCookie;
};

// src/server/crypto.ts
var te = new TextEncoder();
function b64encode(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function b64decode(s) {
  const padded = s + "=".repeat((4 - s.length % 4) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function aesKey(secret) {
  const digest = await crypto.subtle.digest("SHA-256", te.encode(secret));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function encryptText(plain, secret) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(secret), te.encode(plain));
  const out = new Uint8Array(12 + ct.byteLength);
  out.set(iv);
  out.set(new Uint8Array(ct), 12);
  return b64encode(out);
}
async function decryptText(enc, secret) {
  const raw2 = b64decode(enc);
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: raw2.slice(0, 12) },
    await aesKey(secret),
    raw2.slice(12)
  );
  return new TextDecoder().decode(pt);
}
function tokenFingerprint(token) {
  return `****${token.slice(-4)}`;
}
async function hmacKey(secret, domain) {
  const digest = await crypto.subtle.digest("SHA-256", te.encode(`${domain}:${secret}`));
  return crypto.subtle.importKey("raw", digest, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
var SESSION_TTL_MS = 7 * 24 * 3600 * 1e3;
async function createSessionToken(secret, epoch = 0, now = Date.now()) {
  if (!secret) throw new Error("TOKEN_ENC_KEY \u672A\u914D\u7F6E\uFF0C\u65E0\u6CD5\u7B7E\u53D1\u4F1A\u8BDD");
  const exp = now + SESSION_TTL_MS;
  const key = await hmacKey(secret, "session");
  const sig = await crypto.subtle.sign("HMAC", key, te.encode(`${epoch}.${exp}`));
  return `${epoch}.${exp}.${b64urlEncode(sig)}`;
}
async function verifySessionToken(token, secret, currentEpoch = 0, now = Date.now()) {
  if (!secret) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [epochStr, expStr, sigPart] = parts;
  if (!/^\d+$/.test(epochStr) || !/^\d+$/.test(expStr)) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < now) return false;
  if (Number(epochStr) !== currentEpoch) return false;
  const key = await hmacKey(secret, "session");
  let sig;
  try {
    sig = b64urlDecode(sigPart);
  } catch {
    return false;
  }
  return crypto.subtle.verify("HMAC", key, sig, te.encode(`${epochStr}.${expStr}`));
}
async function verifyPassword(input, actual) {
  const da = new Uint8Array(await crypto.subtle.digest("SHA-256", te.encode(input)));
  const db2 = new Uint8Array(await crypto.subtle.digest("SHA-256", te.encode(actual)));
  let diff = 0;
  for (let i = 0; i < da.length; i++) diff |= da[i] ^ db2[i];
  return diff === 0;
}
var PBKDF2_ITERATIONS = 1e4;
function b64urlEncode(buf) {
  return b64encode(buf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlDecode(s) {
  return b64decode(s.replace(/-/g, "+").replace(/_/g, "/"));
}
async function pbkdf2(pw, salt, iterations) {
  const key = await crypto.subtle.importKey("raw", te.encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    256
  );
  return new Uint8Array(bits);
}
async function hashPassword(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await pbkdf2(pw, salt, PBKDF2_ITERATIONS);
  return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${b64urlEncode(salt)}$${b64urlEncode(bits)}`;
}
async function verifyPasswordHash(stored, pw) {
  const [alg, iterStr, saltB64, hashB64] = stored.split("$");
  if (alg !== "pbkdf2-sha256") return false;
  const iterations = Number(iterStr);
  if (!Number.isFinite(iterations) || iterations < 1) return false;
  let salt, b;
  try {
    salt = b64urlDecode(saltB64);
    b = b64urlDecode(hashB64);
  } catch {
    return false;
  }
  const a = await pbkdf2(pw, salt, iterations);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", te.encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function generateApiToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return `chb_${b64urlEncode(bytes)}`;
}

// src/server/body.ts
async function parseJsonObject(c) {
  let value;
  try {
    value = await c.req.json();
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return value;
}
function parseIdParam(c) {
  const raw2 = c.req.param("id");
  if (!raw2 || !/^\d+$/.test(raw2)) return null;
  const id = Number(raw2);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return id;
}

// src/server/settings.ts
var KEY_PASSWORD_HASH = "admin_password_hash";
var KEY_SESSION_EPOCH = "session_epoch";
var KEY_RUNS_RETENTION = "runs_retention_days";
var KEY_SCHEDULER_HEARTBEAT = "scheduler_last_run_at";
var KEY_AUTO_PAUSE_THRESHOLD = "notify_auto_pause_threshold";
var DEFAULT_RUN_RETENTION_DAYS = 90;
var KEY_HEARTBEATS_RETENTION = "heartbeats_retention_days";
var DEFAULT_HEARTBEAT_RETENTION_DAYS = 30;
async function getSetting(env2, key) {
  const row = await env2.DB.prepare("SELECT value FROM settings WHERE key=?").bind(key).first();
  return row?.value ?? null;
}
var cache = null;
var CACHE_TTL = 1e4;
async function getAuthState(env2) {
  if (cache && Date.now() - cache.at < CACHE_TTL) {
    return { hash: cache.hash, epoch: cache.epoch };
  }
  const [hash, epochStr] = await Promise.all([
    getSetting(env2, KEY_PASSWORD_HASH),
    getSetting(env2, KEY_SESSION_EPOCH)
  ]);
  const state = {
    hash: hash ?? null,
    epoch: Number(epochStr ?? 0) || 0
  };
  cache = { ...state, at: Date.now() };
  return state;
}
async function setSetting(env2, key, value) {
  await env2.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)").bind(key, value).run();
}
async function getAutoPauseThreshold(env2) {
  try {
    const v = Number(await getSetting(env2, KEY_AUTO_PAUSE_THRESHOLD));
    return Number.isInteger(v) && v >= 0 && v <= 100 ? v : 0;
  } catch {
    return 0;
  }
}
async function getRetentionDays(env2, key, defaultDays) {
  const days = Number(await getSetting(env2, key));
  return Number.isFinite(days) && days > 0 ? days : defaultDays;
}
function parseRetentionDays(body) {
  if (!body) return { ok: false, error: "\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61" };
  const days = body.days;
  if (!Number.isInteger(days) || days < 1 || days > 3650) {
    return { ok: false, error: "\u4FDD\u7559\u671F\u5FC5\u987B\u662F 1-3650 \u7684\u6574\u6570\uFF08\u5929\uFF09" };
  }
  return { ok: true, days };
}
async function cleanupOldRows(env2, table, key, defaultDays, now) {
  const retentionDays = await getRetentionDays(env2, key, defaultDays);
  const col = table === "runs" ? "triggered_at" : "created_at";
  await env2.DB.prepare(`DELETE FROM ${table} WHERE ${col} < ?`).bind(now - retentionDays * 24 * 3600 * 1e3).run();
}
function registerRetentionRoutes(routes, opts) {
  const col = opts.table === "runs" ? "triggered_at" : "created_at";
  routes.get("/retention", async (c) => {
    const days = await getRetentionDays(c.env, opts.key, opts.defaultDays);
    return c.json({ ok: true, data: { days } });
  });
  routes.put("/retention", async (c) => {
    const body = await parseJsonObject(c);
    const parsed = parseRetentionDays(body);
    if (!parsed.ok) return c.json({ ok: false, error: parsed.error }, 400);
    await setSetting(c.env, opts.key, String(parsed.days));
    return c.json({ ok: true, data: { days: parsed.days } });
  });
  routes.post("/cleanup", async (c) => {
    const body = await parseJsonObject(c);
    if (!body) return c.json({ ok: false, error: "\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61" }, 400);
    if (body.days !== void 0 && (!Number.isInteger(body.days) || body.days < 0 || body.days > 3650)) {
      return c.json({ ok: false, error: "\u4FDD\u7559\u671F\u5FC5\u987B\u662F 0-3650 \u7684\u6574\u6570\uFF08\u5929\uFF09" }, 400);
    }
    const days = body.days === void 0 ? opts.defaultDays : body.days;
    const cutoff = Date.now() - days * 24 * 3600 * 1e3;
    const failedOnly = opts.failedOnly === true && body.failedOnly === true;
    const r = await c.env.DB.prepare(
      // 失败口径与运行记录列表一致：触发失败 + workflow 执行失败（conclusion ≠ success）
      `DELETE FROM ${opts.table} WHERE ${col} < ?${failedOnly ? " AND (status='failed' OR (status='success' AND gh_state='done' AND COALESCE(gh_conclusion,'')!='success'))" : ""}`
    ).bind(cutoff).run();
    return c.json({ ok: true, data: { deleted: r.meta.changes ?? 0 } });
  });
}
var KEY_STATUS_PAGE = "status_page";
async function getStatusPage(env2) {
  const raw2 = await getSetting(env2, KEY_STATUS_PAGE);
  if (!raw2) return null;
  try {
    const parsed = JSON.parse(raw2);
    if (!parsed || typeof parsed.slug !== "string" || !Array.isArray(parsed.monitor_ids)) return null;
    return parsed;
  } catch {
    return null;
  }
}
async function setStatusPage(env2, config) {
  await setSetting(env2, KEY_STATUS_PAGE, JSON.stringify(config));
}
function invalidateAuthState() {
  cache = null;
}

// src/server/routes/auth.ts
var authRoutes = new Hono2();
authRoutes.post("/login", async (c) => {
  let password = "";
  const body = await parseJsonObject(c);
  if (body && typeof body.password === "string") password = body.password;
  const rl = c.env.RATE_LIMITER;
  if (rl) {
    const key = c.req.header("CF-Connecting-IP") ?? "unknown";
    const r = await rl.limit({ key });
    if (!r.success) return c.json({ ok: false, error: "\u5C1D\u8BD5\u6B21\u6570\u8FC7\u591A\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5" }, 429);
  }
  const state = await getAuthState(c.env);
  const ok = !!password && (state.hash ? await verifyPasswordHash(state.hash, password) : await verifyPassword(password, c.env.ADMIN_PASSWORD));
  if (!ok) {
    return c.json({ ok: false, error: "\u5BC6\u7801\u9519\u8BEF" }, 401);
  }
  const token = await createSessionToken(c.env.TOKEN_ENC_KEY, state.epoch);
  setCookie(c, "session", token, {
    httpOnly: true,
    secure: true,
    // localhost 下现代浏览器同样接受 Secure Cookie
    sameSite: "Strict",
    path: "/",
    maxAge: 7 * 24 * 3600
  });
  return c.json({ ok: true, data: null });
});
authRoutes.post("/logout", (c) => {
  deleteCookie(c, "session", {
    httpOnly: true,
    secure: true,
    sameSite: "Strict",
    path: "/"
  });
  return c.json({ ok: true, data: null });
});
authRoutes.get("/me", async (c) => {
  const token = getCookie(c, "session");
  const { epoch } = await getAuthState(c.env);
  if (token && await verifySessionToken(token, c.env.TOKEN_ENC_KEY, epoch)) {
    return c.json({ ok: true, data: null });
  }
  return c.json({ ok: false, error: "\u672A\u767B\u5F55" }, 401);
});
var auth_default = authRoutes;

// src/server/http.ts
async function drainBody(res) {
  try {
    await res.body?.cancel();
  } catch {
  }
}

// src/server/github.ts
function parsePayloadJson(json2) {
  if (!json2 || !json2.trim()) return {};
  let v;
  try {
    v = JSON.parse(json2);
  } catch {
    throw new Error("inputs JSON \u89E3\u6790\u5931\u8D25");
  }
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error("inputs/payload \u5FC5\u987B\u662F JSON \u5BF9\u8C61");
  return v;
}
function encodePathSegments(value, error, exactParts) {
  const parts = value.split("/");
  if (exactParts !== void 0 && parts.length !== exactParts || parts.some((p) => !p || p === "." || p === ".." || /[?#\\]/.test(p))) {
    throw new Error(error);
  }
  return parts.map(encodeURIComponent).join("/");
}
var encodeRepo = (repo) => encodePathSegments(repo, "\u4ED3\u5E93\u683C\u5F0F\u5E94\u4E3A owner/repo", 2);
var encodeWorkflowId = (workflowId) => encodePathSegments(workflowId, "workflow \u6587\u4EF6\u540D\u975E\u6CD5");
var githubHeaders = (token, contentType2 = true) => ({
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github+json",
  ...contentType2 ? { "Content-Type": "application/json" } : {},
  "User-Agent": "cronjob-scheduler"
});
async function githubError(res) {
  let msg = await res.text();
  try {
    msg = JSON.parse(msg).message ?? msg;
  } catch {
  }
  return `GitHub API ${res.status}: ${msg}`.slice(0, 500);
}
async function triggerGithub(token, cfg2, fetchFn = fetch, timeoutMs = 15e3, retryDelayMs = 1e3) {
  let url;
  let body;
  try {
    if (cfg2.triggerType === "workflow_dispatch") {
      if (!cfg2.workflowId) return { ok: false, httpStatus: 0, error: "\u7F3A\u5C11 workflow \u6587\u4EF6\u540D" };
      url = `https://api.github.com/repos/${encodeRepo(cfg2.repo)}/actions/workflows/${encodeWorkflowId(cfg2.workflowId)}/dispatches`;
      body = { ref: cfg2.ref || "main", inputs: parsePayloadJson(cfg2.inputsJson) };
    } else {
      url = `https://api.github.com/repos/${encodeRepo(cfg2.repo)}/dispatches`;
      body = { event_type: cfg2.eventType || "cron", client_payload: parsePayloadJson(cfg2.inputsJson) };
    }
  } catch (e) {
    return { ok: false, httpStatus: 0, error: e.message };
  }
  const once = async () => {
    try {
      const res = await fetchFn(url, {
        method: "POST",
        headers: githubHeaders(token),
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (res.status === 204) {
        await drainBody(res);
        return { ok: true, httpStatus: 204 };
      }
      return { ok: false, httpStatus: res.status, error: await githubError(res) };
    } catch (e) {
      return { ok: false, httpStatus: 0, error: `\u8BF7\u6C42\u5931\u8D25: ${e.message}`.slice(0, 500) };
    }
  };
  let result = await once();
  if (!result.ok && (result.httpStatus === 0 || result.httpStatus === 429 || result.httpStatus >= 500)) {
    await new Promise((r) => setTimeout(r, retryDelayMs));
    result = await once();
  }
  return result;
}
async function verifyGithubToken(token, fetchFn = fetch) {
  try {
    const res = await fetchFn("https://api.github.com/user", {
      headers: githubHeaders(token),
      signal: AbortSignal.timeout(15e3)
    });
    if (!res.ok) {
      await drainBody(res);
      return { ok: false, error: `GitHub API ${res.status}` };
    }
    const data = await res.json();
    return { ok: true, login: data.login ?? "" };
  } catch (e) {
    return { ok: false, error: `\u8BF7\u6C42\u5931\u8D25: ${e.message}` };
  }
}
function mapWorkflowRun(r) {
  return {
    run_id: r.id,
    created_at: Date.parse(r.created_at),
    updated_at: Date.parse(r.updated_at),
    head_branch: r.head_branch,
    status: r.status,
    conclusion: r.conclusion,
    html_url: r.html_url
  };
}
async function listWorkflowRuns(token, cfg2, fetchFn = fetch, timeoutMs = 15e3) {
  const params = new URLSearchParams({ per_page: "20" });
  if (cfg2.event) params.set("event", cfg2.event);
  let base;
  try {
    base = cfg2.workflowId ? `https://api.github.com/repos/${encodeRepo(cfg2.repo)}/actions/workflows/${encodeWorkflowId(cfg2.workflowId)}/runs` : `https://api.github.com/repos/${encodeRepo(cfg2.repo)}/actions/runs`;
  } catch (e) {
    return { ok: false, error: e.message };
  }
  try {
    const res = await fetchFn(`${base}?${params}`, {
      headers: githubHeaders(token),
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) {
      return { ok: false, error: await githubError(res) };
    }
    const data = await res.json();
    const runs = (data.workflow_runs ?? []).map(mapWorkflowRun);
    return { ok: true, runs: runs.filter((r) => Number.isFinite(r.created_at)) };
  } catch (e) {
    return { ok: false, error: `\u8BF7\u6C42\u5931\u8D25: ${e.message}` };
  }
}
async function getWorkflowRun(token, repo, runId, fetchFn = fetch, timeoutMs = 15e3) {
  try {
    const res = await fetchFn(`https://api.github.com/repos/${encodeRepo(repo)}/actions/runs/${encodeURIComponent(String(runId))}`, {
      headers: githubHeaders(token),
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) {
      return { ok: false, error: await githubError(res) };
    }
    const r = await res.json();
    return { ok: true, run: mapWorkflowRun(r) };
  } catch (e) {
    return { ok: false, error: `\u8BF7\u6C42\u5931\u8D25: ${e.message}` };
  }
}

// src/server/routes/accounts.ts
var accountRoutes = new Hono2();
function publicView(a) {
  return {
    id: a.id,
    name: a.name,
    github_login: a.github_login,
    token_fingerprint: a.token_fingerprint,
    status: a.status,
    last_verified_at: a.last_verified_at
  };
}
accountRoutes.get("/", async (c) => {
  const rows = await c.env.DB.prepare("SELECT * FROM accounts ORDER BY id").all();
  return c.json({ ok: true, data: (rows.results ?? []).map(publicView) });
});
accountRoutes.post("/", async (c) => {
  const body = await parseJsonObject(c);
  if (!body) return c.json({ ok: false, error: "\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61" }, 400);
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!name || name.length > 100) return c.json({ ok: false, error: "\u5907\u6CE8\u540D\u5FC5\u586B\uFF08\u2264100 \u5B57\uFF09" }, 400);
  if (token.length < 20) return c.json({ ok: false, error: "token \u957F\u5EA6\u592A\u77ED\uFF0C\u8BF7\u7C98\u8D34\u5B8C\u6574\u7684 PAT" }, 400);
  let github_login = null;
  let status = "unknown";
  let last_verified_at = null;
  if (body.verify === true) {
    const v = await verifyGithubToken(token);
    if (!v.ok) return c.json({ ok: false, error: `Token \u9A8C\u8BC1\u5931\u8D25\uFF1A${v.error}` }, 400);
    github_login = v.login;
    status = "ok";
    last_verified_at = Date.now();
  }
  const token_encrypted = await encryptText(token, c.env.TOKEN_ENC_KEY);
  const now = Date.now();
  const row = await c.env.DB.prepare(
    "INSERT INTO accounts (name, github_login, token_encrypted, token_fingerprint, status, last_verified_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?) RETURNING *"
  ).bind(name, github_login, token_encrypted, tokenFingerprint(token), status, last_verified_at, now, now).first();
  return c.json({ ok: true, data: row ? publicView(row) : null }, 201);
});
accountRoutes.post("/:id/verify", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id \u5FC5\u987B\u662F\u6B63\u6574\u6570" }, 400);
  const account = await c.env.DB.prepare("SELECT * FROM accounts WHERE id=?").bind(id).first();
  if (!account) return c.json({ ok: false, error: "\u8D26\u53F7\u4E0D\u5B58\u5728" }, 404);
  const token = await decryptText(account.token_encrypted, c.env.TOKEN_ENC_KEY).catch(() => "");
  if (!token) return c.json({ ok: false, error: "token \u89E3\u5BC6\u5931\u8D25" }, 500);
  const v = await verifyGithubToken(token);
  const status = v.ok ? "ok" : "invalid";
  const now = Date.now();
  await c.env.DB.prepare(
    "UPDATE accounts SET github_login=?, status=?, last_verified_at=?, updated_at=? WHERE id=?"
  ).bind(v.ok ? v.login : account.github_login, status, now, now, account.id).run();
  if (!v.ok) return c.json({ ok: false, error: `Token \u9A8C\u8BC1\u5931\u8D25\uFF1A${v.error}` }, 400);
  return c.json({ ok: true, data: { status, github_login: v.login } });
});
accountRoutes.put("/:id", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id \u5FC5\u987B\u662F\u6B63\u6574\u6570" }, 400);
  const account = await c.env.DB.prepare("SELECT * FROM accounts WHERE id=?").bind(id).first();
  if (!account) return c.json({ ok: false, error: "\u8D26\u53F7\u4E0D\u5B58\u5728" }, 404);
  const body = await parseJsonObject(c);
  if (!body) return c.json({ ok: false, error: "\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61" }, 400);
  const name = typeof body.name === "string" && body.name.trim() ? body.name.trim() : account.name;
  if (name.length > 100) return c.json({ ok: false, error: "\u5907\u6CE8\u540D\u5FC5\u586B\uFF08\u2264100 \u5B57\uFF09" }, 400);
  const newToken = typeof body.token === "string" && body.token.trim() ? body.token.trim() : null;
  if (newToken && newToken.length < 20) return c.json({ ok: false, error: "token \u957F\u5EA6\u592A\u77ED" }, 400);
  const now = Date.now();
  if (newToken) {
    const token_encrypted = await encryptText(newToken, c.env.TOKEN_ENC_KEY);
    await c.env.DB.prepare(
      "UPDATE accounts SET name=?, token_encrypted=?, token_fingerprint=?, updated_at=? WHERE id=?"
    ).bind(name, token_encrypted, tokenFingerprint(newToken), now, id).run();
    if (body.verify === true) {
      const v = await verifyGithubToken(newToken);
      await c.env.DB.prepare(
        "UPDATE accounts SET github_login=?, status=?, last_verified_at=?, updated_at=? WHERE id=?"
      ).bind(v.ok ? v.login : null, v.ok ? "ok" : "invalid", now, now, id).run();
    }
  } else {
    await c.env.DB.prepare("UPDATE accounts SET name=?, updated_at=? WHERE id=?").bind(name, now, id).run();
  }
  const row = await c.env.DB.prepare("SELECT * FROM accounts WHERE id=?").bind(id).first();
  return c.json({ ok: true, data: row ? publicView(row) : null });
});
accountRoutes.delete("/:id", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id \u5FC5\u987B\u662F\u6B63\u6574\u6570" }, 400);
  const now = Date.now();
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE monitors SET on_down_job_id=NULL, updated_at=? WHERE on_down_job_id IN (SELECT id FROM jobs WHERE account_id=?)").bind(now, id),
    c.env.DB.prepare("UPDATE monitors SET on_up_job_id=NULL, updated_at=? WHERE on_up_job_id IN (SELECT id FROM jobs WHERE account_id=?)").bind(now, id),
    c.env.DB.prepare("DELETE FROM runs WHERE job_id IN (SELECT id FROM jobs WHERE account_id=?)").bind(id),
    c.env.DB.prepare("DELETE FROM jobs WHERE account_id=?").bind(id),
    c.env.DB.prepare("DELETE FROM accounts WHERE id=?").bind(id)
  ]);
  return c.json({ ok: true, data: null });
});
var accounts_default = accountRoutes;

// src/server/cron.ts
var RANGE = [
  [0, 59],
  // minute
  [0, 23],
  // hour
  [1, 31],
  // dom
  [1, 12],
  // month
  [0, 7]
  // dow
];
function parseField(field, idx) {
  const [min, max] = RANGE[idx];
  const label = ["\u5206", "\u65F6", "\u65E5", "\u6708", "\u5468"][idx];
  if (field === "*") return null;
  const out = /* @__PURE__ */ new Set();
  for (const part of field.split(",")) {
    const m = part.match(/^(\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/);
    if (!m) throw new Error(`cron ${label}\u5B57\u6BB5\u975E\u6CD5: "${part}"`);
    const step = m[4] ? Number(m[4]) : 1;
    if (step < 1) throw new Error(`cron ${label}\u5B57\u6BB5\u6B65\u957F\u5FC5\u987B\u22651: "${part}"`);
    const lo = m[2] !== void 0 ? Number(m[2]) : min;
    const hi = m[3] !== void 0 ? Number(m[3]) : m[2] !== void 0 ? Number(m[2]) : max;
    if (lo < min || hi > max || lo > hi) throw new Error(`cron ${label}\u5B57\u6BB5\u8D8A\u754C: "${part}"\uFF08\u5141\u8BB8 ${min}-${max}\uFF09`);
    for (let v = lo; v <= hi; v += step) out.add(v);
  }
  return out;
}
function parseCron(expr) {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) throw new Error(`cron \u8868\u8FBE\u5F0F\u5FC5\u987B\u662F 5 \u4E2A\u5B57\u6BB5: "${expr}"`);
  const dows = parseField(parts[4], 4);
  if (dows) {
    if (dows.has(7)) dows.add(0);
    dows.delete(7);
  }
  return {
    minutes: parseField(parts[0], 0) ?? full(0),
    hours: parseField(parts[1], 1) ?? full(1),
    doms: parseField(parts[2], 2),
    months: parseField(parts[3], 3) ?? full(3),
    dows
  };
}
function full(idx) {
  const [min, max] = RANGE[idx];
  const s = /* @__PURE__ */ new Set();
  for (let v = min; v <= max; v++) s.add(v);
  return s;
}
function nextCronTime(expr, fromMs, tz) {
  const f = parseCron(expr);
  return tz ? nextInZone(f, expr, fromMs, tz) : nextUtc(f, expr, fromMs);
}
function sorted(f) {
  return {
    minutes: [...f.minutes].sort((a, b) => a - b),
    hours: [...f.hours].sort((a, b) => a - b)
  };
}
function nextUtc(f, expr, fromMs) {
  const { minutes, hours } = sorted(f);
  const start = new Date(fromMs);
  start.setSeconds(0, 0);
  start.setMinutes(start.getMinutes() + 1);
  const startDay = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const startTod = start.getTime() - startDay;
  const DAY2 = 864e5;
  const limitDay = startDay + 366 * DAY2;
  for (let day = startDay; day <= limitDay; day += DAY2) {
    const d = new Date(day);
    if (!f.months.has(d.getUTCMonth() + 1)) continue;
    const domMatch = f.doms === null || f.doms.has(d.getUTCDate());
    const dowMatch = f.dows === null || f.dows.has(d.getUTCDay());
    const dayOk = f.doms !== null && f.dows !== null ? domMatch || dowMatch : domMatch && dowMatch;
    if (!dayOk) continue;
    const minTod = day === startDay ? startTod : 0;
    const maxTod = day === limitDay ? startTod : DAY2 - 6e4;
    for (const h of hours) {
      const hourMs = h * 36e5;
      if (hourMs + minutes[minutes.length - 1] * 6e4 < minTod) continue;
      const m = minutes.find((min) => {
        const tod = hourMs + min * 6e4;
        return tod >= minTod && tod <= maxTod;
      });
      if (m !== void 0) return day + hourMs + m * 6e4;
    }
  }
  throw new Error(`cron \u8868\u8FBE\u5F0F\u5728 366 \u5929\u5185\u65E0\u5339\u914D\u65F6\u95F4: "${expr}"`);
}
var wallFmtCache = /* @__PURE__ */ new Map();
function wallFormatter(tz) {
  let fmt = wallFmtCache.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
    wallFmtCache.set(tz, fmt);
  }
  return fmt;
}
function wallOf(ms, tz) {
  const parts = wallFormatter(tz).formatToParts(new Date(ms));
  const num = (type) => Number(parts.find((p) => p.type === type).value);
  return { year: num("year"), month: num("month"), day: num("day"), hour: num("hour"), minute: num("minute") };
}
function wallToUtc(w, tz) {
  const guess = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute);
  const offsetAt = (ms) => {
    const back = wallOf(ms, tz);
    return Date.UTC(back.year, back.month - 1, back.day, back.hour, back.minute) - ms;
  };
  const t1 = guess - offsetAt(guess);
  const t2 = guess - offsetAt(t1);
  return t2;
}
function nextInZone(f, expr, fromMs, tz) {
  const { minutes, hours } = sorted(f);
  const startWall = wallOf(fromMs, tz);
  const start = new Date(Date.UTC(startWall.year, startWall.month - 1, startWall.day, startWall.hour, startWall.minute));
  start.setUTCMinutes(start.getUTCMinutes() + 1);
  const startTod = start.getUTCHours() * 36e5 + start.getUTCMinutes() * 6e4;
  const DAY2 = 864e5;
  for (let prov = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()), i = 0; i <= 366; i++, prov += DAY2) {
    const d = new Date(prov);
    const year = d.getUTCFullYear(), month = d.getUTCMonth() + 1, day = d.getUTCDate();
    if (!f.months.has(month)) continue;
    const domMatch = f.doms === null || f.doms.has(day);
    const dowMatch = f.dows === null || f.dows.has(d.getUTCDay());
    const dayOk = f.doms !== null && f.dows !== null ? domMatch || dowMatch : domMatch && dowMatch;
    if (!dayOk) continue;
    const minTod = i === 0 ? startTod : 0;
    for (const h of hours) {
      const hourMs = h * 36e5;
      if (hourMs + minutes[minutes.length - 1] * 6e4 < minTod) continue;
      const m = minutes.find((min) => hourMs + min * 6e4 >= minTod);
      if (m === void 0) continue;
      const t = wallToUtc({ year, month, day, hour: h, minute: m }, tz);
      if (t > fromMs) return t;
    }
  }
  throw new Error(`cron \u8868\u8FBE\u5F0F\u5728 366 \u5929\u5185\u65E0\u5339\u914D\u65F6\u95F4: "${expr}"`);
}

// src/server/schedule.ts
var MANUAL_NEXT_RUN_AT = Date.UTC(9999, 0, 1);
var UNIT_MS = { m: 6e4, h: 36e5, d: 864e5, s: 1e3 };
function isValidTimezone(tz) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
function validateSchedule(input) {
  if (typeof input !== "object" || input === null) return { ok: false, error: "\u8C03\u5EA6\u89C4\u5219\u5FC5\u987B\u662F JSON \u5BF9\u8C61" };
  const r = input;
  if (r.type === "cron") {
    if (typeof r.expr !== "string" || !r.expr.trim()) return { ok: false, error: "cron \u8868\u8FBE\u5F0F\u7F3A\u5931" };
    try {
      parseCron(r.expr);
      const expr = r.expr.trim();
      const now = Date.now();
      let reachable = false;
      for (const offsetYears of [0, 1, 2, 3]) {
        try {
          nextCronTime(expr, now + offsetYears * 366 * 24 * 3600 * 1e3);
          reachable = true;
          break;
        } catch {
        }
      }
      if (!reachable) throw new Error("cron \u8868\u8FBE\u5F0F\u65E0\u53EF\u8FBE\u65F6\u95F4\uFF08\u65E5\u671F\u4E0D\u5B58\u5728\uFF09");
    } catch (e) {
      return { ok: false, error: e.message };
    }
    const jitter = r.jitter_minutes === void 0 ? 0 : Number(r.jitter_minutes);
    if (!Number.isInteger(jitter) || jitter < 0 || jitter > 1440)
      return { ok: false, error: "\u968F\u673A\u95F4\u9694\u5FC5\u987B\u662F 0-1440 \u7684\u6574\u6570\uFF08\u5206\u949F\uFF09" };
    return { ok: true, rule: jitter > 0 ? { type: "cron", expr: r.expr.trim(), jitter_minutes: jitter } : { type: "cron", expr: r.expr.trim() } };
  }
  if (r.type === "interval") {
    const unit = r.unit;
    if (!UNIT_MS[unit]) return { ok: false, error: "\u95F4\u9694\u5355\u4F4D\u5FC5\u987B\u662F m / h / d / s" };
    if (r.mode === "fixed") {
      const value = Number(r.value);
      const max = unit === "s" ? 86400 : 1e3;
      if (!Number.isInteger(value) || value < 1 || value > max) return { ok: false, error: `\u95F4\u9694\u503C\u5FC5\u987B\u662F 1-${max} \u7684\u6574\u6570` };
      return { ok: true, rule: { type: "interval", mode: "fixed", value, unit } };
    }
    if (r.mode === "random") {
      const min = Number(r.min), max = Number(r.max);
      if (!Number.isFinite(min) || !Number.isFinite(max) || min < 1 || min > 1e5 || max > 1e5 || max < min)
        return { ok: false, error: "\u968F\u673A\u95F4\u9694\u9700\u6EE1\u8DB3 1 \u2264 min \u2264 max \u2264 100000" };
      return { ok: true, rule: { type: "interval", mode: "random", min, max, unit } };
    }
    return { ok: false, error: "\u95F4\u9694\u6A21\u5F0F\u5FC5\u987B\u662F fixed / random" };
  }
  if (r.type === "manual") {
    return { ok: true, rule: { type: "manual" } };
  }
  if (r.type === "script") {
    const fallback = r.fallback_hours === void 0 ? 24 : Number(r.fallback_hours);
    if (!Number.isInteger(fallback) || fallback < 1 || fallback > 720)
      return { ok: false, error: "\u811A\u672C\u56DE\u5199\u515C\u5E95\u95F4\u9694\u5FC5\u987B\u662F 1-720 \u7684\u6574\u6570\uFF08\u5C0F\u65F6\uFF09" };
    return { ok: true, rule: { type: "script", fallback_hours: fallback } };
  }
  return { ok: false, error: "\u8C03\u5EA6\u7C7B\u578B\u5FC5\u987B\u662F cron / interval / script / manual" };
}
function computeNextRun(rule, plannedAt, rand = Math.random, tz, opts) {
  if (rule.type === "manual") return MANUAL_NEXT_RUN_AT;
  if (rule.type === "script") return plannedAt + rule.fallback_hours * 36e5;
  if (rule.type === "cron") {
    const jitterMs = (rule.jitter_minutes ?? 0) * 6e4;
    if (jitterMs <= 0) return nextCronTime(rule.expr, plannedAt, tz);
    if (opts?.fromActual) {
      const base2 = nextCronTime(rule.expr, plannedAt + jitterMs, tz);
      return base2 - jitterMs + Math.floor(rand() * 2 * jitterMs);
    }
    let base = nextCronTime(rule.expr, plannedAt - jitterMs, tz);
    let low = Math.max(-jitterMs, plannedAt - base + 1e3);
    if (low >= jitterMs) {
      base = nextCronTime(rule.expr, base, tz);
      low = -jitterMs;
    }
    return base + low + Math.floor(rand() * (jitterMs - low));
  }
  const ms = UNIT_MS[rule.unit];
  if (rule.mode === "fixed") return plannedAt + rule.value * ms;
  return plannedAt + (rule.min + rand() * (rule.max - rule.min)) * ms;
}
var UNIT_NAME = { m: "\u5206\u949F", h: "\u5C0F\u65F6", d: "\u5929", s: "\u79D2" };
function describeSchedule(rule) {
  if (rule.type === "manual") return "\u5B9A\u65F6\u5DF2\u5173\u95ED";
  if (rule.type === "script") return "\u811A\u672C\u56DE\u5199";
  if (rule.type === "cron")
    return rule.jitter_minutes ? `cron ${rule.expr} \xB1${rule.jitter_minutes} \u5206\u949F\u968F\u673A` : `cron ${rule.expr}`;
  if (rule.mode === "fixed") return `\u6BCF ${rule.value} ${UNIT_NAME[rule.unit]}`;
  return `\u6BCF ${rule.min}~${rule.max} ${UNIT_NAME[rule.unit]}\uFF08\u968F\u673A\uFF09`;
}
function previewRuns(rule, count = 5, tz) {
  if (rule.type === "manual") return [];
  const out = [];
  let t = Date.now();
  for (let i = 0; i < count; i++) {
    t = computeNextRun(rule, t, Math.random, tz, i > 0 ? { fromActual: true } : void 0);
    out.push(t);
  }
  return out;
}

// src/server/ssrf.ts
function ipv4ToInt(ip) {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n >>> 0;
}
function isPrivateIpv4(ip) {
  const n = ipv4ToInt(ip);
  if (n === null) return true;
  const inRange = (base, bits) => {
    const b = ipv4ToInt(base);
    const mask = bits === 0 ? 0 : 4294967295 << 32 - bits >>> 0;
    return (n & mask) === (b & mask);
  };
  return inRange("0.0.0.0", 8) || inRange("10.0.0.0", 8) || inRange("100.64.0.0", 10) || inRange("127.0.0.0", 8) || inRange("169.254.0.0", 16) || inRange("172.16.0.0", 12) || inRange("192.0.0.0", 24) || inRange("192.0.2.0", 24) || inRange("192.168.0.0", 16) || inRange("198.18.0.0", 15) || inRange("198.51.100.0", 24) || inRange("203.0.113.0", 24) || inRange("224.0.0.0", 4) || inRange("240.0.0.0", 4);
}
function expandIpv6(h) {
  let s = h;
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (v4) {
    const n = ipv4ToInt(v4[1]);
    if (n === null) return null;
    const hi = (n >>> 16 & 65535).toString(16);
    const lo = (n & 65535).toString(16);
    s = s.slice(0, s.length - v4[1].length) + hi + ":" + lo;
  }
  const parsePart = (part) => {
    if (part === "") return [];
    const out = [];
    for (const g of part.split(":")) {
      if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
      out.push(parseInt(g, 16));
    }
    return out;
  };
  const halves = s.split("::");
  if (halves.length > 2) return null;
  if (halves.length === 1) {
    const groups = parsePart(halves[0]);
    return groups && groups.length === 8 ? groups : null;
  }
  const left = parsePart(halves[0]);
  const right = parsePart(halves[1]);
  if (!left || !right) return null;
  const missing = 8 - left.length - right.length;
  if (missing < 0) return null;
  return [...left, ...Array(missing).fill(0), ...right];
}
function embeddedIpv4(groups) {
  const hi = groups[6], lo = groups[7];
  return `${hi >> 8 & 255}.${hi & 255}.${lo >> 8 & 255}.${lo & 255}`;
}
function isPrivateIpv6(host) {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "::1" || h === "::") return true;
  const groups = expandIpv6(h);
  if (!groups) return true;
  const g0 = groups[0];
  if ((g0 & 65472) === 65152) return true;
  if ((g0 & 65024) === 64512) return true;
  if ((g0 & 65280) === 65280) return true;
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 65535) {
    return isPrivateIpv4(embeddedIpv4(groups));
  }
  if (groups.slice(0, 4).every((g) => g === 0) && groups[4] === 65535 && groups[5] === 0) {
    return isPrivateIpv4(embeddedIpv4(groups));
  }
  if (groups[0] === 100 && groups[1] === 65435) {
    if (groups[2] === 0 && groups[3] === 0 && groups[4] === 0 && groups[5] === 0) {
      return isPrivateIpv4(embeddedIpv4(groups));
    }
    if (groups[2] === 1) {
      const ip = `${groups[3] >> 8 & 255}.${groups[3] & 255}.${groups[4] & 255}.${groups[5] >> 8 & 255}`;
      return isPrivateIpv4(ip);
    }
  }
  return false;
}
function checkPublicUrl(raw2, httpsOnly = false) {
  let url;
  try {
    url = new URL(raw2);
  } catch {
    return { ok: false, error: "URL \u683C\u5F0F\u65E0\u6548" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { ok: false, error: "URL \u5FC5\u987B\u662F http/https \u5730\u5740" };
  if (httpsOnly && url.protocol !== "https:") return { ok: false, error: "Webhook \u5730\u5740\u5FC5\u987B\u662F https:// \u5F00\u5934\u7684\u5B8C\u6574 URL" };
  if (url.username || url.password) return { ok: false, error: "URL \u4E0D\u80FD\u5185\u5D4C\u7528\u6237\u540D\u5BC6\u7801" };
  const host = url.hostname.toLowerCase().replace(/\.+$/, "");
  if (!host) return { ok: false, error: "URL \u683C\u5F0F\u65E0\u6548" };
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return { ok: false, error: "URL \u4E0D\u80FD\u6307\u5411\u5185\u7F51\u5730\u5740" };
  }
  if (host.includes(":")) {
    if (isPrivateIpv6(host)) return { ok: false, error: "URL \u4E0D\u80FD\u6307\u5411\u5185\u7F51\u5730\u5740" };
  } else if (/^[\d.]+$/.test(host)) {
    if (isPrivateIpv4(host)) return { ok: false, error: "URL \u4E0D\u80FD\u6307\u5411\u5185\u7F51\u5730\u5740" };
  }
  return { ok: true, url };
}
var DANGEROUS_HEADERS = /* @__PURE__ */ new Set([
  "host",
  "content-length",
  "transfer-encoding",
  "connection",
  "cf-connecting-ip",
  "cf-ipcountry",
  "cf-ray",
  "cf-visitor",
  "cf-worker",
  "x-forwarded-for",
  "x-forwarded-proto",
  "x-forwarded-host"
]);
function isDangerousHeader(name) {
  const n = name.trim().toLowerCase();
  return DANGEROUS_HEADERS.has(n) || n.startsWith("cf-");
}

// src/server/notify.ts
var TYPES = [
  "wecom",
  "feishu",
  "dingtalk",
  "telegram",
  "bark",
  "pushplus",
  "serverchan",
  "pushme",
  "gotify",
  "ntfy",
  "generic"
];
function isNotifyType(v) {
  return typeof v === "string" && TYPES.includes(v);
}
async function getChannels(env2) {
  const rows = await env2.DB.prepare("SELECT * FROM notify_channels ORDER BY id").all();
  return rows.results ?? [];
}
async function getChannel(env2, id) {
  const row = await env2.DB.prepare("SELECT * FROM notify_channels WHERE id=?").bind(id).first();
  return row ?? null;
}
var JSON_HEADERS = { "Content-Type": "application/json" };
function escHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
async function buildNotifyRequest(cfg2, p) {
  if (p.link && cfg2.type !== "telegram" && cfg2.type !== "generic") {
    p = { ...p, body: p.body ? `${p.body}
Actions Cronhub \u4EEA\u8868\u76D8: ${p.link}` : `Actions Cronhub \u4EEA\u8868\u76D8: ${p.link}` };
  }
  const text = p.body ? `${p.title}
${p.body}` : p.title;
  const form = (fields) => ({
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString()
  });
  switch (cfg2.type) {
    case "wecom":
      return { url: cfg2.url, headers: JSON_HEADERS, body: JSON.stringify({ msgtype: "markdown", markdown: { content: p.body ? `**${p.title}**
${p.body}` : `**${p.title}**` } }) };
    case "feishu":
      return { url: cfg2.url, headers: JSON_HEADERS, body: JSON.stringify({ msg_type: "text", content: { text } }) };
    case "dingtalk": {
      const u = new URL(cfg2.url);
      const secret = u.searchParams.get("secret");
      u.searchParams.delete("secret");
      if (secret) {
        const ts = Date.now();
        const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
        const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}
${secret}`));
        u.searchParams.set("timestamp", String(ts));
        u.searchParams.set("sign", btoa(String.fromCharCode(...new Uint8Array(sig))));
      }
      return { url: u.toString(), headers: JSON_HEADERS, body: JSON.stringify({ msgtype: "markdown", markdown: { title: p.title, text: p.body ? `**${p.title}**

${p.body}` : `**${p.title}**` } }) };
    }
    case "telegram":
      return { url: cfg2.url, headers: JSON_HEADERS, body: JSON.stringify({ text: p.body ? `<b>${escHtml(p.title)}</b>
${escHtml(p.body)}` : `<b>${escHtml(p.title)}</b>`, parse_mode: "HTML", ...p.link ? { reply_markup: { inline_keyboard: [[{ text: "Actions Cronhub \u4EEA\u8868\u76D8", url: p.link }]] } } : {} }) };
    case "bark":
      return { url: cfg2.url, headers: JSON_HEADERS, body: JSON.stringify({ title: p.title, body: p.body, group: "Cronhub" }) };
    case "pushplus": {
      const u = new URL(cfg2.url);
      const token = u.searchParams.get("token") ?? "";
      const topic = u.searchParams.get("topic");
      const channel = u.searchParams.get("channel");
      u.search = "";
      return { url: u.toString(), headers: JSON_HEADERS, body: JSON.stringify({ token, title: p.title, content: p.body || p.title, ...topic ? { topic } : {}, ...channel ? { channel } : {} }) };
    }
    case "serverchan":
      return { url: cfg2.url, ...form({ title: p.title, desp: p.body }) };
    case "pushme": {
      const u = new URL(cfg2.url);
      const pushKey = u.searchParams.get("push_key") ?? "";
      u.search = "";
      return { url: u.toString(), ...form({ push_key: pushKey, title: p.title, content: p.body }) };
    }
    case "gotify":
      return { url: cfg2.url, headers: JSON_HEADERS, body: JSON.stringify({ title: p.title, message: p.body || p.title, priority: 5 }) };
    case "ntfy": {
      const u = new URL(cfg2.url);
      const token = u.searchParams.get("token");
      u.search = "";
      const title64 = btoa(String.fromCharCode(...new TextEncoder().encode(p.title)));
      return {
        url: u.toString(),
        headers: { "Content-Type": "text/plain; charset=utf-8", Title: `=?utf-8?B?${title64}?=`, Priority: "4", ...token ? { Authorization: `Bearer ${token}` } : {} },
        body: p.body || p.title
      };
    }
    case "generic":
      return { url: cfg2.url, headers: JSON_HEADERS, body: JSON.stringify(p) };
  }
}
async function sendNotify(cfg2, payload, fetchFn = fetch, timeoutMs = 8e3) {
  const req = await buildNotifyRequest(cfg2, payload);
  if (!checkPublicUrl(req.url, true).ok) return false;
  try {
    const res = await fetchFn(req.url, {
      method: "POST",
      headers: req.headers,
      body: req.body,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs)
    });
    const ok = res.ok;
    await drainBody(res);
    return ok;
  } catch {
    return false;
  }
}
function notifyTargets(row, channels) {
  if (row.notify !== 1) return [];
  if (!row.notify_channel_ids) return channels;
  try {
    const ids = JSON.parse(row.notify_channel_ids);
    if (!Array.isArray(ids) || ids.length === 0) return channels;
    const set = new Set(ids.filter((x) => typeof x === "number"));
    return channels.filter((ch) => set.has(ch.id));
  } catch {
    return channels;
  }
}
async function sendNotifications(notifications, channels, fetchFn) {
  if (notifications.length === 0 || channels.length === 0) return;
  const sends = [];
  for (const n of notifications) {
    for (const ch of n.channels) sends.push(sendNotify(ch, n.payload, fetchFn, 8e3));
  }
  await Promise.allSettled(sends);
}
function compose2(event, line, extra, link) {
  return { event, title: line, body: extra ?? "", ...link ? { link } : {} };
}
function dashboardLink(instance, path = "/monitors") {
  return instance && instance.includes(".") ? `https://${instance}${path}` : void 0;
}
function notifyJobFailed(p) {
  return compose2("job_failed", `[\u274C \u89E6\u53D1\u5931\u8D25] ${p.name}`, withTime(p, p.error ? [p.error] : []), dashboardLink(p.instance, "/jobs"));
}
function notifyJobAutoPaused(p) {
  return compose2("job_auto_paused", `[\u26D4 \u5DF2\u81EA\u52A8\u505C\u7528] ${p.name}`, withTime(p, p.error ? [p.error] : []), dashboardLink(p.instance, "/jobs"));
}
function notifyWorkflowFailed(p) {
  const lines = [`\u7ED3\u8BBA: ${p.conclusion}`];
  if (p.runUrl) lines.push(p.runUrl);
  return compose2("workflow_failed", `[\u274C \u6267\u884C\u5931\u8D25] ${p.name}`, withTime(p, lines), dashboardLink(p.instance, "/runs"));
}
function notifyAccountInvalid(p) {
  return compose2("account_invalid", `[\u{1F511} PAT \u5DF2\u5931\u6548] ${p.name}`, withTime(p, ["\u8BF7\u5230\u300C\u8D26\u53F7\u300D\u9875\u66F4\u65B0\u4EE4\u724C"]), dashboardLink(p.instance, "/accounts"));
}
function notifyBackupFailed(p) {
  return compose2("job_failed", "[\u274C \u5907\u4EFD\u5931\u8D25] \u5B9A\u65F6\u5907\u4EFD", withTime(p, [p.error]), dashboardLink(p.instance, "/"));
}
function notifyBackupWarning(p) {
  return compose2("job_failed", "[\u26A0\uFE0F \u5907\u4EFD\u6587\u4EF6\u8FC7\u5927] \u5B9A\u65F6\u5907\u4EFD", withTime(p, [p.message]), dashboardLink(p.instance, "/"));
}
function formatNotifyTime(now) {
  const parts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).formatToParts(now);
  const get = (t) => parts.find((x) => x.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")} CST`;
}
function contextLines(p, detail) {
  const lines = [];
  if (p.target) lines.push(`\u76EE\u6807: ${p.target}`);
  if (detail) lines.push(detail);
  return lines;
}
function withTime(p, lines) {
  if (p.time) lines.push(`\u65F6\u95F4: ${p.time}`);
  return lines.length ? lines.join("\n") : void 0;
}
function linkExtra(p, detail) {
  const lines = contextLines(p, detail);
  if (p.linkJobName) lines.push(`\u5DF2\u8054\u52A8\u89E6\u53D1\u300C${p.linkJobName}\u300D`);
  if (p.linkUrlLabel) lines.push(`\u5DF2\u8BBF\u95EE\u89E6\u53D1URL ${p.linkUrlLabel}`);
  return withTime(p, lines);
}
function notifyMonitorDown(p) {
  return compose2("monitor_down", `[\u{1F534} \u79BB\u7EBF] ${p.name}`, linkExtra(p, p.error), dashboardLink(p.instance));
}
function notifyMonitorUp(p) {
  const probe = p.httpStatus != null ? `HTTP ${p.httpStatus}${p.latencyMs != null ? ` \xB7 ${p.latencyMs}ms` : ""}` : null;
  return compose2("monitor_up", `[\u2705 \u6062\u590D] ${p.name}`, linkExtra(p, probe), dashboardLink(p.instance));
}
function notifyLinkJobFailed(p) {
  return compose2("job_failed", `[\u274C \u8054\u52A8\u89E6\u53D1\u5931\u8D25] ${p.name}`, withTime(p, contextLines(p, p.error)), dashboardLink(p.instance));
}
function notifyLinkUrlFailed(p) {
  return compose2("job_failed", `[\u274C URL\u89E6\u53D1\u5931\u8D25] ${p.name}`, withTime(p, contextLines(p, p.error)), dashboardLink(p.instance));
}
function notifyTest(p = {}) {
  return compose2("test", "[\u{1F514} \u8FDE\u901A\u6B63\u5E38]", withTime(p, []), dashboardLink(p.instance, "/"));
}

// src/server/pool.ts
async function runPool(items, concurrency, fn) {
  let next = 0;
  async function worker() {
    while (next < items.length) await fn(items[next++]);
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker())
  );
}

// src/server/runtrack.ts
var TRACK_WINDOW_MS = 24 * 3600 * 1e3;
var CREATED_BEFORE_MS = 2 * 60 * 1e3;
var TRACK_LIMIT = 20;
var TRACK_CONCURRENCY = 5;
async function pollGhRuns(env2, now = Date.now(), fetchFn = fetch, opts) {
  const cutoff = now - TRACK_WINDOW_MS;
  const due = await env2.DB.prepare(
    `SELECT r.id AS run_id, r.job_id, r.triggered_at, r.gh_run_id, r.gh_state,
            j.repo, j.trigger_type, j.workflow_id, j.event_type, j.ref, j.name AS job_name,
            j.account_id, j.notify, j.notify_channel_ids
     FROM runs r JOIN jobs j ON r.job_id = j.id
     WHERE r.status='success' AND r.gh_state IN ('waiting','running')
       AND r.triggered_at > ?
     ORDER BY r.triggered_at ASC LIMIT ?`
  ).bind(cutoff, TRACK_LIMIT).all();
  const rows = due.results ?? [];
  const expired = await env2.DB.prepare(
    `SELECT id, job_id FROM runs
     WHERE status='success' AND gh_state IN ('waiting','running') AND triggered_at <= ? LIMIT ?`
  ).bind(cutoff, TRACK_LIMIT).all();
  for (const row of expired.results ?? []) {
    try {
      await env2.DB.prepare("UPDATE runs SET gh_state='unknown' WHERE id=?").bind(row.id).run();
    } catch {
    }
  }
  const result = { matched: 0, updated: 0, expired: expired.results?.length ?? 0 };
  if (rows.length === 0) return result;
  const accounts = /* @__PURE__ */ new Map();
  const deletedAccountIds = /* @__PURE__ */ new Set();
  for (const accountId of new Set(rows.map((r) => r.account_id))) {
    try {
      const account = await env2.DB.prepare("SELECT * FROM accounts WHERE id=?").bind(accountId).first();
      if (!account) {
        deletedAccountIds.add(accountId);
        continue;
      }
      accounts.set(accountId, { token: await decryptText(account.token_encrypted, env2.TOKEN_ENC_KEY), login: account.github_login });
    } catch {
    }
  }
  let channels = [];
  try {
    channels = await getChannels(env2);
  } catch {
  }
  const notifications = [];
  function isCompleted(r) {
    return r.status === "completed" && r.conclusion !== null;
  }
  const repoListCache = /* @__PURE__ */ new Map();
  const claimedRunIds = /* @__PURE__ */ new Set();
  async function processRow(row) {
    try {
      if (deletedAccountIds.has(row.account_id ?? 0)) {
        await env2.DB.prepare("UPDATE runs SET gh_state='unknown' WHERE id=?").bind(row.run_id).run();
        return;
      }
      const account = accounts.get(row.account_id ?? 0);
      if (!account) return;
      let current = null;
      if (row.gh_run_id) {
        const res = await getWorkflowRun(account.token, row.repo, row.gh_run_id, fetchFn, 15e3);
        if (res.ok) current = res.run;
      } else {
        const cacheKey2 = `${row.account_id ?? 0}|${row.repo}|${row.trigger_type}|${row.workflow_id ?? ""}`;
        let listPromise = repoListCache.get(cacheKey2);
        if (!listPromise) {
          listPromise = listWorkflowRuns(account.token, {
            repo: row.repo,
            workflowId: row.trigger_type === "workflow_dispatch" ? row.workflow_id : null,
            event: row.trigger_type === "repository_dispatch" ? "repository_dispatch" : "workflow_dispatch"
          }, fetchFn, 15e3).then((res) => res.ok ? res.runs : null);
          repoListCache.set(cacheKey2, listPromise);
        }
        const list = await listPromise;
        if (!list) return;
        current = await matchRun(row, list, env2, now, claimedRunIds);
      }
      if (!current) return;
      if (!row.gh_run_id) {
        result.matched++;
      }
      if (isCompleted(current)) {
        const failed = current.conclusion !== "success";
        const upd = row.gh_run_id ? await env2.DB.prepare(
          `UPDATE runs SET gh_state='done', gh_run_id=?, gh_conclusion=?, gh_run_url=?, gh_completed_at=? WHERE id=? AND gh_state IN ('waiting','running') AND gh_run_id=?`
        ).bind(current.run_id, current.conclusion, current.html_url, current.updated_at, row.run_id, current.run_id).run() : await env2.DB.prepare(
          `UPDATE runs SET gh_state='done', gh_run_id=?, gh_conclusion=?, gh_run_url=?, gh_completed_at=? WHERE id=? AND gh_state IN ('waiting','running') AND gh_run_id IS NULL`
        ).bind(current.run_id, current.conclusion, current.html_url, current.updated_at, row.run_id).run();
        if ((upd.meta.changes ?? 0) !== 1) return;
        result.updated++;
        if (failed) {
          const targets = notifyTargets(row, channels);
          if (targets.length > 0) {
            notifications.push({
              channels: targets,
              payload: notifyWorkflowFailed({
                name: row.job_name ?? `\u4EFB\u52A1#${row.job_id}`,
                conclusion: current.conclusion ?? "unknown",
                runUrl: current.html_url,
                instance: env2.INSTANCE_LABEL,
                time: formatNotifyTime(now)
              })
            });
          }
        }
      } else {
        if (!row.gh_run_id) {
          await env2.DB.prepare(`UPDATE runs SET gh_state='running', gh_run_id=?, gh_run_url=? WHERE id=? AND gh_run_id IS NULL AND gh_state IN ('waiting','running')`).bind(current.run_id, current.html_url, row.run_id).run();
        } else if (row.gh_state !== "running") {
          await env2.DB.prepare(`UPDATE runs SET gh_state='running' WHERE id=? AND gh_state='waiting'`).bind(row.run_id).run();
        }
      }
    } catch {
    }
  }
  await runPool(rows, TRACK_CONCURRENCY, processRow);
  const all = sendNotifications(notifications, channels, fetchFn);
  if (opts?.waitUntil) opts.waitUntil(all);
  else await all;
  return result;
}
async function matchRun(row, list, env2, now, claimedRunIds) {
  const windowStart = row.triggered_at - CREATED_BEFORE_MS;
  let taken;
  try {
    const ids = list.map((r) => r.run_id);
    const takenRows = ids.length ? await env2.DB.prepare(
      `SELECT DISTINCT r2.gh_run_id AS gid FROM runs r2
           JOIN jobs j2 ON r2.job_id = j2.id
           WHERE j2.repo = ? AND r2.gh_run_id IN (${ids.map(() => "?").join(",")})`
    ).bind(row.repo, ...ids).all() : { results: [] };
    taken = new Set((takenRows.results ?? []).map((r) => r.gid));
  } catch {
    taken = /* @__PURE__ */ new Set();
  }
  const effectiveRef = row.trigger_type === "workflow_dispatch" ? row.ref || "main" : null;
  const candidates = list.filter((r) => r.created_at >= windowStart && r.created_at <= now).filter((r) => !taken.has(r.run_id) && !claimedRunIds.has(r.run_id)).filter((r) => effectiveRef == null || r.head_branch === effectiveRef);
  if (candidates.length === 0) return null;
  let best = candidates[0];
  let bestDelta = Math.abs(candidates[0].created_at - row.triggered_at);
  for (const c of candidates.slice(1)) {
    const d = Math.abs(c.created_at - row.triggered_at);
    if (d < bestDelta) {
      best = c;
      bestDelta = d;
    }
  }
  claimedRunIds.add(best.run_id);
  return best;
}

// src/server/scheduler.ts
var SCHEDULE_CONCURRENCY = 8;
async function recordRun(env2, jobId, source, status, httpStatus, error) {
  const ghState = status === "success" ? "waiting" : null;
  await env2.DB.prepare(
    "INSERT INTO runs (job_id, triggered_at, source, status, http_status, error_message, gh_state) VALUES (?,?,?,?,?,?,?)"
  ).bind(jobId, Date.now(), source, status, httpStatus, error, ghState).run();
}
async function dispatchJob(env2, job, account, source) {
  let token;
  try {
    token = await decryptText(account.token_encrypted, env2.TOKEN_ENC_KEY);
  } catch {
    const msg = "token \u89E3\u5BC6\u5931\u8D25\uFF08TOKEN_ENC_KEY \u662F\u5426\u53D8\u66F4\uFF1F\uFF09";
    await recordRun(env2, job.id, source, "failed", 0, msg);
    return { ok: false, httpStatus: 0, error: msg };
  }
  const result = await triggerGithub(token, {
    repo: job.repo,
    triggerType: job.trigger_type,
    workflowId: job.workflow_id,
    eventType: job.event_type,
    ref: job.ref,
    inputsJson: job.inputs_json
  }, fetch, 15e3, 1e3);
  await recordRun(env2, job.id, source, result.ok ? "success" : "failed", result.httpStatus, result.ok ? null : result.error);
  if (!result.ok && result.httpStatus === 401) {
    await env2.DB.prepare("UPDATE accounts SET status='invalid', updated_at=? WHERE id=?").bind(Date.now(), account.id).run();
  }
  return { ok: result.ok, httpStatus: result.httpStatus, error: result.ok ? void 0 : result.error };
}
async function triggerJobOnce(env2, jobId, source) {
  const job = await env2.DB.prepare("SELECT * FROM jobs WHERE id=?").bind(jobId).first();
  if (!job) return { notFound: true };
  const account = await env2.DB.prepare("SELECT * FROM accounts WHERE id=?").bind(job.account_id).first();
  if (!account) {
    await recordRun(env2, job.id, source, "failed", 0, "\u8D26\u53F7\u4E0D\u5B58\u5728");
    return { ok: false, httpStatus: 0, error: "\u8D26\u53F7\u4E0D\u5B58\u5728" };
  }
  return dispatchJob(env2, job, account, source);
}
async function runDueJobs(env2, now = Date.now(), ctx2) {
  try {
    await setSetting(env2, KEY_SCHEDULER_HEARTBEAT, String(now));
  } catch {
  }
  let channels = [];
  try {
    channels = await getChannels(env2);
  } catch {
  }
  const threshold = await getAutoPauseThreshold(env2);
  const notifications = [];
  const invalidNotified = /* @__PURE__ */ new Set();
  const due = await env2.DB.prepare(
    "SELECT * FROM jobs WHERE enabled=1 AND next_run_at<=? ORDER BY next_run_at ASC LIMIT 30"
  ).bind(now).all();
  const rows = due.results ?? [];
  let triggered = 0;
  let failed = 0;
  async function processJob(job) {
    try {
      const v = validateSchedule(JSON.parse(job.schedule_json));
      if (!v.ok) {
        await env2.DB.prepare(
          "UPDATE jobs SET next_run_at=?, updated_at=? WHERE id=? AND next_run_at=? AND enabled=1"
        ).bind(now + 30 * 6e4, now, job.id, job.next_run_at).run();
        return;
      }
      if (v.rule.type === "manual") {
        await env2.DB.prepare(
          "UPDATE jobs SET next_run_at=?, updated_at=? WHERE id=? AND next_run_at=? AND enabled=1"
        ).bind(MANUAL_NEXT_RUN_AT, now, job.id, job.next_run_at).run();
        return;
      }
      let newNext = computeNextRun(v.rule, job.next_run_at, Math.random, job.timezone ?? void 0, { fromActual: true });
      if (newNext <= now) newNext = computeNextRun(v.rule, now, Math.random, job.timezone ?? void 0);
      const claim = await env2.DB.prepare(
        "UPDATE jobs SET next_run_at=?, updated_at=? WHERE id=? AND next_run_at=? AND enabled=1"
      ).bind(newNext, now, job.id, job.next_run_at).run();
      if ((claim.meta.changes ?? 0) !== 1) return;
      const account = await env2.DB.prepare("SELECT * FROM accounts WHERE id=?").bind(job.account_id).first();
      if (!account) {
        await recordRun(env2, job.id, "schedule", "failed", 0, "\u8D26\u53F7\u4E0D\u5B58\u5728");
        failed++;
        return;
      }
      const result = await dispatchJob(env2, job, account, "schedule");
      if (result.ok) {
        triggered++;
        if ((job.fail_streak ?? 0) !== 0) {
          await env2.DB.prepare("UPDATE jobs SET fail_streak=? WHERE id=?").bind(0, job.id).run();
        }
      } else {
        failed++;
        await env2.DB.prepare("UPDATE jobs SET fail_streak=fail_streak+1 WHERE id=? AND enabled=1").bind(job.id).run();
        const cur = await env2.DB.prepare("SELECT fail_streak FROM jobs WHERE id=?").bind(job.id).first();
        const streak = cur?.fail_streak ?? (job.fail_streak ?? 0) + 1;
        let paused = false;
        if (threshold > 0 && streak >= threshold) {
          const pause = await env2.DB.prepare(
            "UPDATE jobs SET enabled=0, updated_at=? WHERE id=? AND enabled=1"
          ).bind(now, job.id).run();
          paused = (pause.meta.changes ?? 0) === 1;
        }
        const jobChannels = notifyTargets(job, channels);
        if (jobChannels.length > 0) {
          notifications.push({
            channels: jobChannels,
            payload: paused ? notifyJobAutoPaused({ name: job.name, error: result.error, instance: env2.INSTANCE_LABEL, time: formatNotifyTime(now) }) : notifyJobFailed({ name: job.name, error: result.error, instance: env2.INSTANCE_LABEL, time: formatNotifyTime(now) })
          });
        }
        if (result.httpStatus === 401 && channels.length > 0 && !invalidNotified.has(account.id)) {
          invalidNotified.add(account.id);
          notifications.push({
            channels,
            payload: notifyAccountInvalid({ name: account.name, instance: env2.INSTANCE_LABEL, time: formatNotifyTime(now) })
          });
        }
      }
      await env2.DB.prepare("UPDATE jobs SET last_run_at=? WHERE id=?").bind(now, job.id).run();
    } catch (e) {
      failed++;
      const msg = `\u8C03\u5EA6\u5668\u5185\u90E8\u9519\u8BEF: ${e.message}`.slice(0, 500);
      try {
        await recordRun(env2, job.id, "schedule", "failed", 0, msg);
      } catch {
      }
      try {
        await env2.DB.prepare(
          "UPDATE jobs SET next_run_at=?, updated_at=? WHERE id=? AND next_run_at=? AND enabled=1"
        ).bind(now + 30 * 6e4, now, job.id, job.next_run_at).run();
      } catch {
      }
    }
  }
  await runPool(rows, SCHEDULE_CONCURRENCY, processJob);
  const tail = (async () => {
    await sendNotifications(notifications, channels, fetch);
    try {
      await pollGhRuns(env2, now, fetch, {
        waitUntil: ctx2 ? ctx2.waitUntil.bind(ctx2) : void 0
      });
    } catch {
    }
  })();
  if (ctx2) ctx2.waitUntil(tail);
  else await tail;
  try {
    await cleanupOldRows(env2, "runs", KEY_RUNS_RETENTION, DEFAULT_RUN_RETENTION_DAYS, now);
  } catch {
  }
  return { triggered, failed };
}

// src/server/repo.ts
var REPO_RE = /^[\w.-]+\/[\w.-]+$/;
var SLUG_RE = /^(?!-)[\w.\-/]+(?<![\/.])$/;
function hasDotSegment(s) {
  return s.split("/").some((p) => p === "." || p === "..");
}
function isValidRepo(repo) {
  return REPO_RE.test(repo) && !hasDotSegment(repo);
}
function isValidWorkflow(workflow) {
  return SLUG_RE.test(workflow) && !hasDotSegment(workflow) && !workflow.includes("..");
}
function isValidRef(ref) {
  return SLUG_RE.test(ref) && !ref.startsWith(".") && !ref.includes("..") && !ref.endsWith(".lock");
}

// src/server/report-status.ts
var REPORT_GRACE_MS = 5 * 6e4;
var REPORT_UNTRACKED_GRACE_MS = 2 * 36e5;
async function writebackTrackedSince(env2) {
  const row = await env2.DB.prepare("SELECT applied_at FROM schema_migrations WHERE id=11").first();
  return row?.applied_at ?? 0;
}
function writebackStatus(job, latestRun, now, trackedSince = 0) {
  let type = "";
  try {
    type = JSON.parse(job.schedule_json).type ?? "";
  } catch {
  }
  if (type !== "script") return null;
  if (!latestRun) {
    return job.last_report_at ? { state: "reported", reported_at: job.last_report_at } : { state: "never", reported_at: null };
  }
  const reportedAt = latestRun.reported_at ?? (job.last_report_at != null && job.last_report_at >= latestRun.triggered_at ? job.last_report_at : null);
  if (reportedAt != null) return { state: "reported", reported_at: reportedAt };
  if (latestRun.triggered_at < trackedSince) return { state: "never", reported_at: null };
  if (latestRun.gh_state === "waiting" || latestRun.gh_state === "running")
    return { state: "waiting", reported_at: null };
  const deadline = latestRun.gh_completed_at != null ? latestRun.gh_completed_at + REPORT_GRACE_MS : latestRun.triggered_at + REPORT_UNTRACKED_GRACE_MS;
  return { state: now <= deadline ? "waiting" : "missing", reported_at: null };
}

// src/server/routes/jobs.ts
var jobRoutes = new Hono2();
async function findMissingIds(env2, table, ids) {
  const real = ids.filter((x) => typeof x === "number");
  if (real.length === 0) return [];
  const rows = await env2.DB.prepare(`SELECT id FROM ${table}`).all();
  const known = new Set((rows.results ?? []).map((r) => r.id));
  return real.filter((id) => !known.has(id));
}
async function assertChannelsExist(env2, idsJson) {
  if (!idsJson) return null;
  const ids = JSON.parse(idsJson);
  const missing = await findMissingIds(env2, "notify_channels", ids);
  return missing.length ? `\u901A\u77E5\u6E20\u9053\u4E0D\u5B58\u5728\uFF08id: ${missing.join(", ")}\uFF09\uFF0C\u8BF7\u91CD\u65B0\u9009\u62E9` : null;
}
var enabledFlag = (v) => v === 0 || v === false ? 0 : 1;
var notifyFlag = (v) => v === 1 || v === true ? 1 : 0;
function parseNotifyChannelIds(v) {
  if (!Array.isArray(v)) return null;
  const ids = [...new Set(v.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  return ids.length ? JSON.stringify(ids) : null;
}
function parseTimezoneField(v) {
  if (typeof v !== "string" || !v.trim()) return { ok: true, value: null };
  const timezone = v.trim();
  if (!isValidTimezone(timezone)) return { ok: false, error: "\u65F6\u533A\u540D\u79F0\u65E0\u6548\uFF08\u5E94\u4E3A IANA \u65F6\u533A\uFF0C\u5982 Asia/Shanghai\uFF09" };
  return { ok: true, value: timezone };
}
function registerReorderRoute(routes, table, notFoundError) {
  routes.put("/reorder", async (c) => {
    const body = await parseJsonObject(c);
    const ids = body?.ids;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 1e3 || !ids.every((x) => Number.isInteger(x) && x > 0) || new Set(ids).size !== ids.length) {
      return c.json({ ok: false, error: "ids \u5FC5\u987B\u662F\u4E0D\u91CD\u590D\u7684\u6B63\u6574\u6570\u6570\u7EC4" }, 400);
    }
    const found = await c.env.DB.prepare(
      `SELECT COUNT(*) AS n FROM ${table} WHERE id IN (${ids.map(() => "?").join(",")})`
    ).bind(...ids).first();
    if (!found || found.n !== ids.length) {
      return c.json({ ok: false, error: notFoundError }, 404);
    }
    await c.env.DB.batch(ids.map((id, i) => c.env.DB.prepare(`UPDATE ${table} SET sort_order=? WHERE id=?`).bind(i, id)));
    return c.json({ ok: true, data: { ids } });
  });
}
function validateJobBody(body) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 100) return { ok: false, error: "\u4EFB\u52A1\u540D\u5FC5\u586B\uFF08\u2264100 \u5B57\uFF09" };
  const account_id = Number(body.account_id);
  if (!Number.isInteger(account_id) || account_id < 1) return { ok: false, error: "\u8BF7\u9009\u62E9\u8D26\u53F7" };
  const repo = typeof body.repo === "string" ? body.repo.trim() : "";
  if (!isValidRepo(repo)) return { ok: false, error: "\u4ED3\u5E93\u683C\u5F0F\u5E94\u4E3A owner/repo" };
  const trigger_type = body.trigger_type;
  if (trigger_type !== "workflow_dispatch" && trigger_type !== "repository_dispatch")
    return { ok: false, error: "\u89E6\u53D1\u7C7B\u578B\u5FC5\u987B\u662F workflow_dispatch / repository_dispatch" };
  let workflow_id = null;
  let event_type = null;
  let ref = null;
  if (trigger_type === "workflow_dispatch") {
    workflow_id = typeof body.workflow_id === "string" ? body.workflow_id.trim() : "";
    if (!isValidWorkflow(workflow_id))
      return { ok: false, error: "\u8BF7\u586B\u5199 workflow \u6587\u4EF6\u540D\uFF08\u5982 run.yml\uFF09\u6216 workflow ID" };
    ref = typeof body.ref === "string" && body.ref.trim() ? body.ref.trim() : "main";
    if (!isValidRef(ref)) return { ok: false, error: "\u5206\u652F / \u6807\u7B7E\u540D\u975E\u6CD5\uFF08\u5982 main\u3001feature/x\u3001v1.0\uFF09" };
  } else {
    event_type = typeof body.event_type === "string" ? body.event_type.trim() : "";
    if (!event_type || event_type.length > 100) return { ok: false, error: "\u8BF7\u586B\u5199 repository_dispatch \u4E8B\u4EF6\u7C7B\u578B" };
  }
  let inputs_json = null;
  if (typeof body.inputs_json === "string" && body.inputs_json.trim()) {
    try {
      const v = JSON.parse(body.inputs_json);
      if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error();
    } catch {
      return { ok: false, error: "inputs / payload \u5FC5\u987B\u662F JSON \u5BF9\u8C61" };
    }
    inputs_json = body.inputs_json.trim();
  }
  const sv = validateSchedule(body.schedule);
  if (!sv.ok) return { ok: false, error: sv.error };
  const enabled = enabledFlag(body.enabled);
  const notify = notifyFlag(body.notify);
  const notify_channel_ids = parseNotifyChannelIds(body.notify_channel_ids);
  const tz = parseTimezoneField(body.timezone);
  if (!tz.ok) return { ok: false, error: tz.error };
  const timezone = tz.value;
  return { ok: true, data: { name, account_id, repo, trigger_type, workflow_id, event_type, ref, inputs_json, notify, notify_channel_ids, timezone }, schedule: sv.rule, enabled };
}
jobRoutes.get("/", async (c) => {
  const rows = await c.env.DB.prepare(
    "SELECT j.*, a.name AS account_name FROM jobs j LEFT JOIN accounts a ON j.account_id=a.id ORDER BY j.enabled DESC, j.sort_order ASC, j.id DESC"
  ).all();
  const jobs = rows.results ?? [];
  const now = Date.now();
  const trackedSince = jobs.length ? await writebackTrackedSince(c.env) : 0;
  const data = [];
  for (const job of jobs) {
    let writeback = writebackStatus(job, null, now, trackedSince);
    if (writeback) {
      const latest = await c.env.DB.prepare(
        "SELECT triggered_at, gh_state, gh_completed_at, reported_at FROM runs WHERE job_id=? ORDER BY triggered_at DESC, id DESC LIMIT 1"
      ).bind(job.id).first();
      writeback = writebackStatus(job, latest, now, trackedSince);
    }
    data.push({ ...job, writeback });
  }
  return c.json({ ok: true, data });
});
jobRoutes.post("/", async (c) => {
  const body = await parseJsonObject(c);
  if (!body) return c.json({ ok: false, error: "\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61" }, 400);
  const v = validateJobBody(body);
  if (!v.ok) return c.json({ ok: false, error: v.error }, 400);
  const acc = await c.env.DB.prepare("SELECT id FROM accounts WHERE id=?").bind(v.data.account_id).first();
  if (!acc) return c.json({ ok: false, error: "\u6240\u9009\u8D26\u53F7\u4E0D\u5B58\u5728" }, 400);
  const chErr = await assertChannelsExist(c.env, v.data.notify_channel_ids);
  if (chErr) return c.json({ ok: false, error: chErr }, 400);
  const now = Date.now();
  const next_run_at = computeNextRun(v.schedule, now, Math.random, v.data.timezone ?? void 0);
  const job = await c.env.DB.prepare(
    "INSERT INTO jobs (name, account_id, repo, trigger_type, workflow_id, event_type, ref, inputs_json, schedule_json, notify, notify_channel_ids, timezone, enabled, sort_order, next_run_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,(SELECT COALESCE(MIN(sort_order), 0) - 1 FROM jobs),?,?,?) RETURNING *"
  ).bind(
    v.data.name,
    v.data.account_id,
    v.data.repo,
    v.data.trigger_type,
    v.data.workflow_id,
    v.data.event_type,
    v.data.ref,
    v.data.inputs_json,
    JSON.stringify(v.schedule),
    v.data.notify,
    v.data.notify_channel_ids,
    v.data.timezone,
    v.enabled,
    next_run_at,
    now,
    now
  ).first();
  return c.json({ ok: true, data: job }, 201);
});
registerReorderRoute(jobRoutes, "jobs", "\u4EFB\u52A1\u4E0D\u5B58\u5728");
jobRoutes.put("/:id", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id \u5FC5\u987B\u662F\u6B63\u6574\u6570" }, 400);
  const job = await c.env.DB.prepare("SELECT * FROM jobs WHERE id=?").bind(id).first();
  if (!job) return c.json({ ok: false, error: "\u4EFB\u52A1\u4E0D\u5B58\u5728" }, 404);
  const body = await parseJsonObject(c);
  if (!body) return c.json({ ok: false, error: "\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61" }, 400);
  const v = validateJobBody(body);
  if (!v.ok) return c.json({ ok: false, error: v.error }, 400);
  const acc = await c.env.DB.prepare("SELECT id FROM accounts WHERE id=?").bind(v.data.account_id).first();
  if (!acc) return c.json({ ok: false, error: "\u6240\u9009\u8D26\u53F7\u4E0D\u5B58\u5728" }, 400);
  const chErr = await assertChannelsExist(c.env, v.data.notify_channel_ids);
  if (chErr) return c.json({ ok: false, error: chErr }, 400);
  const now = Date.now();
  const wasScript = (() => {
    try {
      return JSON.parse(job.schedule_json).type === "script";
    } catch {
      return false;
    }
  })();
  const next_run_at = wasScript && v.schedule.type === "script" ? job.next_run_at : computeNextRun(v.schedule, now, Math.random, v.data.timezone ?? void 0);
  await c.env.DB.prepare(
    "UPDATE jobs SET name=?, account_id=?, repo=?, trigger_type=?, workflow_id=?, event_type=?, ref=?, inputs_json=?, schedule_json=?, notify=?, notify_channel_ids=?, timezone=?, enabled=?, next_run_at=?, updated_at=? WHERE id=?"
  ).bind(
    v.data.name,
    v.data.account_id,
    v.data.repo,
    v.data.trigger_type,
    v.data.workflow_id,
    v.data.event_type,
    v.data.ref,
    v.data.inputs_json,
    JSON.stringify(v.schedule),
    v.data.notify,
    v.data.notify_channel_ids,
    v.data.timezone,
    v.enabled,
    next_run_at,
    now,
    id
  ).run();
  const updated = await c.env.DB.prepare("SELECT * FROM jobs WHERE id=?").bind(id).first();
  return c.json({ ok: true, data: updated });
});
jobRoutes.post("/:id/toggle", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id \u5FC5\u987B\u662F\u6B63\u6574\u6570" }, 400);
  const job = await c.env.DB.prepare("SELECT * FROM jobs WHERE id=?").bind(id).first();
  if (!job) return c.json({ ok: false, error: "\u4EFB\u52A1\u4E0D\u5B58\u5728" }, 404);
  const newEnabled = job.enabled === 1 ? 0 : 1;
  let nextRun = job.next_run_at;
  if (newEnabled === 1) {
    try {
      const sv = validateSchedule(JSON.parse(job.schedule_json));
      if (sv.ok && !(sv.rule.type === "script" && job.next_run_at > Date.now())) nextRun = computeNextRun(sv.rule, Date.now(), Math.random, job.timezone ?? void 0);
    } catch {
    }
  }
  await c.env.DB.prepare("UPDATE jobs SET enabled=?, next_run_at=?, updated_at=?, fail_streak=0 WHERE id=?").bind(newEnabled, nextRun, Date.now(), id).run();
  return c.json({ ok: true, data: { enabled: newEnabled, next_run_at: nextRun } });
});
jobRoutes.post("/:id/trigger", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id \u5FC5\u987B\u662F\u6B63\u6574\u6570" }, 400);
  const result = await triggerJobOnce(c.env, id, "manual");
  if ("notFound" in result) return c.json({ ok: false, error: "\u4EFB\u52A1\u4E0D\u5B58\u5728" }, 404);
  if (!result.ok) return c.json({ ok: false, error: result.error ?? "\u89E6\u53D1\u5931\u8D25" }, 400);
  return c.json({ ok: true, data: null });
});
jobRoutes.delete("/:id", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id \u5FC5\u987B\u662F\u6B63\u6574\u6570" }, 400);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE monitors SET on_down_job_id=NULL, updated_at=? WHERE on_down_job_id=?").bind(Date.now(), id),
    c.env.DB.prepare("UPDATE monitors SET on_up_job_id=NULL, updated_at=? WHERE on_up_job_id=?").bind(Date.now(), id),
    c.env.DB.prepare("DELETE FROM runs WHERE job_id=?").bind(id),
    c.env.DB.prepare("DELETE FROM jobs WHERE id=?").bind(id)
  ]);
  return c.json({ ok: true, data: null });
});
var jobs_default = jobRoutes;

// src/server/beats.ts
async function fetchLatestBeats(env2, monitorIds, per) {
  const out = /* @__PURE__ */ new Map();
  await Promise.all(
    monitorIds.map(async (id) => {
      const rows = await env2.DB.prepare(
        `SELECT id, created_at, status, http_status, latency_ms, error_message
         FROM heartbeats WHERE monitor_id=? ORDER BY created_at DESC, id DESC LIMIT ?`
      ).bind(id, per).all();
      const list = (rows.results ?? []).slice().sort((a, b) => a.created_at - b.created_at || a.id - b.id);
      out.set(id, list);
    })
  );
  return out;
}

// src/server/monitor.ts
var PROBE_CONCURRENCY = 5;
var PROBES_PER_WAKE = 10;
var KEYWORD_MAX_BYTES = 1024 * 1024;
var DEFAULT_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
};
async function readBodyPrefix(res, maxBytes = KEYWORD_MAX_BYTES) {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let bytes = 0;
  let text = "";
  try {
    while (bytes < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      text += decoder.decode(value, { stream: true });
    }
  } catch {
  } finally {
    try {
      await reader.cancel();
    } catch {
    }
  }
  return text;
}
function linkUrlLabel(raw2) {
  try {
    const u = new URL(raw2);
    return `${u.origin}${u.pathname}`;
  } catch {
    return "\u89E6\u53D1URL";
  }
}
async function triggerLinkUrl(rawUrl, fetchFn = fetch, timeoutMs = 1e4) {
  const label = linkUrlLabel(rawUrl);
  const urlCheck = checkPublicUrl(rawUrl);
  if (!urlCheck.ok) return { ok: false, label, error: `URL \u4E0D\u5B89\u5168\uFF1A${urlCheck.error}` };
  try {
    let target = urlCheck.url.href;
    let res = await fetchFn(target, {
      method: "GET",
      headers: { "User-Agent": "cronhub-monitor-trigger", Accept: "*/*" },
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs)
    });
    for (let hop = 0; hop < 3 && res.status >= 300 && res.status < 400; hop++) {
      const loc = res.headers.get("location");
      if (!loc) break;
      const next = new URL(loc, target);
      const hopCheck = checkPublicUrl(next.href);
      if (!hopCheck.ok) {
        await drainBody(res);
        return { ok: false, label, error: `\u91CD\u5B9A\u5411\u76EE\u6807\u4E0D\u5B89\u5168\uFF1A${hopCheck.error}` };
      }
      await drainBody(res);
      target = hopCheck.url.href;
      res = await fetchFn(target, {
        method: "GET",
        headers: { "User-Agent": "cronhub-monitor-trigger", Accept: "*/*" },
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs)
      });
    }
    const status = res.status;
    await drainBody(res);
    if (status >= 200 && status < 400) return { ok: true, label, error: null };
    return { ok: false, label, error: `\u72B6\u6001\u7801 ${status}` };
  } catch (e) {
    const err = e;
    const timedOut = err.name === "TimeoutError" || err.name === "AbortError";
    return { ok: false, label, error: timedOut ? `\u8BBF\u95EE\u8D85\u65F6\uFF08${Math.round(timeoutMs / 1e3)}s \u65E0\u54CD\u5E94\uFF09` : "\u7F51\u7EDC\u9519\u8BEF" };
  }
}
function parseExpectedCodes(raw2) {
  if (typeof raw2 === "number") return raw2 === 0 ? [[200, 299]] : [[raw2, raw2]];
  if (typeof raw2 !== "string") return [[200, 299]];
  const ranges = [];
  for (const t of raw2.split(",").map((s) => s.trim()).filter(Boolean)) {
    const m = /^(\d{3})-(\d{3})$/.exec(t);
    if (m) {
      ranges.push([Number(m[1]), Number(m[2])]);
      continue;
    }
    if (/^\d{3}$/.test(t)) {
      const n = Number(t);
      ranges.push([n, n]);
    }
  }
  return ranges.length ? ranges : [[200, 299]];
}
function normalizeExpectedCodes(raw2) {
  return parseExpectedCodes(raw2).map(([lo, hi]) => lo === hi ? String(lo) : `${lo}-${hi}`).join(",");
}
var minuteFmtCache = /* @__PURE__ */ new Map();
function localMinuteOfDay(now, tz) {
  const key = tz || "UTC";
  let fmt = minuteFmtCache.get(key);
  if (!fmt) {
    try {
      fmt = new Intl.DateTimeFormat("en-US", { timeZone: key, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
      minuteFmtCache.set(key, fmt);
    } catch {
      return null;
    }
  }
  const [h, m] = fmt.format(new Date(now)).split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
}
function hhmmToMinute(v) {
  const m = /^(\d{1,2}):(\d{2})$/.exec((v ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  return h <= 23 && min <= 59 ? h * 60 + min : null;
}
function inPauseWindow(m, now) {
  const start = hhmmToMinute(m.pause_start);
  const end = hhmmToMinute(m.pause_end);
  if (start === null || end === null || start === end) return false;
  const cur = localMinuteOfDay(now, m.timezone);
  if (cur === null) return false;
  return start < end ? cur >= start && cur < end : cur >= start || cur < end;
}
function pauseEndsAt(m, now) {
  const end = hhmmToMinute(m.pause_end);
  const cur = localMinuteOfDay(now, m.timezone);
  if (end === null || cur === null) return null;
  const ahead = (end - cur + 1440) % 1440;
  return now + Math.max(ahead, 1) * 6e4;
}
var SENSITIVE_HEADERS = /* @__PURE__ */ new Set(["authorization", "cookie", "proxy-authorization"]);
function stripSensitiveHeaders(headers) {
  const out = {};
  for (const [k, v] of Object.entries(headers)) {
    if (!SENSITIVE_HEADERS.has(k.toLowerCase())) out[k] = v;
  }
  return out;
}
async function probeMonitor(monitor, fetchFn = fetch) {
  const started = performance.now();
  const urlCheck = checkPublicUrl(monitor.url);
  if (!urlCheck.ok) {
    return { status: "down", http_status: null, latency_ms: 0, error: `URL \u4E0D\u5B89\u5168\uFF1A${urlCheck.error}` };
  }
  let headers = { ...DEFAULT_HEADERS };
  if (monitor.headers_json) {
    try {
      const parsed = JSON.parse(monitor.headers_json);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === "string" && !isDangerousHeader(k)) headers[k] = v;
        }
      }
    } catch {
    }
  }
  let res;
  try {
    let target = urlCheck.url.href;
    res = await fetchFn(target, {
      method: monitor.method,
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(monitor.timeout_ms)
    });
    for (let hop = 0; hop < 3 && res.status >= 300 && res.status < 400; hop++) {
      const loc = res.headers.get("location");
      if (!loc) break;
      const next = new URL(loc, target);
      const hopCheck = checkPublicUrl(next.href);
      if (!hopCheck.ok) {
        await drainBody(res);
        return { status: "down", http_status: res.status, latency_ms: Math.round(performance.now() - started), error: `\u91CD\u5B9A\u5411\u76EE\u6807\u4E0D\u5B89\u5168\uFF1A${hopCheck.error}` };
      }
      await drainBody(res);
      if (next.origin !== new URL(target).origin) headers = stripSensitiveHeaders(headers);
      target = hopCheck.url.href;
      res = await fetchFn(target, {
        method: monitor.method,
        headers,
        redirect: "manual",
        signal: AbortSignal.timeout(monitor.timeout_ms)
      });
    }
  } catch (e) {
    const err = e;
    const timedOut = err.name === "TimeoutError" || err.name === "AbortError";
    return {
      status: "down",
      http_status: null,
      latency_ms: Math.round(performance.now() - started),
      error: timedOut ? `\u63A2\u6D4B\u8D85\u65F6\uFF08${Math.round(monitor.timeout_ms / 1e3)}s \u65E0\u54CD\u5E94\uFF09` : `\u7F51\u7EDC\u9519\u8BEF\uFF1A${err.message}`.slice(0, 500)
    };
  }
  const latency = Math.round(performance.now() - started);
  const ranges = parseExpectedCodes(monitor.expected_status);
  const expectedOk = ranges.some(([lo, hi]) => res.status >= lo && res.status <= hi);
  if (!expectedOk) {
    await drainBody(res);
    return {
      status: "down",
      http_status: res.status,
      latency_ms: latency,
      error: `\u72B6\u6001\u7801 ${res.status}\uFF08\u671F\u671B ${normalizeExpectedCodes(monitor.expected_status)}\uFF09`
    };
  }
  if (monitor.keyword && monitor.method === "GET") {
    const body = await readBodyPrefix(res);
    if (!body.includes(monitor.keyword)) {
      return {
        status: "down",
        http_status: res.status,
        latency_ms: latency,
        error: `\u54CD\u5E94\u4F53\u672A\u5305\u542B\u5173\u952E\u8BCD\u300C${monitor.keyword}\u300D`
      };
    }
  } else {
    await drainBody(res);
  }
  return { status: "up", http_status: res.status, latency_ms: latency, error: null };
}
async function probeAndRecord(env2, monitor, now, source, fetchFn = fetch) {
  const result = await probeMonitor(monitor, fetchFn);
  await env2.DB.prepare(
    "INSERT INTO heartbeats (monitor_id, created_at, status, http_status, latency_ms, error_message) VALUES (?,?,?,?,?,?)"
  ).bind(monitor.id, now, result.status, result.http_status, result.latency_ms, result.error).run();
  const prevStatus = monitor.status;
  const prevFailStreak = monitor.fail_streak ?? 0;
  let failStreak = prevFailStreak;
  let status = prevStatus;
  let downTransition = false;
  let upTransition = false;
  if (result.status === "up") {
    failStreak = 0;
    upTransition = prevStatus === "down";
    status = "up";
  } else if (source === "schedule") {
    failStreak += 1;
    if (prevStatus !== "down" && failStreak >= (monitor.fail_threshold || 1)) {
      downTransition = true;
      status = "down";
    }
  }
  const upd = await env2.DB.prepare(
    "UPDATE monitors SET status=?, fail_streak=?, last_latency_ms=?, last_run_at=?, updated_at=? WHERE id=? AND status=? AND fail_streak=?"
  ).bind(status, failStreak, result.latency_ms, now, now, monitor.id, prevStatus, prevFailStreak).run();
  if ((upd.meta.changes ?? 0) !== 1) {
    downTransition = false;
    upTransition = false;
    const cur = await env2.DB.prepare("SELECT fail_streak FROM monitors WHERE id=?").bind(monitor.id).first();
    if (cur) failStreak = cur.fail_streak;
  }
  let linkJobName = null;
  let linkError = null;
  const linkJobId = downTransition ? monitor.on_down_job_id : upTransition ? monitor.on_up_job_id : null;
  if (linkJobId) {
    const job = await env2.DB.prepare("SELECT id, name FROM jobs WHERE id=?").bind(linkJobId).first();
    if (!job) {
      linkError = "\u8054\u52A8\u4EFB\u52A1\u4E0D\u5B58\u5728\uFF08\u53EF\u80FD\u5DF2\u88AB\u5220\u9664\uFF09";
    } else {
      try {
        const r = await triggerJobOnce(env2, linkJobId, "monitor");
        if ("notFound" in r) linkError = "\u8054\u52A8\u4EFB\u52A1\u4E0D\u5B58\u5728";
        else if (!r.ok) linkError = r.error ?? "\u89E6\u53D1\u5931\u8D25";
        else linkJobName = job.name;
      } catch (e) {
        linkError = `\u8054\u52A8\u89E6\u53D1\u5F02\u5E38\uFF1A${e.message}`.slice(0, 500);
      }
    }
  }
  let linkUrlLabel2 = null;
  let linkUrlError = null;
  const linkUrl = downTransition ? monitor.on_down_url : upTransition ? monitor.on_up_url : null;
  if (linkUrl) {
    const r = await triggerLinkUrl(linkUrl, fetchFn);
    if (r.ok) linkUrlLabel2 = r.label;
    else linkUrlError = r.error ?? "\u8BBF\u95EE\u5931\u8D25";
  }
  return { result, downTransition, upTransition, failStreak, linkJobName, linkError, linkUrlLabel: linkUrlLabel2, linkUrlError };
}
function nextProbeAt(monitor, now) {
  if (!monitor.schedule_json) return { kind: "fallback" };
  let parsed;
  try {
    parsed = JSON.parse(monitor.schedule_json);
  } catch {
    return { kind: "invalid" };
  }
  const v = validateSchedule(parsed);
  if (!v.ok || v.rule.type === "script" || v.rule.type === "manual") return { kind: "invalid" };
  let next = computeNextRun(v.rule, monitor.next_run_at, Math.random, monitor.timezone ?? void 0, { fromActual: true });
  if (next <= now) next = computeNextRun(v.rule, now, Math.random, monitor.timezone ?? void 0);
  return { kind: "ok", nextRunAt: next };
}
async function runDueMonitors(env2, now = Date.now(), ctx2) {
  const due = await env2.DB.prepare(
    "SELECT * FROM monitors WHERE enabled=1 AND next_run_at<=? ORDER BY next_run_at ASC LIMIT ?"
  ).bind(now, PROBES_PER_WAKE).all();
  const rows = due.results ?? [];
  let channels = [];
  try {
    channels = await getChannels(env2);
  } catch {
  }
  const notifications = [];
  let probed = 0;
  let down = 0;
  async function processMonitor(monitor) {
    try {
      if (inPauseWindow(monitor, now)) {
        const endsAt = pauseEndsAt(monitor, now);
        if (endsAt !== null) {
          await env2.DB.prepare("UPDATE monitors SET next_run_at=?, updated_at=? WHERE id=? AND next_run_at=? AND enabled=1").bind(endsAt, now, monitor.id, monitor.next_run_at).run();
        }
        return;
      }
      const probe = nextProbeAt(monitor, now);
      let newNext;
      if (probe.kind === "invalid") {
        await env2.DB.prepare(
          "UPDATE monitors SET next_run_at=?, updated_at=? WHERE id=? AND next_run_at=? AND enabled=1"
        ).bind(now + 30 * 6e4, now, monitor.id, monitor.next_run_at).run();
        return;
      }
      newNext = probe.kind === "ok" ? probe.nextRunAt : now + monitor.interval_seconds * 1e3;
      const claim = await env2.DB.prepare(
        "UPDATE monitors SET next_run_at=?, updated_at=? WHERE id=? AND next_run_at=? AND enabled=1"
      ).bind(newNext, now, monitor.id, monitor.next_run_at).run();
      if ((claim.meta.changes ?? 0) !== 1) return;
      const outcome = await probeAndRecord(env2, monitor, now, "schedule", fetch);
      probed++;
      if (outcome.result.status === "down") down++;
      const mChannels = notifyTargets(monitor, channels);
      if (outcome.downTransition) {
        if (mChannels.length > 0) {
          notifications.push({
            channels: mChannels,
            payload: notifyMonitorDown({
              name: monitor.name,
              target: monitor.url,
              instance: env2.INSTANCE_LABEL,
              time: formatNotifyTime(now),
              error: outcome.result.error,
              linkJobName: outcome.linkJobName,
              linkUrlLabel: outcome.linkUrlLabel
            })
          });
          if (outcome.linkError) {
            notifications.push({
              channels: mChannels,
              payload: notifyLinkJobFailed({
                name: monitor.name,
                target: monitor.url,
                instance: env2.INSTANCE_LABEL,
                time: formatNotifyTime(now),
                error: outcome.linkError
              })
            });
          }
          if (outcome.linkUrlError) {
            notifications.push({
              channels: mChannels,
              payload: notifyLinkUrlFailed({
                name: monitor.name,
                target: monitor.url,
                instance: env2.INSTANCE_LABEL,
                time: formatNotifyTime(now),
                error: outcome.linkUrlError
              })
            });
          }
        }
      }
      if (outcome.upTransition && mChannels.length > 0) {
        notifications.push({
          channels: mChannels,
          payload: notifyMonitorUp({
            name: monitor.name,
            target: monitor.url,
            instance: env2.INSTANCE_LABEL,
            time: formatNotifyTime(now),
            httpStatus: outcome.result.http_status,
            latencyMs: outcome.result.latency_ms,
            linkJobName: outcome.linkJobName,
            linkUrlLabel: outcome.linkUrlLabel
          })
        });
        if (outcome.linkUrlError) {
          notifications.push({
            channels: mChannels,
            payload: notifyLinkUrlFailed({
              name: monitor.name,
              target: monitor.url,
              instance: env2.INSTANCE_LABEL,
              time: formatNotifyTime(now),
              error: outcome.linkUrlError
            })
          });
        }
      }
    } catch (e) {
      down++;
      try {
        await env2.DB.prepare(
          "INSERT INTO heartbeats (monitor_id, created_at, status, http_status, latency_ms, error_message) VALUES (?,?,?,?,?,?)"
        ).bind(monitor.id, now, "down", null, null, `\u8C03\u5EA6\u5668\u5185\u90E8\u9519\u8BEF: ${e.message}`.slice(0, 500)).run();
      } catch {
      }
    }
  }
  await runPool(rows, PROBE_CONCURRENCY, processMonitor);
  const tail = (async () => {
    await sendNotifications(notifications, channels, fetch);
  })();
  if (ctx2) ctx2.waitUntil(tail);
  else await tail;
  try {
    await cleanupOldRows(env2, "heartbeats", KEY_HEARTBEATS_RETENTION, DEFAULT_HEARTBEAT_RETENTION_DAYS, now);
  } catch {
  }
  return { probed, down };
}

// src/server/monitor-stats.ts
var DAY = 24 * 3600 * 1e3;
function uptimePct(total, up) {
  return Number(total) > 0 ? Math.round(Number(up) / Number(total) * 100) : null;
}
async function fetchMonitorStats(env2, ids, now, with30d = false) {
  const out = /* @__PURE__ */ new Map();
  if (ids.length === 0) return out;
  const placeholders = ids.map(() => "?").join(",");
  const extra = with30d ? `,
       SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) AS t30,
       SUM(CASE WHEN created_at>=? AND status='up' THEN 1 ELSE 0 END) AS u30,
       MAX(CASE WHEN created_at>=? AND status='up' THEN latency_ms END) AS max_latency_24h` : "";
  const rows = await env2.DB.prepare(
    `SELECT monitor_id,
       SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) AS t24,
       SUM(CASE WHEN created_at>=? AND status='up' THEN 1 ELSE 0 END) AS u24,
       SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) AS t7,
       SUM(CASE WHEN created_at>=? AND status='up' THEN 1 ELSE 0 END) AS u7,
       CAST(AVG(CASE WHEN created_at>=? AND status='up' THEN latency_ms END) AS INTEGER) AS avg_latency_24h
       ${extra}
     FROM heartbeats WHERE monitor_id IN (${placeholders}) AND created_at>=?
     GROUP BY monitor_id`
  ).bind(
    now - DAY,
    now - DAY,
    now - 7 * DAY,
    now - 7 * DAY,
    now - DAY,
    ...with30d ? [now - 30 * DAY, now - 30 * DAY, now - DAY] : [],
    ...ids,
    now - (with30d ? 30 : 7) * DAY
  ).all();
  for (const r of rows.results ?? []) {
    out.set(r.monitor_id, {
      monitor_id: r.monitor_id,
      t24: r.t24 ?? null,
      u24: r.u24 ?? null,
      t7: r.t7 ?? null,
      u7: r.u7 ?? null,
      t30: r.t30 ?? null,
      u30: r.u30 ?? null,
      avg_latency_24h: r.avg_latency_24h ?? null,
      max_latency_24h: r.max_latency_24h ?? null
    });
  }
  return out;
}

// src/server/routes/monitors.ts
var monitorRoutes = new Hono2();
function normalizeCodesInput(v) {
  const raw2 = typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : "";
  if (!raw2) return { ok: true, value: "200-299" };
  const tokens = raw2.split(",").map((t) => t.trim()).filter(Boolean);
  if (tokens.length > 10) return { ok: false, error: "\u72B6\u6001\u7801\u6700\u591A 10 \u4E2A" };
  const ranges = [];
  for (const t of tokens) {
    const single = /^(\d{3})$/.exec(t);
    if (single) {
      const n = Number(t);
      if (n < 100 || n > 599) return { ok: false, error: "\u72B6\u6001\u7801\u5E94\u4E3A 100-599 \u7684\u6574\u6570" };
      ranges.push([n, n]);
      continue;
    }
    const span = /^(\d{3})-(\d{3})$/.exec(t);
    if (span) {
      const lo = Number(span[1]), hi = Number(span[2]);
      if (lo > hi || lo < 100 || hi > 599) return { ok: false, error: "\u72B6\u6001\u7801\u533A\u95F4\u683C\u5F0F\u5E94\u4E3A 200-299\uFF08\u8D77\u70B9 \u2264 \u7EC8\u70B9\uFF09" };
      ranges.push([lo, hi]);
      continue;
    }
    return { ok: false, error: "\u72B6\u6001\u7801\u683C\u5F0F\u5E94\u4E3A 200 \u6216 200-299\uFF0C\u591A\u4E2A\u7528\u82F1\u6587\u9017\u53F7\u5206\u9694" };
  }
  ranges.sort((x, y) => x[0] - y[0]);
  return { ok: true, value: ranges.map(([lo, hi]) => lo === hi ? String(lo) : `${lo}-${hi}`).join(",") };
}
function validateMonitorBody(body, existingScheduleJson) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 100) return { ok: false, error: "\u76D1\u63A7\u540D\u5FC5\u586B\uFF08\u2264100 \u5B57\uFF09" };
  const url = typeof body.url === "string" ? body.url.trim() : "";
  if (!url || url.length > 2048) return { ok: false, error: "URL \u5FC5\u586B\uFF08\u22642048 \u5B57\u7B26\uFF09" };
  const urlCheck = checkPublicUrl(url);
  if (!urlCheck.ok) return { ok: false, error: urlCheck.error };
  const method = body.method === "HEAD" ? "HEAD" : "GET";
  const expected_status = normalizeCodesInput(body.expected_status);
  if (!expected_status.ok) return { ok: false, error: expected_status.error };
  let keyword = null;
  if (typeof body.keyword === "string" && body.keyword.trim()) {
    keyword = body.keyword.trim();
    if (keyword.length > 200) return { ok: false, error: "\u5173\u952E\u8BCD\u957F\u5EA6\u4E0D\u80FD\u8D85\u8FC7 200 \u5B57\u7B26" };
  }
  let headers_json = null;
  if (typeof body.headers_json === "string" && body.headers_json.trim()) {
    if (body.headers_json.length > 4096) return { ok: false, error: "\u81EA\u5B9A\u4E49\u8BF7\u6C42\u5934\u8FC7\u5927\uFF08\u22644KB\uFF09" };
    try {
      const v = JSON.parse(body.headers_json);
      if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error();
      if (!Object.values(v).every((x) => typeof x === "string")) throw new Error();
      if (Object.keys(v).some((k) => isDangerousHeader(k))) {
        return { ok: false, error: "\u81EA\u5B9A\u4E49\u8BF7\u6C42\u5934\u4E0D\u80FD\u5305\u542B Host/Content-Length/CF-* \u7B49\u5371\u9669\u5934" };
      }
      headers_json = JSON.stringify(v);
    } catch {
      return { ok: false, error: '\u81EA\u5B9A\u4E49\u8BF7\u6C42\u5934\u5FC5\u987B\u662F\u300C\u5B57\u7B26\u4E32\u503C\u7684 JSON \u5BF9\u8C61\u300D\uFF0C\u5982 {"X-Token": "abc"}' };
    }
  }
  const timeout_ms = body.timeout_ms === void 0 || body.timeout_ms === null || body.timeout_ms === "" ? 1e4 : Number(body.timeout_ms);
  if (!Number.isInteger(timeout_ms) || timeout_ms < 1e3 || timeout_ms > 3e4) {
    return { ok: false, error: "\u8D85\u65F6\u65F6\u95F4\u5E94\u4E3A 1-30 \u79D2" };
  }
  let schedule_json;
  if (body.schedule_json === void 0 || body.schedule_json === null || body.schedule_json === "") {
    schedule_json = existingScheduleJson || JSON.stringify({ type: "interval", mode: "fixed", value: 5, unit: "m" });
  } else {
    const raw2 = typeof body.schedule_json === "string" ? body.schedule_json : JSON.stringify(body.schedule_json);
    let parsed;
    try {
      parsed = JSON.parse(raw2);
    } catch {
      return { ok: false, error: "\u8C03\u5EA6\u89C4\u5219\u4E0D\u662F\u5408\u6CD5 JSON" };
    }
    const v = validateSchedule(parsed);
    if (!v.ok) return { ok: false, error: v.error };
    if (v.rule.type === "script") return { ok: false, error: "\u76D1\u63A7\u4E0D\u652F\u6301\u811A\u672C\u56DE\u5199\u8C03\u5EA6" };
    if (v.rule.type === "manual") return { ok: false, error: "\u76D1\u63A7\u4E0D\u652F\u6301\u4E0D\u5B9A\u65F6\u8C03\u5EA6" };
    schedule_json = JSON.stringify(v.rule);
  }
  const fail_threshold = body.fail_threshold === void 0 || body.fail_threshold === null || body.fail_threshold === "" ? 1 : Number(body.fail_threshold);
  if (!Number.isInteger(fail_threshold) || fail_threshold < 1 || fail_threshold > 10) {
    return { ok: false, error: "\u5931\u8D25\u9608\u503C\u5E94\u4E3A 1-10 \u7684\u6574\u6570" };
  }
  const enabled = enabledFlag(body.enabled);
  const notify = notifyFlag(body.notify);
  const notify_channel_ids = parseNotifyChannelIds(body.notify_channel_ids);
  const parseJobId = (v) => {
    if (v === void 0 || v === null || v === "" || v === 0) return null;
    const n = Number(v);
    return Number.isInteger(n) && n > 0 ? n : -1;
  };
  const on_down_job_id = parseJobId(body.on_down_job_id);
  const on_up_job_id = parseJobId(body.on_up_job_id);
  if (on_down_job_id === -1 || on_up_job_id === -1) {
    return { ok: false, error: "\u8054\u52A8\u4EFB\u52A1\u9009\u62E9\u65E0\u6548" };
  }
  const parseLinkUrl = (v, label) => {
    const raw2 = typeof v === "string" ? v.trim() : "";
    if (!raw2) return { ok: true, value: null };
    if (raw2.length > 2048) return { ok: false, error: `${label}\u8FC7\u957F\uFF08\u22642048 \u5B57\u7B26\uFF09` };
    const chk = checkPublicUrl(raw2);
    if (!chk.ok) return { ok: false, error: `${label}\uFF1A${chk.error}` };
    return { ok: true, value: chk.url.href };
  };
  const on_down_url_r = parseLinkUrl(body.on_down_url, "\u79BB\u7EBF\u89E6\u53D1 URL");
  if (!on_down_url_r.ok) return { ok: false, error: on_down_url_r.error };
  const on_up_url_r = parseLinkUrl(body.on_up_url, "\u6062\u590D\u89E6\u53D1 URL");
  if (!on_up_url_r.ok) return { ok: false, error: on_up_url_r.error };
  const pause_start = typeof body.pause_start === "string" ? body.pause_start.trim() : "";
  const pause_end = typeof body.pause_end === "string" ? body.pause_end.trim() : "";
  if (!!pause_start !== !!pause_end) return { ok: false, error: "\u6682\u505C\u65F6\u6BB5\u7684\u5F00\u59CB\u4E0E\u7ED3\u675F\u9700\u540C\u65F6\u8BBE\u7F6E" };
  if (pause_start && !/^([01]\d|2[0-3]):[0-5]\d$/.test(pause_start)) return { ok: false, error: "\u6682\u505C\u5F00\u59CB\u65F6\u95F4\u683C\u5F0F\u5E94\u4E3A HH:MM" };
  if (pause_end && !/^([01]\d|2[0-3]):[0-5]\d$/.test(pause_end)) return { ok: false, error: "\u6682\u505C\u7ED3\u675F\u65F6\u95F4\u683C\u5F0F\u5E94\u4E3A HH:MM" };
  if (pause_start && pause_start === pause_end) return { ok: false, error: "\u6682\u505C\u65F6\u6BB5\u8D77\u6B62\u76F8\u540C" };
  const tz = parseTimezoneField(body.timezone);
  if (!tz.ok) return { ok: false, error: tz.error };
  const timezone = tz.value;
  return {
    ok: true,
    data: { name, url, method, expected_status: expected_status.value, keyword, headers_json, timeout_ms, schedule_json, enabled, notify, notify_channel_ids, fail_threshold, on_down_job_id, on_up_job_id, on_down_url: on_down_url_r.value, on_up_url: on_up_url_r.value, pause_start: pause_start || null, pause_end: pause_end || null, timezone }
  };
}
async function assertLinkJobsExist(env2, ids) {
  const missing = [...new Set(await findMissingIds(env2, "jobs", ids))];
  return missing.length ? `\u8054\u52A8\u4EFB\u52A1\u4E0D\u5B58\u5728\uFF08id: ${missing.join(", ")}\uFF09\uFF0C\u8BF7\u91CD\u65B0\u9009\u62E9` : null;
}
monitorRoutes.get("/", async (c) => {
  const now = Date.now();
  const monRows = await c.env.DB.prepare(
    `SELECT m.*,
       jd.name AS on_down_job_name,
       ju.name AS on_up_job_name,
       (SELECT status FROM heartbeats h WHERE h.monitor_id=m.id ORDER BY created_at DESC, id DESC LIMIT 1) AS last_status,
       (SELECT created_at FROM heartbeats h WHERE h.monitor_id=m.id ORDER BY created_at DESC, id DESC LIMIT 1) AS last_heartbeat_at
     FROM monitors m
     LEFT JOIN jobs jd ON m.on_down_job_id=jd.id
     LEFT JOIN jobs ju ON m.on_up_job_id=ju.id
     ORDER BY m.enabled DESC, m.sort_order ASC, m.id DESC`
  ).all();
  const monitors = monRows.results ?? [];
  const ids = monitors.map((m) => m.id);
  const statsById = await fetchMonitorStats(c.env, ids, now);
  const list = monitors.map((row) => {
    const s = statsById.get(row.id);
    const total24 = s?.t24 ?? 0;
    const up24 = s?.u24 ?? 0;
    const total7d = s?.t7 ?? 0;
    const up7d = s?.u7 ?? 0;
    return {
      ...row,
      hb_24h_total: total24,
      hb_24h_up: up24,
      hb_7d_total: total7d,
      hb_7d_up: up7d,
      avg_latency_24h: s?.avg_latency_24h ?? null,
      // 旧版数字（0 = 任意 2xx）统一规范为新字符串形式，前端表单直接可用
      expected_status: normalizeExpectedCodes(row.expected_status),
      uptime_24h: uptimePct(total24, up24),
      uptime_7d: uptimePct(total7d, up7d)
    };
  });
  return c.json({ ok: true, data: list });
});
monitorRoutes.get("/beats", async (c) => {
  const per = Math.min(100, Math.max(10, Number(c.req.query("per") ?? 40) || 40));
  const monitors = await c.env.DB.prepare("SELECT id FROM monitors").all();
  const ids = (monitors.results ?? []).map((m) => m.id);
  const beats = await fetchLatestBeats(c.env, ids, per);
  const out = {};
  for (const id of ids) out[id] = beats.get(id) ?? [];
  return c.json({ ok: true, data: out });
});
registerRetentionRoutes(monitorRoutes, {
  key: KEY_HEARTBEATS_RETENTION,
  defaultDays: DEFAULT_HEARTBEAT_RETENTION_DAYS,
  table: "heartbeats"
});
monitorRoutes.post("/", async (c) => {
  const body = await parseJsonObject(c);
  if (!body) return c.json({ ok: false, error: "\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61" }, 400);
  const v = validateMonitorBody(body);
  if (!v.ok) return c.json({ ok: false, error: v.error }, 400);
  const jobErr = await assertLinkJobsExist(c.env, [v.data.on_down_job_id, v.data.on_up_job_id]);
  if (jobErr) return c.json({ ok: false, error: jobErr }, 400);
  const chErr = await assertChannelsExist(c.env, v.data.notify_channel_ids);
  if (chErr) return c.json({ ok: false, error: chErr }, 400);
  const now = Date.now();
  const monitor = await c.env.DB.prepare(
    `INSERT INTO monitors (name, url, method, expected_status, keyword, headers_json, timeout_ms, schedule_json,
       enabled, notify, notify_channel_ids, fail_threshold, on_down_job_id, on_up_job_id, on_down_url, on_up_url,
       pause_start, pause_end, timezone, sort_order, status, fail_streak, next_run_at, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, ?,
       (SELECT COALESCE(MIN(sort_order), 0) - 1 FROM monitors), 'pending', 0, ?, ?, ?) RETURNING *`
  ).bind(
    v.data.name,
    v.data.url,
    v.data.method,
    v.data.expected_status,
    v.data.keyword,
    v.data.headers_json,
    v.data.timeout_ms,
    v.data.schedule_json,
    v.data.enabled,
    v.data.notify,
    v.data.notify_channel_ids,
    v.data.fail_threshold,
    v.data.on_down_job_id,
    v.data.on_up_job_id,
    v.data.on_down_url,
    v.data.on_up_url,
    v.data.pause_start,
    v.data.pause_end,
    v.data.timezone,
    now,
    now,
    now
  ).first();
  return c.json({ ok: true, data: monitor }, 201);
});
registerReorderRoute(monitorRoutes, "monitors", "\u76D1\u63A7\u4E0D\u5B58\u5728");
monitorRoutes.put("/:id", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id \u5FC5\u987B\u662F\u6B63\u6574\u6570" }, 400);
  const monitor = await c.env.DB.prepare("SELECT * FROM monitors WHERE id=?").bind(id).first();
  if (!monitor) return c.json({ ok: false, error: "\u76D1\u63A7\u4E0D\u5B58\u5728" }, 404);
  const body = await parseJsonObject(c);
  if (!body) return c.json({ ok: false, error: "\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61" }, 400);
  const v = validateMonitorBody(body, monitor.schedule_json);
  if (!v.ok) return c.json({ ok: false, error: v.error }, 400);
  const jobErr = await assertLinkJobsExist(c.env, [v.data.on_down_job_id, v.data.on_up_job_id]);
  if (jobErr) return c.json({ ok: false, error: jobErr }, 400);
  const chErr = await assertChannelsExist(c.env, v.data.notify_channel_ids);
  if (chErr) return c.json({ ok: false, error: chErr }, 400);
  const now = Date.now();
  const targetChanged = monitor.url !== v.data.url || monitor.method !== v.data.method;
  const status = targetChanged ? "pending" : monitor.status;
  const failStreak = targetChanged ? 0 : monitor.fail_streak;
  await c.env.DB.prepare(
    `UPDATE monitors SET name=?, url=?, method=?, expected_status=?, keyword=?, headers_json=?, timeout_ms=?,
       schedule_json=?, enabled=?, notify=?, notify_channel_ids=?, fail_threshold=?, on_down_job_id=?, on_up_job_id=?,
       on_down_url=?, on_up_url=?,
       status=?, fail_streak=?, next_run_at=?, updated_at=?, pause_start=?, pause_end=?, timezone=? WHERE id=?`
  ).bind(
    v.data.name,
    v.data.url,
    v.data.method,
    v.data.expected_status,
    v.data.keyword,
    v.data.headers_json,
    v.data.timeout_ms,
    v.data.schedule_json,
    v.data.enabled,
    v.data.notify,
    v.data.notify_channel_ids,
    v.data.fail_threshold,
    v.data.on_down_job_id,
    v.data.on_up_job_id,
    v.data.on_down_url,
    v.data.on_up_url,
    status,
    failStreak,
    now,
    now,
    v.data.pause_start,
    v.data.pause_end,
    v.data.timezone,
    id
  ).run();
  const updated = await c.env.DB.prepare("SELECT * FROM monitors WHERE id=?").bind(id).first();
  return c.json({ ok: true, data: updated });
});
monitorRoutes.post("/:id/toggle", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id \u5FC5\u987B\u662F\u6B63\u6574\u6570" }, 400);
  const monitor = await c.env.DB.prepare("SELECT * FROM monitors WHERE id=?").bind(id).first();
  if (!monitor) return c.json({ ok: false, error: "\u76D1\u63A7\u4E0D\u5B58\u5728" }, 404);
  const newEnabled = monitor.enabled === 1 ? 0 : 1;
  await c.env.DB.prepare("UPDATE monitors SET enabled=?, next_run_at=?, updated_at=?, fail_streak=0 WHERE id=?").bind(newEnabled, Date.now(), Date.now(), id).run();
  return c.json({ ok: true, data: { enabled: newEnabled } });
});
monitorRoutes.post("/:id/probe", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id \u5FC5\u987B\u662F\u6B63\u6574\u6570" }, 400);
  const monitor = await c.env.DB.prepare("SELECT * FROM monitors WHERE id=?").bind(id).first();
  if (!monitor) return c.json({ ok: false, error: "\u76D1\u63A7\u4E0D\u5B58\u5728" }, 404);
  const outcome = await probeAndRecord(c.env, monitor, Date.now(), "manual");
  return c.json({ ok: true, data: outcome });
});
monitorRoutes.get("/:id/heartbeats", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id \u5FC5\u987B\u662F\u6B63\u6574\u6570" }, 400);
  const limit = Math.min(200, Math.max(1, Number(c.req.query("limit") ?? 50) || 50));
  const before = Number(c.req.query("before") ?? 0) || 0;
  const rows = await c.env.DB.prepare(
    "SELECT * FROM heartbeats WHERE monitor_id=? AND (? = 0 OR id < ?) ORDER BY created_at DESC, id DESC LIMIT ?"
  ).bind(id, before, before, limit).all();
  return c.json({ ok: true, data: rows.results ?? [] });
});
monitorRoutes.get("/:id/stats", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id \u5FC5\u987B\u662F\u6B63\u6574\u6570" }, 400);
  const now = Date.now();
  const s = (await fetchMonitorStats(c.env, [id], now, true)).get(id);
  return c.json({
    ok: true,
    data: {
      uptime_24h: uptimePct(s?.t24 ?? 0, s?.u24 ?? 0),
      uptime_7d: uptimePct(s?.t7 ?? 0, s?.u7 ?? 0),
      uptime_30d: uptimePct(s?.t30 ?? 0, s?.u30 ?? 0),
      hb_24h_total: s?.t24 ?? 0,
      avg_latency_24h: s?.avg_latency_24h ?? null,
      max_latency_24h: s?.max_latency_24h ?? null
    }
  });
});
monitorRoutes.delete("/:id/heartbeats", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id \u5FC5\u987B\u662F\u6B63\u6574\u6570" }, 400);
  const monitor = await c.env.DB.prepare("SELECT * FROM monitors WHERE id=?").bind(id).first();
  if (!monitor) return c.json({ ok: false, error: "\u76D1\u63A7\u4E0D\u5B58\u5728" }, 404);
  const r = await c.env.DB.prepare("DELETE FROM heartbeats WHERE monitor_id=?").bind(id).run();
  return c.json({ ok: true, data: { deleted: r.meta.changes ?? 0 } });
});
monitorRoutes.delete("/:id", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id \u5FC5\u987B\u662F\u6B63\u6574\u6570" }, 400);
  const statusPage = await getStatusPage(c.env);
  if (statusPage?.monitor_ids.includes(id)) {
    await setStatusPage(c.env, { ...statusPage, monitor_ids: statusPage.monitor_ids.filter((monitorId) => monitorId !== id) });
  }
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM heartbeats WHERE monitor_id=?").bind(id),
    c.env.DB.prepare("DELETE FROM monitors WHERE id=?").bind(id)
  ]);
  return c.json({ ok: true, data: null });
});
var monitors_default = monitorRoutes;

// src/server/routes/runs.ts
var runRoutes = new Hono2();
var PAGE_SIZE = 50;
var STATUS_FILTERS = {
  failed: "(r.status='failed' OR (r.status='success' AND r.gh_state='done' AND COALESCE(r.gh_conclusion,'')!='success'))",
  success: "(r.status='success' AND (r.gh_state IS NULL OR (r.gh_state='done' AND r.gh_conclusion='success')))",
  running: "(r.status='success' AND r.gh_state='running')",
  waiting: "(r.status='success' AND r.gh_state='waiting')",
  unknown: "(r.status='success' AND r.gh_state='unknown')"
};
runRoutes.get("/latest-by-job", async (c) => {
  const jobRows = await c.env.DB.prepare("SELECT id FROM jobs").all();
  const latest = [];
  for (const j of jobRows.results ?? []) {
    const row = await c.env.DB.prepare(
      `SELECT r.id, r.job_id, r.triggered_at, r.source, r.status, r.http_status,
         r.error_message, r.gh_run_id, r.gh_state, r.gh_conclusion, r.gh_run_url,
         r.gh_completed_at, j.name AS job_name,
         json_extract(j.schedule_json, '$.type') AS job_schedule_type
       FROM runs r LEFT JOIN jobs j ON j.id=r.job_id
       WHERE r.job_id=? ORDER BY r.triggered_at DESC, r.id DESC LIMIT 1`
    ).bind(j.id).first();
    if (row) latest.push(row);
  }
  latest.sort(
    (a, b) => Number(b.triggered_at) - Number(a.triggered_at) || Number(b.id) - Number(a.id)
  );
  return c.json({ ok: true, data: { rows: latest.slice(0, 10) } });
});
runRoutes.get("/", async (c) => {
  const jobId = Number(c.req.query("job_id") ?? 0);
  const page = Math.max(1, Number(c.req.query("page") ?? 1) || 1);
  const statusKey = c.req.query("status") ?? c.req.query("gh") ?? "";
  const statusCond = Object.hasOwn(STATUS_FILTERS, statusKey) ? STATUS_FILTERS[statusKey] : void 0;
  const offset = (page - 1) * PAGE_SIZE;
  const conds = [];
  const binds = [];
  if (jobId > 0) {
    conds.push("r.job_id=?");
    binds.push(jobId);
  }
  if (statusCond) conds.push(statusCond);
  const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
  const cnt = await c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM runs r ${where}`).bind(...binds).first();
  const rows = await c.env.DB.prepare(
    `SELECT r.*, j.name AS job_name, json_extract(j.schedule_json, '$.type') AS job_schedule_type FROM runs r LEFT JOIN jobs j ON r.job_id=j.id ${where} ORDER BY r.triggered_at DESC, r.id DESC LIMIT ? OFFSET ?`
  ).bind(...binds, PAGE_SIZE, offset).all();
  return c.json({ ok: true, data: { total: cnt?.cnt ?? 0, page, rows: rows.results ?? [], writeback_since: await writebackTrackedSince(c.env) } });
});
registerRetentionRoutes(runRoutes, {
  key: KEY_RUNS_RETENTION,
  defaultDays: DEFAULT_RUN_RETENTION_DAYS,
  table: "runs",
  failedOnly: true
});
var runs_default = runRoutes;

// src/server/routes/misc.ts
var miscRoutes = new Hono2();
miscRoutes.get("/stats", async (c) => {
  const dayStart = /* @__PURE__ */ new Date();
  dayStart.setHours(0, 0, 0, 0);
  const weekAgo = Date.now() - 7 * 24 * 3600 * 1e3;
  const [row, heartbeat] = await Promise.all([
    c.env.DB.prepare(
      `SELECT
         (SELECT COUNT(*) FROM accounts) AS accounts,
         (SELECT COUNT(*) FROM jobs) AS total_jobs,
         (SELECT COUNT(*) FROM jobs WHERE enabled=1) AS enabled_jobs,
         (SELECT COUNT(*) FROM monitors) AS total_monitors,
         (SELECT COUNT(*) FROM monitors WHERE enabled=1 AND status='down') AS down_monitors,
         (SELECT COUNT(*) FROM runs WHERE triggered_at>=?) AS today_runs,
         (SELECT COUNT(*) FROM runs WHERE triggered_at>=? AND status='failed') AS failed_24h,
         (SELECT COUNT(*) FROM runs WHERE triggered_at>=? AND status='success'
            AND gh_state='done' AND COALESCE(gh_conclusion,'')!='success') AS gh_failed_24h,
         (SELECT COUNT(*) FROM runs WHERE triggered_at>=? AND gh_state='done') AS gh_done_7d,
         (SELECT COUNT(*) FROM runs WHERE triggered_at>=? AND gh_state='done'
            AND gh_conclusion='success') AS gh_success_7d`
    ).bind(dayStart.getTime(), Date.now() - 24 * 3600 * 1e3, Date.now() - 24 * 3600 * 1e3, weekAgo, weekAgo).first(),
    getSetting(c.env, KEY_SCHEDULER_HEARTBEAT)
  ]);
  const hb = Number(heartbeat);
  const base = row ?? {};
  const ghDone = base.gh_done_7d ?? 0;
  const ghSuccess = base.gh_success_7d ?? 0;
  const successRate7d = ghDone > 0 ? Math.round(ghSuccess / ghDone * 100) : null;
  return c.json({
    ok: true,
    data: { ...base, success_rate_7d: successRate7d, scheduler_last_run_at: Number.isFinite(hb) && hb > 0 ? hb : null }
  });
});
miscRoutes.get("/cron/preview", async (c) => {
  const raw2 = c.req.query("rule");
  if (!raw2) return c.json({ ok: false, error: "\u7F3A\u5C11 rule \u53C2\u6570" }, 400);
  const tz = c.req.query("tz") || void 0;
  if (tz && !isValidTimezone(tz)) return c.json({ ok: false, error: "\u65F6\u533A\u540D\u79F0\u65E0\u6548" }, 400);
  let parsed;
  try {
    parsed = JSON.parse(raw2);
  } catch {
    return c.json({ ok: false, error: "rule \u4E0D\u662F\u5408\u6CD5 JSON" }, 400);
  }
  const v = validateSchedule(parsed);
  if (!v.ok) return c.json({ ok: false, error: v.error }, 400);
  return c.json({ ok: true, data: { times: previewRuns(v.rule, 5, tz), describe: describeSchedule(v.rule) } });
});
var misc_default = miscRoutes;

// src/server/routes/password.ts
var passwordRoutes = new Hono2();
passwordRoutes.post("/", async (c) => {
  const body = await parseJsonObject(c);
  if (!body) return c.json({ ok: false, error: "\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61" }, 400);
  const current = typeof body.current === "string" ? body.current : "";
  const next = typeof body.next === "string" ? body.next : "";
  if (next.length < 8) return c.json({ ok: false, error: "\u65B0\u5BC6\u7801\u81F3\u5C11 8 \u4F4D" }, 400);
  if (next.length > 100) return c.json({ ok: false, error: "\u65B0\u5BC6\u7801\u8FC7\u957F\uFF08\u2264100 \u4F4D\uFF09" }, 400);
  const state = await getAuthState(c.env);
  const currentOk = state.hash ? await verifyPasswordHash(state.hash, current) : await verifyPassword(current, c.env.ADMIN_PASSWORD);
  if (!currentOk) return c.json({ ok: false, error: "\u5F53\u524D\u5BC6\u7801\u4E0D\u6B63\u786E" }, 400);
  if (current === next) return c.json({ ok: false, error: "\u65B0\u5BC6\u7801\u4E0D\u80FD\u4E0E\u5F53\u524D\u5BC6\u7801\u76F8\u540C" }, 400);
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)").bind(KEY_PASSWORD_HASH, await hashPassword(next)),
    c.env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)").bind(KEY_SESSION_EPOCH, String(state.epoch + 1))
  ]);
  invalidateAuthState();
  return c.json({ ok: true, data: null });
});
var password_default = passwordRoutes;

// src/server/routes/notify.ts
var notifyRoutes = new Hono2();
function validateBody(body) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 100) return { ok: false, error: "\u6E20\u9053\u540D\u79F0\u5FC5\u586B\uFF08\u2264100 \u5B57\uFF09" };
  if (!isNotifyType(body.type)) return { ok: false, error: "\u901A\u77E5\u6E20\u9053\u7C7B\u578B\u4E0D\u5408\u6CD5" };
  const url = typeof body.url === "string" ? body.url.trim() : "";
  if (url) {
    const chk = checkPublicUrl(url, true);
    if (!chk.ok) return { ok: false, error: chk.error };
  }
  return { ok: true, name, type: body.type, url: url || null };
}
function view(ch) {
  return { id: ch.id, name: ch.name, type: ch.type, url: ch.url };
}
notifyRoutes.get("/channels", async (c) => {
  const channels = await getChannels(c.env);
  return c.json({ ok: true, data: { channels: channels.map(view) } });
});
notifyRoutes.post("/channels", async (c) => {
  const body = await parseJsonObject(c);
  if (!body) return c.json({ ok: false, error: "\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61" }, 400);
  const v = validateBody(body);
  if (!v.ok) return c.json({ ok: false, error: v.error }, 400);
  if (!v.url) return c.json({ ok: false, error: "Webhook \u5730\u5740\u5FC5\u586B" }, 400);
  const now = Date.now();
  const row = await c.env.DB.prepare(
    "INSERT INTO notify_channels (name, type, url, created_at, updated_at) VALUES (?,?,?,?,?) RETURNING *"
  ).bind(v.name, v.type, v.url, now, now).first();
  return c.json({ ok: true, data: row ? view(row) : null }, 201);
});
notifyRoutes.put("/channels/:id", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id \u5FC5\u987B\u662F\u6B63\u6574\u6570" }, 400);
  const ch = await getChannel(c.env, id);
  if (!ch) return c.json({ ok: false, error: "\u6E20\u9053\u4E0D\u5B58\u5728" }, 404);
  const body = await parseJsonObject(c);
  if (!body) return c.json({ ok: false, error: "\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61" }, 400);
  const v = validateBody(body);
  if (!v.ok) return c.json({ ok: false, error: v.error }, 400);
  await c.env.DB.prepare(
    "UPDATE notify_channels SET name=?, type=?, url=?, updated_at=? WHERE id=?"
  ).bind(v.name, v.type, v.url ?? ch.url, Date.now(), id).run();
  const row = await getChannel(c.env, id);
  return c.json({ ok: true, data: row ? view(row) : null });
});
notifyRoutes.delete("/channels/:id", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id \u5FC5\u987B\u662F\u6B63\u6574\u6570" }, 400);
  const ch = await getChannel(c.env, id);
  if (!ch) return c.json({ ok: false, error: "\u6E20\u9053\u4E0D\u5B58\u5728" }, 404);
  const clean = async (table) => {
    const rows = await c.env.DB.prepare(`SELECT id, notify_channel_ids FROM ${table} WHERE notify_channel_ids IS NOT NULL`).all();
    for (const r of rows.results ?? []) {
      try {
        const ids = JSON.parse(r.notify_channel_ids);
        if (!Array.isArray(ids) || !ids.includes(id)) continue;
        const next = ids.filter((x) => x !== id);
        await c.env.DB.prepare(`UPDATE ${table} SET notify_channel_ids=?, updated_at=? WHERE id=?`).bind(next.length ? JSON.stringify(next) : null, Date.now(), r.id).run();
      } catch {
      }
    }
  };
  await clean("jobs");
  await clean("monitors");
  await c.env.DB.prepare("DELETE FROM notify_channels WHERE id=?").bind(id).run();
  return c.json({ ok: true, data: null });
});
notifyRoutes.post("/channels/:id/test", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id \u5FC5\u987B\u662F\u6B63\u6574\u6570" }, 400);
  const ch = await getChannel(c.env, id);
  if (!ch) return c.json({ ok: false, error: "\u6E20\u9053\u4E0D\u5B58\u5728" }, 404);
  const delivered = await sendNotify(ch, notifyTest({ instance: c.env.INSTANCE_LABEL, time: formatNotifyTime(Date.now()) }));
  if (!delivered) return c.json({ ok: false, error: "\u53D1\u9001\u5931\u8D25\uFF1AWebhook \u672A\u8FD4\u56DE\u6210\u529F\u72B6\u6001\uFF0C\u8BF7\u68C0\u67E5\u5730\u5740\u662F\u5426\u6709\u6548" }, 502);
  return c.json({ ok: true, data: null });
});
notifyRoutes.get("/config", async (c) => {
  return c.json({ ok: true, data: { auto_pause_threshold: await getAutoPauseThreshold(c.env) } });
});
notifyRoutes.put("/config", async (c) => {
  const body = await parseJsonObject(c);
  if (!body) return c.json({ ok: false, error: "\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61" }, 400);
  const threshold = Number(body.auto_pause_threshold);
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 100) {
    return c.json({ ok: false, error: "\u8FDE\u7EED\u5931\u8D25\u505C\u7528\u9608\u503C\u5FC5\u987B\u662F 0-100 \u7684\u6574\u6570\uFF080 = \u4E0D\u81EA\u52A8\u505C\u7528\uFF09" }, 400);
  }
  await setSetting(c.env, KEY_AUTO_PAUSE_THRESHOLD, String(threshold));
  return c.json({ ok: true, data: { auto_pause_threshold: threshold } });
});
var notify_default = notifyRoutes;

// src/server/workflow-inputs.ts
var import_yaml = __toESM(require_dist(), 1);
var TYPES2 = ["choice", "boolean", "number", "string", "environment"];
function isRecord(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function scalarText(v) {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return null;
}
function parseWorkflowInputs(yml) {
  const doc = (0, import_yaml.parse)(yml);
  if (!isRecord(doc)) return { has_dispatch: false, inputs: [] };
  const on = doc.on ?? doc[String(true)];
  if (typeof on === "string") return { has_dispatch: on === "workflow_dispatch", inputs: [] };
  if (Array.isArray(on)) return { has_dispatch: on.includes("workflow_dispatch"), inputs: [] };
  if (!isRecord(on) || !("workflow_dispatch" in on)) return { has_dispatch: false, inputs: [] };
  const dispatch = on.workflow_dispatch;
  if (!isRecord(dispatch) || !isRecord(dispatch.inputs)) return { has_dispatch: true, inputs: [] };
  const inputs = [];
  for (const [name, raw2] of Object.entries(dispatch.inputs)) {
    const spec = isRecord(raw2) ? raw2 : {};
    const type = TYPES2.includes(spec.type) ? spec.type : "string";
    const options = Array.isArray(spec.options) ? spec.options.map(scalarText).filter((o) => o !== null) : [];
    inputs.push({
      name,
      description: scalarText(spec.description) ?? "",
      required: spec.required === true,
      default: scalarText(spec.default),
      // choice 没写 options 时 GitHub 本身就拒收这个 workflow；
      // 表单没东西可下拉，降级成输入框让用户自己填
      type: type === "choice" && options.length === 0 ? "string" : type,
      options
    });
  }
  return { has_dispatch: true, inputs };
}

// src/server/routes/github.ts
var githubRoutes = new Hono2();
async function accountToken(c) {
  const accountId = Number(c.req.query("account_id") ?? 0);
  if (!Number.isInteger(accountId) || accountId < 1) {
    return { ok: false, status: 400, error: "\u8BF7\u5148\u9009\u62E9\u8D26\u53F7" };
  }
  const account = await c.env.DB.prepare("SELECT * FROM accounts WHERE id=?").bind(accountId).first();
  if (!account) return { ok: false, status: 404, error: "\u8D26\u53F7\u4E0D\u5B58\u5728" };
  try {
    return { ok: true, token: await decryptText(account.token_encrypted, c.env.TOKEN_ENC_KEY) };
  } catch {
    return { ok: false, status: 500, error: "token \u89E3\u5BC6\u5931\u8D25\uFF08TOKEN_ENC_KEY \u662F\u5426\u53D8\u66F4\uFF1F\uFF09" };
  }
}
githubRoutes.get("/repos", async (c) => {
  const auth = await accountToken(c);
  if (!auth.ok) return c.json({ ok: false, error: auth.error }, auth.status);
  const repos = [];
  const seen = /* @__PURE__ */ new Set();
  for (let page = 1; page <= 10; page++) {
    const url = `https://api.github.com/user/repos?per_page=100&page=${page}&sort=pushed&direction=desc&affiliation=owner,collaborator,organization_member`;
    const res = await fetch(url, {
      headers: githubHeaders(auth.token, false),
      signal: AbortSignal.timeout(15e3)
    }).catch(() => null);
    if (!res) return c.json({ ok: false, error: "\u8BF7\u6C42 GitHub \u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5" }, 502);
    if (!res.ok) {
      await drainBody(res);
      if (res.status === 401) return c.json({ ok: false, error: "PAT \u65E0\u6548\u6216\u5DF2\u8FC7\u671F" }, 401);
      if (res.status === 403) return c.json({ ok: false, error: "PAT \u7F3A\u5C11\u5143\u6570\u636E\u8BFB\u53D6\u6743\u9650\uFF08fine-grained \u9700\u52FE\u9009 Metadata: Read\uFF09" }, 403);
      return c.json({ ok: false, error: `GitHub API ${res.status}` }, 502);
    }
    const data = await res.json();
    if (!Array.isArray(data)) return c.json({ ok: false, error: "GitHub \u8FD4\u56DE\u683C\u5F0F\u5F02\u5E38" }, 502);
    for (const r of data) {
      const fullName = typeof r.full_name === "string" ? r.full_name : "";
      if (!isValidRepo(fullName) || seen.has(fullName)) continue;
      seen.add(fullName);
      repos.push({ full_name: fullName, private: r.private === true });
    }
    if (data.length < 100) break;
  }
  return c.json({ ok: true, data: { repos } });
});
githubRoutes.get("/workflows", async (c) => {
  const repo = (c.req.query("repo") ?? "").trim();
  if (!isValidRepo(repo)) {
    return c.json({ ok: false, error: "\u8BF7\u5148\u9009\u62E9\u8D26\u53F7\u5E76\u586B\u5199 owner/repo" }, 400);
  }
  const auth = await accountToken(c);
  if (!auth.ok) {
    if (auth.status === 400) return c.json({ ok: false, error: "\u8BF7\u5148\u9009\u62E9\u8D26\u53F7\u5E76\u586B\u5199 owner/repo" }, 400);
    return c.json({ ok: false, error: auth.error }, auth.status);
  }
  const res = await fetch(
    `https://api.github.com/repos/${encodeRepo(repo)}/actions/workflows?per_page=100`,
    { headers: githubHeaders(auth.token, false), signal: AbortSignal.timeout(15e3) }
  ).catch(() => null);
  if (!res) return c.json({ ok: false, error: "\u8BF7\u6C42 GitHub \u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5" }, 502);
  if (!res.ok) {
    await drainBody(res);
    if (res.status === 404) return c.json({ ok: false, error: "\u4ED3\u5E93\u4E0D\u5B58\u5728\uFF0C\u6216 PAT \u65E0\u6743\u8BBF\u95EE\u8BE5\u4ED3\u5E93" }, 404);
    if (res.status === 403) return c.json({ ok: false, error: "PAT \u7F3A\u5C11 Actions \u8BFB\u53D6\u6743\u9650\uFF08fine-grained \u9700\u52FE\u9009 Actions: Read\uFF09" }, 403);
    return c.json({ ok: false, error: `GitHub API ${res.status}` }, 502);
  }
  const data = await res.json();
  const workflows = (data.workflows ?? []).map((w) => ({
    id: String(w.id),
    name: w.name ?? "",
    path: w.path,
    state: w.state
  }));
  return c.json({ ok: true, data: { workflows } });
});
githubRoutes.get("/workflow-inputs", async (c) => {
  const repo = (c.req.query("repo") ?? "").trim();
  const workflowId = (c.req.query("workflow_id") ?? "").trim();
  const ref = (c.req.query("ref") ?? "").trim() || "main";
  if (!isValidRepo(repo) || !workflowId) {
    return c.json({ ok: false, error: "\u8BF7\u5148\u9009\u62E9\u8D26\u53F7\u3001\u586B\u5199 owner/repo \u5E76\u9009\u62E9 workflow" }, 400);
  }
  let encodedId;
  try {
    encodedId = encodeWorkflowId(workflowId);
  } catch {
    return c.json({ ok: false, error: "workflow \u6587\u4EF6\u540D\u975E\u6CD5" }, 400);
  }
  const auth = await accountToken(c);
  if (!auth.ok) {
    if (auth.status === 400) return c.json({ ok: false, error: "\u8BF7\u5148\u9009\u62E9\u8D26\u53F7\u3001\u586B\u5199 owner/repo \u5E76\u9009\u62E9 workflow" }, 400);
    return c.json({ ok: false, error: auth.error }, auth.status);
  }
  const get = (url) => fetch(url, {
    headers: githubHeaders(auth.token, false),
    signal: AbortSignal.timeout(15e3)
  }).catch(() => null);
  const meta = await get(`https://api.github.com/repos/${encodeRepo(repo)}/actions/workflows/${encodedId}`);
  if (!meta) return c.json({ ok: false, error: "\u8BF7\u6C42 GitHub \u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5" }, 502);
  if (!meta.ok) {
    await drainBody(meta);
    if (meta.status === 401) return c.json({ ok: false, error: "PAT \u65E0\u6548\u6216\u5DF2\u8FC7\u671F" }, 401);
    if (meta.status === 404) return c.json({ ok: false, error: "workflow \u4E0D\u5B58\u5728\uFF0C\u6216 PAT \u65E0\u6743\u8BBF\u95EE\u8BE5\u4ED3\u5E93" }, 404);
    if (meta.status === 403) return c.json({ ok: false, error: "PAT \u7F3A\u5C11 Actions \u8BFB\u53D6\u6743\u9650\uFF08fine-grained \u9700\u52FE\u9009 Actions: Read\uFF09" }, 403);
    return c.json({ ok: false, error: `GitHub API ${meta.status}` }, 502);
  }
  const path = (await meta.json()).path;
  if (typeof path !== "string" || !path) {
    return c.json({ ok: false, error: "GitHub \u8FD4\u56DE\u683C\u5F0F\u5F02\u5E38" }, 502);
  }
  let encodedPath;
  try {
    encodedPath = encodeWorkflowId(path);
  } catch {
    return c.json({ ok: false, error: "GitHub \u8FD4\u56DE\u7684 workflow \u8DEF\u5F84\u5F02\u5E38" }, 502);
  }
  const file = await get(
    `https://api.github.com/repos/${encodeRepo(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`
  );
  if (!file) return c.json({ ok: false, error: "\u8BF7\u6C42 GitHub \u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5" }, 502);
  if (!file.ok) {
    await drainBody(file);
    if (file.status === 401) return c.json({ ok: false, error: "PAT \u65E0\u6548\u6216\u5DF2\u8FC7\u671F" }, 401);
    if (file.status === 404) return c.json({ ok: false, error: `\u5206\u652F ${ref} \u4E0A\u627E\u4E0D\u5230\u8FD9\u4E2A workflow \u6587\u4EF6\uFF0C\u6216 PAT \u65E0\u6743\u8BBF\u95EE` }, 404);
    if (file.status === 403) return c.json({ ok: false, error: "PAT \u7F3A\u5C11 Contents \u8BFB\u53D6\u6743\u9650\uFF08fine-grained \u9700\u52FE\u9009 Contents: Read\uFF09" }, 403);
    return c.json({ ok: false, error: `GitHub API ${file.status}` }, 502);
  }
  const data = await file.json();
  if (typeof data.content !== "string" || data.encoding !== "base64") {
    return c.json({ ok: false, error: "GitHub \u8FD4\u56DE\u683C\u5F0F\u5F02\u5E38" }, 502);
  }
  const bin = atob(data.content.replace(/\s/g, ""));
  const yml = new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
  try {
    return c.json({ ok: true, data: parseWorkflowInputs(yml) });
  } catch {
    return c.json({ ok: false, error: "workflow yml \u89E3\u6790\u5931\u8D25\uFF0C\u6587\u4EF6\u672C\u8EAB\u53EF\u80FD\u6709\u8BED\u6CD5\u9519\u8BEF" }, 422);
  }
});
githubRoutes.get("/branches", async (c) => {
  const repo = (c.req.query("repo") ?? "").trim();
  if (!isValidRepo(repo)) {
    return c.json({ ok: false, error: "\u8BF7\u5148\u9009\u62E9\u8D26\u53F7\u5E76\u586B\u5199 owner/repo" }, 400);
  }
  const auth = await accountToken(c);
  if (!auth.ok) {
    if (auth.status === 400) return c.json({ ok: false, error: "\u8BF7\u5148\u9009\u62E9\u8D26\u53F7\u5E76\u586B\u5199 owner/repo" }, 400);
    return c.json({ ok: false, error: auth.error }, auth.status);
  }
  const branches = [];
  const seen = /* @__PURE__ */ new Set();
  for (let page = 1; page <= 10; page++) {
    const res = await fetch(
      `https://api.github.com/repos/${encodeRepo(repo)}/branches?per_page=100&page=${page}`,
      { headers: githubHeaders(auth.token, false), signal: AbortSignal.timeout(15e3) }
    ).catch(() => null);
    if (!res) return c.json({ ok: false, error: "\u8BF7\u6C42 GitHub \u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5" }, 502);
    if (!res.ok) {
      await drainBody(res);
      if (res.status === 401) return c.json({ ok: false, error: "PAT \u65E0\u6548\u6216\u5DF2\u8FC7\u671F" }, 401);
      if (res.status === 404) return c.json({ ok: false, error: "\u4ED3\u5E93\u4E0D\u5B58\u5728\uFF0C\u6216 PAT \u65E0\u6743\u8BBF\u95EE\u8BE5\u4ED3\u5E93" }, 404);
      if (res.status === 403) return c.json({ ok: false, error: "PAT \u7F3A\u5C11\u5143\u6570\u636E\u8BFB\u53D6\u6743\u9650\uFF08fine-grained \u9700\u52FE\u9009 Metadata: Read\uFF09" }, 403);
      return c.json({ ok: false, error: `GitHub API ${res.status}` }, 502);
    }
    const data = await res.json();
    if (!Array.isArray(data)) return c.json({ ok: false, error: "GitHub \u8FD4\u56DE\u683C\u5F0F\u5F02\u5E38" }, 502);
    for (const b of data) {
      const name = typeof b.name === "string" ? b.name : "";
      if (!name || seen.has(name)) continue;
      seen.add(name);
      branches.push(name);
    }
    if (data.length < 100) break;
  }
  return c.json({ ok: true, data: { branches } });
});
var github_default = githubRoutes;

// src/server/routes/tokens.ts
var tokenRoutes = new Hono2();
function view2(t) {
  return {
    id: t.id,
    name: t.name,
    token_prefix: t.token_prefix,
    last_used_at: t.last_used_at,
    created_at: t.created_at
  };
}
tokenRoutes.get("/", async (c) => {
  const rows = await c.env.DB.prepare("SELECT * FROM api_tokens ORDER BY id").all();
  return c.json({ ok: true, data: { tokens: (rows.results ?? []).map(view2) } });
});
tokenRoutes.post("/", async (c) => {
  const body = await parseJsonObject(c);
  if (!body) return c.json({ ok: false, error: "\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61" }, 400);
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 50) return c.json({ ok: false, error: "\u4EE4\u724C\u540D\u79F0\u5FC5\u586B\uFF08\u226450 \u5B57\uFF09" }, 400);
  const token = generateApiToken();
  const now = Date.now();
  const row = await c.env.DB.prepare(
    "INSERT INTO api_tokens (name, token_hash, token_prefix, created_at, updated_at) VALUES (?,?,?,?,?) RETURNING *"
  ).bind(name, await sha256Hex(token), token.slice(0, 10), now, now).first();
  return c.json({
    ok: true,
    data: { ...row ? view2(row) : { name, token_prefix: token.slice(0, 10), last_used_at: null, created_at: now }, token }
  }, 201);
});
tokenRoutes.delete("/:id", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id \u5FC5\u987B\u662F\u6B63\u6574\u6570" }, 400);
  const r = await c.env.DB.prepare("DELETE FROM api_tokens WHERE id=?").bind(id).run();
  if ((r.meta.changes ?? 0) === 0) return c.json({ ok: false, error: "\u4EE4\u724C\u4E0D\u5B58\u5728" }, 404);
  return c.json({ ok: true, data: null });
});
var tokens_default = tokenRoutes;

// node_modules/hono/dist/helper/factory/index.js
var createMiddleware = (middleware) => middleware;

// src/server/routes/api-token.ts
function requireApiToken() {
  return createMiddleware(async (c, next) => {
    const rl = c.env.RATE_LIMITER;
    if (rl) {
      const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
      const r = await rl.limit({ key: `report:${ip}` });
      if (!r.success) return c.json({ ok: false, error: "\u8BF7\u6C42\u8FC7\u4E8E\u9891\u7E41\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5" }, 429);
    }
    const m = /^Bearer\s+(\S+)$/.exec(c.req.header("Authorization") ?? "");
    const token = m?.[1] ?? c.req.query("token") ?? "";
    if (!token) return c.json({ ok: false, error: "\u7F3A\u5C11 API Token\uFF08Authorization: Bearer <token> \u6216 ?token=<token>\uFF09" }, 401);
    const row = await c.env.DB.prepare("SELECT * FROM api_tokens WHERE token_hash=?").bind(await sha256Hex(token)).first();
    if (!row) return c.json({ ok: false, error: "API Token \u65E0\u6548\u6216\u5DF2\u64A4\u9500" }, 401);
    await c.env.DB.prepare("UPDATE api_tokens SET last_used_at=? WHERE id=?").bind(Date.now(), row.id).run();
    await next();
  });
}

// src/server/routes/report.ts
var PLATFORM_RE = /^[a-z0-9_-]+$/i;
var reportRoutes = new Hono2();
reportRoutes.use("*", requireApiToken());
var MIN_LEAD_MS = 5 * 6e4;
var MAX_LEAD_MS = 366 * 24 * 36e5;
reportRoutes.post("/", async (c) => {
  const body = await parseJsonObject(c);
  if (!body) return c.json({ ok: false, error: "\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61" }, 400);
  let ts = NaN;
  if (typeof body.next_run_at === "number") ts = body.next_run_at;
  else if (typeof body.next_run_utc === "string") ts = Date.parse(body.next_run_utc);
  else if (typeof body.next_run_at === "string") ts = Date.parse(body.next_run_at);
  if (!Number.isFinite(ts)) return c.json({ ok: false, error: "\u7F3A\u5C11\u6709\u6548\u7684 next_run_utc / next_run_at" }, 400);
  const now = Date.now();
  if (ts - now > MAX_LEAD_MS) return c.json({ ok: false, error: "\u4E0B\u6B21\u8FD0\u884C\u65F6\u95F4\u8D85\u8FC7 366 \u5929\uFF0C\u62D2\u7EDD\u56DE\u5199" }, 400);
  if (ts <= now) ts = now + MIN_LEAD_MS;
  let job = null;
  if (typeof body.job_id === "number" && Number.isInteger(body.job_id)) {
    job = await c.env.DB.prepare("SELECT * FROM jobs WHERE id=?").bind(body.job_id).first();
  } else {
    let workflow = typeof body.workflow === "string" ? body.workflow.trim() : "";
    if (!workflow && typeof body.platform === "string" && typeof body.account === "string") {
      const platform = body.platform.trim(), account = body.account.trim();
      if (!PLATFORM_RE.test(platform) || !PLATFORM_RE.test(account))
        return c.json({ ok: false, error: "platform/account \u683C\u5F0F\u975E\u6CD5" }, 400);
      workflow = `${platform.toLowerCase()}_${account.toLowerCase()}.yml`;
    }
    if (!workflow) return c.json({ ok: false, error: "\u7F3A\u5C11\u4EFB\u52A1\u5B9A\u4F4D\uFF08job_id \u6216 workflow \u6216 platform+account\uFF09" }, 400);
    if (!isValidWorkflow(workflow))
      return c.json({ ok: false, error: "workflow \u683C\u5F0F\u975E\u6CD5" }, 400);
    const repo = typeof body.repo === "string" ? body.repo.trim() : "";
    if (repo && !isValidRepo(repo))
      return c.json({ ok: false, error: "repo \u683C\u5F0F\u5E94\u4E3A owner/repo" }, 400);
    const rows = repo ? await c.env.DB.prepare("SELECT * FROM jobs WHERE workflow_id=? AND repo=?").bind(workflow, repo).all() : await c.env.DB.prepare("SELECT * FROM jobs WHERE workflow_id=?").bind(workflow).all();
    const list = rows.results ?? [];
    if (list.length > 1)
      return c.json({ ok: false, error: `workflow=${workflow} \u5339\u914D\u5230\u591A\u4E2A\u4EFB\u52A1\uFF0C\u8BF7\u5E26 repo \u533A\u5206` }, 400);
    job = list[0] ?? null;
    if (!job && repo && /\.ya?ml$/.test(workflow)) {
      try {
        const cand = await c.env.DB.prepare("SELECT * FROM jobs WHERE repo=?").bind(repo).all();
        const cands = cand.results ?? [];
        const accId = cands[0]?.account_id;
        if (accId != null) {
          const acc = await c.env.DB.prepare("SELECT * FROM accounts WHERE id=?").bind(accId).first();
          if (acc?.token_encrypted) {
            const token = await decryptText(acc.token_encrypted, c.env.TOKEN_ENC_KEY);
            const r = await fetch(`https://api.github.com/repos/${encodeRepo(repo)}/actions/workflows/${encodeWorkflowId(workflow)}`, {
              headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "cronhub" },
              signal: AbortSignal.timeout(15e3)
            });
            if (r.ok) {
              const d = await r.json();
              if (d.id) job = cands.find((j) => j.workflow_id === String(d.id)) ?? null;
            } else {
              await drainBody(r);
            }
          }
        }
      } catch {
      }
    }
  }
  if (!job) return c.json({ ok: false, error: "\u672A\u627E\u5230\u5BF9\u5E94\u4EFB\u52A1" }, 404);
  let ruleType = "";
  try {
    ruleType = JSON.parse(job.schedule_json).type ?? "";
  } catch {
  }
  if (ruleType !== "script")
    return c.json({ ok: false, error: `\u4EFB\u52A1\u300C${job.name}\u300D\u7684\u8C03\u5EA6\u7C7B\u578B\u4E0D\u662F\u811A\u672C\u56DE\u5199\uFF08\u5F53\u524D ${ruleType || "\u672A\u77E5"}\uFF09\uFF0C\u62D2\u7EDD\u56DE\u5199` }, 400);
  await c.env.DB.prepare("UPDATE jobs SET next_run_at=?, last_report_at=?, updated_at=? WHERE id=?").bind(ts, now, now, job.id).run();
  const latest = await c.env.DB.prepare(
    "SELECT id FROM runs WHERE job_id=? AND triggered_at<=? ORDER BY triggered_at DESC, id DESC LIMIT 1"
  ).bind(job.id, now).first();
  if (latest) {
    await c.env.DB.prepare("UPDATE runs SET reported_at=?, reported_next_run_at=? WHERE id=?").bind(now, ts, latest.id).run();
  }
  return c.json({ ok: true, data: { job_id: job.id, next_run_at: ts } });
});
var report_default = reportRoutes;

// src/server/routes/status.ts
var statusRoutes = new Hono2();
var BEATS = 40;
statusRoutes.get("/:slug", async (c) => {
  const cfg2 = await getStatusPage(c.env);
  const slug = c.req.param("slug");
  if (!cfg2 || cfg2.enabled !== 1 || cfg2.slug !== slug) {
    return c.json({ ok: false, error: "\u72B6\u6001\u9875\u4E0D\u5B58\u5728\u6216\u672A\u5F00\u653E" }, 404);
  }
  const now = Date.now();
  const ids = [...new Set(cfg2.monitor_ids)].slice(0, 20);
  const monitorById = /* @__PURE__ */ new Map();
  if (ids.length > 0) {
    const rows = await c.env.DB.prepare(
      `SELECT * FROM monitors WHERE id IN (${ids.map(() => "?").join(",")}) AND enabled=1`
    ).bind(...ids).all();
    for (const m of rows.results ?? []) monitorById.set(m.id, m);
  }
  const enabledIds = ids.filter((id) => monitorById.has(id));
  let statsById = /* @__PURE__ */ new Map();
  let beatsById = /* @__PURE__ */ new Map();
  if (enabledIds.length > 0) {
    [statsById, beatsById] = await Promise.all([
      fetchMonitorStats(c.env, enabledIds, now),
      // 心跳条带：逐监控走索引 LIMIT（见 beats.ts），不用 ROW_NUMBER() 全表扫描
      fetchLatestBeats(c.env, enabledIds, BEATS)
    ]);
  }
  const monitors = enabledIds.map((id) => {
    const m = monitorById.get(id);
    const s = statsById.get(id);
    return {
      id: m.id,
      name: m.name,
      status: m.status,
      uptime_24h: uptimePct(s?.t24, s?.u24),
      uptime_7d: uptimePct(s?.t7, s?.u7),
      avg_latency_24h: s?.avg_latency_24h ?? null,
      beats: (beatsById.get(id) ?? []).map((b) => ({
        created_at: b.created_at,
        status: b.status,
        http_status: b.http_status,
        latency_ms: b.latency_ms
      }))
    };
  });
  const down = monitors.filter((m) => m.status === "down").length;
  c.header("Cache-Control", "public, max-age=15");
  return c.json({
    ok: true,
    data: { title: cfg2.title, overall: down > 0 ? "down" : "up", monitors }
  });
});
var status_default = statusRoutes;

// src/server/routes/status-page.ts
var SLUG_RE2 = /^[a-z0-9]+(-[a-z0-9]+)*$/;
var DEFAULT_TITLE = "\u670D\u52A1\u72B6\u6001";
var MAX_MONITORS = 20;
var statusPageRoutes = new Hono2();
statusPageRoutes.get("/", async (c) => {
  const cfg2 = await getStatusPage(c.env);
  return c.json({
    ok: true,
    data: { config: cfg2 ?? { enabled: 0, slug: "", title: DEFAULT_TITLE, monitor_ids: [] } }
  });
});
statusPageRoutes.put("/", async (c) => {
  const body = await parseJsonObject(c);
  if (!body) return c.json({ ok: false, error: "\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61" }, 400);
  const enabled = body.enabled === 1 || body.enabled === true ? 1 : 0;
  const slug = typeof body.slug === "string" ? body.slug.trim() : "";
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const ids = Array.isArray(body.monitor_ids) ? body.monitor_ids : [];
  const monitor_ids = [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (enabled) {
    if (!slug || slug.length > 50 || !SLUG_RE2.test(slug)) {
      return c.json({ ok: false, error: "\u516C\u5F00\u8DEF\u5F84\u4EC5\u652F\u6301\u5C0F\u5199\u5B57\u6BCD\u3001\u6570\u5B57\u4E0E\u4E2D\u5212\u7EBF\uFF08\u226450 \u5B57\u7B26\uFF09" }, 400);
    }
    if (!title || title.length > 60) {
      return c.json({ ok: false, error: "\u9875\u9762\u6807\u9898\u5FC5\u586B\uFF08\u226460 \u5B57\uFF09" }, 400);
    }
    if (monitor_ids.length === 0) {
      return c.json({ ok: false, error: "\u81F3\u5C11\u9009\u62E9\u4E00\u4E2A\u8981\u516C\u5F00\u7684\u76D1\u63A7" }, 400);
    }
    if (monitor_ids.length > MAX_MONITORS) {
      return c.json({ ok: false, error: `\u6700\u591A\u516C\u5F00 ${MAX_MONITORS} \u4E2A\u76D1\u63A7` }, 400);
    }
    const rows = await c.env.DB.prepare("SELECT id FROM monitors WHERE enabled=1").all();
    const eligible = new Set((rows.results ?? []).map((r) => r.id));
    const validIds = monitor_ids.filter((id) => eligible.has(id));
    if (validIds.length === 0) {
      return c.json({ ok: false, error: "\u81F3\u5C11\u9009\u62E9\u4E00\u4E2A\u542F\u7528\u4E2D\u7684\u76D1\u63A7" }, 400);
    }
    monitor_ids.splice(0, monitor_ids.length, ...validIds);
  }
  const config = { enabled, slug, title: title || DEFAULT_TITLE, monitor_ids };
  await setStatusPage(c.env, config);
  return c.json({ ok: true, data: { config } });
});
var status_page_default = statusPageRoutes;

// src/server/middleware.ts
var requireAuth = createMiddleware(async (c, next) => {
  const token = getCookie(c, "session");
  const { epoch } = await getAuthState(c.env);
  if (!token || !await verifySessionToken(token, c.env.TOKEN_ENC_KEY, epoch)) {
    return c.json({ ok: false, error: "\u672A\u767B\u5F55" }, 401);
  }
  await next();
});

// src/server/migrations.ts
var MIGRATIONS = [
  {
    // 覆盖旧方案 1+2 两条迁移的合并版（发布前收敛为一条，避免无意义的版本分层）。
    // 若本地开发库在会话期间应用过中间版本（schema_migrations 里有旧 id 记录），
    // 直接重置本地库（删 ./cronhub.db 后重跑），不要为此追加新迁移。
    id: 1,
    name: "notify-fail-streak-timezone-channels",
    statements: [
      // 任务级失败通知开关（默认关闭）与连续失败计数（自动停用依据）
      "ALTER TABLE jobs ADD COLUMN notify INTEGER NOT NULL DEFAULT 0",
      "ALTER TABLE jobs ADD COLUMN fail_streak INTEGER NOT NULL DEFAULT 0",
      // cron 计算时区（NULL=UTC）与失败通知渠道多选（JSON 数组，NULL=全部渠道）
      "ALTER TABLE jobs ADD COLUMN timezone TEXT",
      "ALTER TABLE jobs ADD COLUMN notify_channel_ids TEXT",
      // 通知渠道表：任务失败等事件推送的 Webhook 目标，可配置多个
      `CREATE TABLE IF NOT EXISTS notify_channels (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        url TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      // 旧的单一 notify_config 自动迁移成「默认渠道」，阈值拆到独立设置键
      `INSERT INTO settings (key, value)
       SELECT 'notify_auto_pause_threshold', COALESCE(json_extract(value, '$.auto_pause_threshold'), '0')
       FROM settings WHERE key = 'notify_config'`,
      `INSERT INTO notify_channels (name, type, url, created_at, updated_at)
       SELECT '\u9ED8\u8BA4\u6E20\u9053', json_extract(value, '$.type'), json_extract(value, '$.url'),
              strftime('%s','now') * 1000, strftime('%s','now') * 1000
       FROM settings WHERE key = 'notify_config' AND json_extract(value, '$.url') IS NOT NULL`,
      "DELETE FROM settings WHERE key = 'notify_config'"
    ]
  },
  {
    // GitHub workflow 真实执行结果追踪：dispatch API 只返回 204，workflow 是否
    // 跑完、成败与否由 runtrack 轮询器（src/server/runtrack.ts）回填这几列。
    // 语义见 schema.sql runs 表注释。
    id: 2,
    name: "gh-run-tracking",
    statements: [
      "ALTER TABLE runs ADD COLUMN gh_run_id INTEGER",
      "ALTER TABLE runs ADD COLUMN gh_state TEXT CHECK (gh_state IN ('waiting','running','done','unknown'))",
      "ALTER TABLE runs ADD COLUMN gh_conclusion TEXT",
      "ALTER TABLE runs ADD COLUMN gh_run_url TEXT",
      "ALTER TABLE runs ADD COLUMN gh_completed_at INTEGER",
      // 轮询器每轮查 waiting/running 的待追踪行；不带 job_id，走 (gh_state, triggered_at)
      `CREATE INDEX IF NOT EXISTS idx_runs_gh_pending ON runs(gh_state, triggered_at)`
    ]
  },
  {
    // HTTP 心跳监控（src/server/monitor.ts）：monitors 定义与运行状态、heartbeats
    // 每次探测记录。字段语义详见 schema.sql 同名表的注释。
    id: 3,
    name: "heartbeat-monitors",
    statements: [
      `CREATE TABLE IF NOT EXISTS monitors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        url TEXT NOT NULL,
        method TEXT NOT NULL DEFAULT 'GET' CHECK (method IN ('GET','HEAD')),
        expected_status INTEGER NOT NULL DEFAULT 0,
        keyword TEXT,
        headers_json TEXT,
        timeout_ms INTEGER NOT NULL DEFAULT 10000,
        interval_seconds INTEGER NOT NULL DEFAULT 300,
        enabled INTEGER NOT NULL DEFAULT 1,
        notify INTEGER NOT NULL DEFAULT 0,
        notify_channel_ids TEXT,
        fail_threshold INTEGER NOT NULL DEFAULT 1,
        on_down_job_id INTEGER REFERENCES jobs(id),
        on_up_job_id INTEGER REFERENCES jobs(id),
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','up','down')),
        fail_streak INTEGER NOT NULL DEFAULT 0,
        last_latency_ms INTEGER,
        next_run_at INTEGER NOT NULL,
        last_run_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_monitors_due ON monitors(enabled, next_run_at)`,
      `CREATE TABLE IF NOT EXISTS heartbeats (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        monitor_id INTEGER NOT NULL REFERENCES monitors(id),
        created_at INTEGER NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('up','down')),
        http_status INTEGER,
        latency_ms INTEGER,
        error_message TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS idx_heartbeats_monitor ON heartbeats(monitor_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_heartbeats_time ON heartbeats(created_at)`
    ]
  },
  {
    // 监控暂停时段：窗口内跳过探测（不产生心跳/告警/联动）。
    // pause_start/pause_end 为本地时钟 HH:MM 字符串，可跨天；timezone 为其生效时区。
    id: 4,
    name: "monitor-pause-window",
    statements: [
      "ALTER TABLE monitors ADD COLUMN pause_start TEXT",
      "ALTER TABLE monitors ADD COLUMN pause_end TEXT",
      "ALTER TABLE monitors ADD COLUMN timezone TEXT"
    ]
  },
  {
    // 脚本回写的 API 令牌：管理后台创建，库存 SHA-256 哈希（不可逆），
    // 明文仅创建响应返回一次。字段语义见 schema.sql api_tokens 表注释。
    id: 5,
    name: "api-tokens",
    statements: [
      `CREATE TABLE IF NOT EXISTS api_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        token_prefix TEXT NOT NULL,
        last_used_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`
    ]
  },
  {
    // 监控状态切换时 GET 访问外部触发 URL（与联动任务并行，互不影响）。
    id: 6,
    name: "monitor-link-urls",
    statements: [
      "ALTER TABLE monitors ADD COLUMN on_down_url TEXT",
      "ALTER TABLE monitors ADD COLUMN on_up_url TEXT"
    ]
  },
  {
    // 监控日历式调度：schedule_json（cron / interval，与任务共用 schedule.ts
    // 规则；script 不支持）。timezone 列已存在（id 4 暂停时段），直接复用为
    // cron 生效时区。回填：现有监控按 interval_seconds 生成等价固定间隔
    // （单位 s），探测节律与之前完全一致。
    id: 7,
    name: "monitor-schedule-json",
    statements: [
      "ALTER TABLE monitors ADD COLUMN schedule_json TEXT",
      "UPDATE monitors SET schedule_json = json_object('type','interval','mode','fixed','value', interval_seconds, 'unit','s') WHERE schedule_json IS NULL"
    ]
  },
  {
    // 心跳索引补 id 列：旧索引 (monitor_id, created_at DESC) 不能完全满足
    // ORDER BY created_at DESC, id DESC，逐监控取最新 N 条与 last_status 仍需
    // 排序（created_at 相同毫秒的行按 id 排），/beats 的 ROW_NUMBER() 全表
    // 扫描更是指望不上它。新索引 (monitor_id, created_at DESC, id DESC) 让
    // 这两类查询走索引查找只读 N 行。旧索引与新索引同名，CREATE IF NOT
    // EXISTS 不会重建，必须先 DROP 再建。
    id: 8,
    name: "heartbeats-monitor-index-id",
    statements: [
      "DROP INDEX IF EXISTS idx_heartbeats_monitor",
      `CREATE INDEX IF NOT EXISTS idx_heartbeats_monitor ON heartbeats(monitor_id, created_at DESC, id DESC)`
    ]
  },
  {
    // 监控手动拖动排序：sort_order 越小越靠前（启用/停用分组内生效）。
    // 存量按原顺序（id 倒序）回填为 -id，升级后排列与之前一致。
    id: 9,
    name: "monitor-sort-order",
    statements: [
      "ALTER TABLE monitors ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0",
      "UPDATE monitors SET sort_order = -id"
    ]
  },
  {
    // 定时任务手动拖动排序：与监控同口径，存量按原顺序（id 倒序）回填。
    id: 10,
    name: "job-sort-order",
    statements: [
      "ALTER TABLE jobs ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0",
      "UPDATE jobs SET sort_order = -id"
    ]
  },
  {
    // 脚本回写落账：/api/report 成功时记回写时刻（jobs 最近一次 + runs 该轮
    // 回写时刻与回写的下次运行时间），任务列表据此现算已回写/等待/未回写
    // （见 report-status.ts）。列均可空，旧备份恢复后迁移补列即可；本迁移的
    // applied_at 同时作「落账功能上线时刻」，此前的运行不判未回写。
    id: 11,
    name: "script-writeback-ledger",
    statements: [
      "ALTER TABLE jobs ADD COLUMN last_report_at INTEGER",
      "ALTER TABLE runs ADD COLUMN reported_at INTEGER",
      "ALTER TABLE runs ADD COLUMN reported_next_run_at INTEGER"
    ]
  }
];
var migrated = false;
var migrating = null;
async function ensureMigrated(env2) {
  if (migrated) return;
  if (!migrating) {
    migrating = runMigrations(env2).catch((e) => {
      migrating = null;
      throw e;
    });
  }
  return migrating;
}
async function runMigrations(env2) {
  await env2.DB.prepare(
    "CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)"
  ).run();
  const applied = await env2.DB.prepare("SELECT id FROM schema_migrations").all();
  const appliedIds = new Set((applied.results ?? []).map((r) => r.id));
  for (const m of MIGRATIONS) {
    if (appliedIds.has(m.id)) continue;
    await execMigration(env2, m);
  }
  migrated = true;
}
async function execMigration(env2, m) {
  for (const sql of m.statements) {
    try {
      await env2.DB.prepare(sql).run();
    } catch (e) {
      const msg = e.message ?? "";
      if (!/duplicate column|already exists/i.test(msg)) throw e;
    }
  }
  await env2.DB.prepare(
    "INSERT OR IGNORE INTO schema_migrations (id, name, applied_at) VALUES (?,?,?)"
  ).bind(m.id, m.name, Date.now()).run();
}

// src/app.ts
var app = new Hono2();
app.route("/api/auth", auth_default);
app.route("/api/report", report_default);
app.route("/api/status", status_default);
var protectedApi = new Hono2();
protectedApi.use("*", requireAuth);
protectedApi.route("/accounts", accounts_default);
protectedApi.route("/jobs", jobs_default);
protectedApi.route("/monitors", monitors_default);
protectedApi.route("/runs", runs_default);
protectedApi.route("/password", password_default);
protectedApi.route("/notify", notify_default);
protectedApi.route("/github", github_default);
protectedApi.route("/tokens", tokens_default);
protectedApi.route("/status-page", status_page_default);
protectedApi.route("/", misc_default);
app.route("/api", protectedApi);
app.all("/api/*", (c) => c.json({ ok: false, error: "Not Found" }, 404));
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));
var SECURITY_HEADERS = {
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin"
};
function withSecurityHeaders(res) {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
var app_default = {
  fetch: (req, env2) => ensureMigrated(env2).then(() => app.fetch(req, env2)).then(withSecurityHeaders),
  scheduled: async (env2, ctx2) => {
    await ensureMigrated(env2);
    await runDueJobs(env2, Date.now(), ctx2);
    await runDueMonitors(env2, Date.now(), ctx2);
  }
};

// node/database.ts
var import_node_sqlite = require("node:sqlite");
function normParams(params) {
  return params.map((p) => {
    if (p === void 0) return null;
    if (typeof p === "boolean") return p ? 1 : 0;
    if (p instanceof ArrayBuffer) return new Uint8Array(p);
    return p;
  });
}
var Prepared = class _Prepared {
  constructor(stmtOf, sql, params = []) {
    this.stmtOf = stmtOf;
    this.sql = sql;
    this.params = params;
  }
  stmtOf;
  sql;
  params;
  bind(...params) {
    return new _Prepared(this.stmtOf, this.sql, normParams(params));
  }
  async all() {
    const rows = this.stmtOf(this.sql).all(...this.params);
    return { results: rows, success: true, meta: {} };
  }
  async first(col) {
    const row = this.stmtOf(this.sql).get(...this.params);
    if (!row) return null;
    if (col !== void 0) return row[col] ?? null;
    return row;
  }
  async run() {
    const stmt = this.stmtOf(this.sql);
    const r = stmt.run(...this.params);
    return {
      success: true,
      meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) }
    };
  }
  /** batch 内部用：同步执行并返回 batch 元素同形的结果 */
  runSync() {
    const stmt = this.stmtOf(this.sql);
    if (/^\s*(select|with)\b/i.test(this.sql) || /\breturning\b/i.test(this.sql)) {
      const rows = stmt.all(...this.params);
      return { results: rows, success: true, meta: { changes: rows.length, last_row_id: 0 } };
    }
    const r = stmt.run(...this.params);
    return {
      results: [],
      success: true,
      meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) }
    };
  }
};
var SqliteDatabase = class {
  db;
  /** 有界语句缓存：同一 SQL 反复 prepare 是纯开销（tick 每秒、beats 逐监控） */
  stmtCache = /* @__PURE__ */ new Map();
  constructor(path) {
    this.db = new import_node_sqlite.DatabaseSync(path);
    this.db.exec(
      "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA cache_size=-8000; PRAGMA temp_store=MEMORY;"
    );
  }
  stmtOf = (sql) => {
    let stmt = this.stmtCache.get(sql);
    if (!stmt) {
      if (this.stmtCache.size >= 256) this.stmtCache.clear();
      stmt = this.db.prepare(sql);
      this.stmtCache.set(sql, stmt);
    }
    return stmt;
  };
  prepare(sql) {
    return new Prepared(this.stmtOf, sql);
  }
  async batch(stmts) {
    const out = [];
    this.db.exec("BEGIN");
    try {
      for (const s of stmts) out.push(s.runSync());
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
    return out;
  }
  /** 启动时建表用（schema.sql 全量 IF NOT EXISTS，可重复执行） */
  execSync(sql) {
    this.db.exec(sql);
  }
};

// node/http.ts
var jsonOk = (data, status = 200) => Response.json({ ok: true, data }, { status });
var jsonErr = (error, status) => Response.json({ ok: false, error }, { status });
function applyApiCacheHeaders(pathname, res) {
  if (pathname.startsWith("/api/") && !res.headers.has("cache-control")) {
    res.headers.set("Cache-Control", "no-store");
  }
  return res;
}
async function readJsonBody(req) {
  try {
    const b = await req.json();
    return b && typeof b === "object" && !Array.isArray(b) ? b : null;
  } catch {
    return null;
  }
}

// node/assets.ts
var import_promises = require("node:fs/promises");
var import_node_path = require("node:path");
var MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".map": "application/json"
};
var HASHED_ASSETS_PREFIX = "assets/";
var NO_CACHE_FILES = /* @__PURE__ */ new Set(["index.html", "theme-init.js", "favicon.svg"]);
function cacheControlFor(rel) {
  const clean = rel.replace(/^\//, "");
  if (clean.startsWith(HASHED_ASSETS_PREFIX)) return "public, max-age=31536000, immutable";
  if (NO_CACHE_FILES.has(clean)) return "no-cache";
  return void 0;
}
function makeAssets(root2) {
  return {
    async fetch(req) {
      const url = new URL(req.url);
      let decoded;
      try {
        decoded = decodeURIComponent(url.pathname);
      } catch {
        return new Response("Bad Request", { status: 400 });
      }
      let rel = (0, import_node_path.normalize)(decoded).replace(/^(\.\.[/\\])+/, "");
      if (rel === "/" || rel === ".") rel = "index.html";
      const file = (0, import_node_path.join)(root2, rel);
      try {
        const data = await (0, import_promises.readFile)(file);
        const ext = rel.slice(rel.lastIndexOf("."));
        const headers = { "content-type": MIME[ext] ?? "application/octet-stream" };
        const cc = cacheControlFor(rel);
        if (cc) headers["cache-control"] = cc;
        return new Response(data, { headers });
      } catch {
        if (!/\.[a-z0-9]+$/i.test(rel)) {
          const html = await (0, import_promises.readFile)((0, import_node_path.join)(root2, "index.html"));
          return new Response(html, {
            headers: { "content-type": MIME[".html"], "cache-control": "no-cache" }
          });
        }
        return new Response("Not Found", { status: 404 });
      }
    }
  };
}

// node/ratelimit.ts
function makeRateLimiter(limit = 5, windowMs = 6e4) {
  const hits = /* @__PURE__ */ new Map();
  return {
    async limit({ key }) {
      const now = Date.now();
      const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      if (arr.length >= limit) {
        hits.set(key, arr);
        return { success: false };
      }
      arr.push(now);
      hits.set(key, arr);
      if (hits.size > 1e4) hits.clear();
      return { success: true };
    }
  };
}

// node/upgrade.ts
var import_node_fs = require("node:fs");
var import_node_path2 = require("node:path");
var import_node_child_process = require("node:child_process");
var import_node_crypto = require("node:crypto");
var SHA_RE = /^[0-9a-f]{7,40}$/;
var RELEASE_TAG_RE = /^v\d+(?:\.\d+){2,3}$/;
function isValidReleaseTag(tag) {
  return RELEASE_TAG_RE.test(tag);
}
var GITHUB_RELEASES_LATEST_URL = "https://api.github.com/repos/yfzoyz/Cronhub/releases/latest";
var GITHUB_RELEASES_URL = "https://api.github.com/repos/yfzoyz/Cronhub/releases?per_page=20";
var MAX_RELEASES_TO_MATCH = 10;
var treesUrl = (ref) => `https://api.github.com/repos/yfzoyz/Cronhub/git/trees/${encodeURIComponent(ref)}?recursive=1`;
var DIST_NODE_PREFIX = "dist-node/";
var EXCLUDED_FROM_HASH = "dist-node/version.json";
var UPGRADE_STEPS = [
  "\u5907\u4EFD\u6570\u636E\u5E93",
  "\u5907\u4EFD\u7AD9\u70B9\u76EE\u5F55",
  "\u62C9\u53D6\u4EE3\u7801",
  "\u590D\u5236\u6587\u4EF6",
  "\u91CD\u542F\u670D\u52A1",
  "\u9A8C\u8BC1\u4E0A\u7EBF"
];
var UPGRADE_PROGRESS_STALE_MS = 10 * 60 * 1e3;
function writeProgressFile(file, state) {
  const full2 = { steps: [...UPGRADE_STEPS], backupDir: null, ...state };
  (0, import_node_fs.writeFileSync)(file, `${JSON.stringify(full2)}
`, "utf8");
}
function findLatestProgressFile(home) {
  const base = (0, import_node_path2.join)(home, "cronhub-upgrade-backup");
  let names;
  try {
    names = (0, import_node_fs.readdirSync)(base);
  } catch {
    return null;
  }
  const dirs = names.filter((n) => {
    try {
      return (0, import_node_fs.statSync)((0, import_node_path2.join)(base, n)).isDirectory();
    } catch {
      return false;
    }
  }).sort().reverse();
  for (const d of dirs) {
    const p = (0, import_node_path2.join)(base, d, "progress.json");
    if ((0, import_node_fs.existsSync)(p)) return p;
  }
  return null;
}
function readUpgradeProgress(home) {
  const idle = {
    status: "idle",
    stepIndex: 0,
    totalSteps: UPGRADE_STEPS.length,
    step: "",
    steps: [...UPGRADE_STEPS],
    error: "",
    startedAt: null,
    updatedAt: null,
    backupDir: null
  };
  const file = findLatestProgressFile(home);
  if (!file) return idle;
  const backupDir = (0, import_node_path2.dirname)(file);
  try {
    const raw2 = JSON.parse((0, import_node_fs.readFileSync)(file, "utf8"));
    const status = raw2.status === "running" || raw2.status === "done" || raw2.status === "failed" ? raw2.status : "failed";
    const stepIndex = typeof raw2.stepIndex === "number" && Number.isFinite(raw2.stepIndex) ? Math.max(0, Math.min(UPGRADE_STEPS.length, Math.floor(raw2.stepIndex))) : 0;
    const updatedAt = typeof raw2.updatedAt === "string" ? raw2.updatedAt : null;
    const startedAt = typeof raw2.startedAt === "string" ? raw2.startedAt : null;
    const error = typeof raw2.error === "string" ? raw2.error : "";
    const step = typeof raw2.step === "string" && raw2.step ? raw2.step : stepIndex >= UPGRADE_STEPS.length ? "\u5B8C\u6210" : UPGRADE_STEPS[stepIndex] ?? "";
    let out = {
      status,
      stepIndex,
      totalSteps: UPGRADE_STEPS.length,
      step,
      steps: [...UPGRADE_STEPS],
      error,
      startedAt,
      updatedAt,
      backupDir
    };
    if (status === "running") {
      const t = updatedAt ? Date.parse(updatedAt) : NaN;
      if (Number.isNaN(t) || Date.now() - t > UPGRADE_PROGRESS_STALE_MS) {
        out = { ...out, status: "failed", error: "\u5347\u7EA7\u8FC7\u7A0B\u8D85\u8FC7 10 \u5206\u949F\u6CA1\u6709\u8FDB\u5C55\uFF0C\u53EF\u80FD\u5DF2\u4E2D\u65AD" };
      }
    }
    return out;
  } catch {
    return { ...idle, status: "failed", error: "\u8FDB\u5EA6\u6587\u4EF6\u635F\u574F\uFF0C\u65E0\u6CD5\u8BFB\u53D6", backupDir };
  }
}
var UPGRADE_BACKUP_CLEANUP_GRACE_MS = 10 * 60 * 1e3;
var UPGRADE_BACKUP_CLEANUP_INTERVAL_MS = 6e4;
function cleanupSuccessfulUpgradeBackups(home, now = Date.now(), graceMs = UPGRADE_BACKUP_CLEANUP_GRACE_MS) {
  const base = (0, import_node_path2.join)(home, "cronhub-upgrade-backup");
  let names;
  try {
    names = (0, import_node_fs.readdirSync)(base);
  } catch {
    return [];
  }
  const deleted = [];
  for (const name of names) {
    const dir = (0, import_node_path2.join)(base, name);
    try {
      if (!(0, import_node_fs.statSync)(dir).isDirectory()) continue;
      const file = (0, import_node_path2.join)(dir, "progress.json");
      if (!(0, import_node_fs.existsSync)(file)) continue;
      const raw2 = JSON.parse((0, import_node_fs.readFileSync)(file, "utf8"));
      if (raw2.status !== "done") continue;
      const updatedAt = typeof raw2.updatedAt === "string" ? Date.parse(raw2.updatedAt) : NaN;
      if (Number.isNaN(updatedAt) || now - updatedAt < graceMs) continue;
      (0, import_node_fs.rmSync)(dir, { recursive: true, force: true });
      deleted.push(dir);
    } catch {
      continue;
    }
  }
  return deleted;
}
function startUpgradeBackupCleanup(home) {
  const run = () => {
    try {
      cleanupSuccessfulUpgradeBackups(home);
    } catch {
    }
  };
  run();
  setInterval(run, UPGRADE_BACKUP_CLEANUP_INTERVAL_MS).unref();
}
function isValidSha(s) {
  return SHA_RE.test(s);
}
function gitBlobSha(content) {
  const h = (0, import_node_crypto.createHash)("sha1");
  h.update(`blob ${content.length}\0`);
  h.update(content);
  return h.digest("hex");
}
function combineDirHash(entries) {
  const lines = [...entries].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0).map((e) => `${e.path} ${e.sha}`).join("\n");
  return (0, import_node_crypto.createHash)("sha1").update(lines, "utf8").digest("hex");
}
function readLocalDirHash(appDir2) {
  const entries = [];
  const walk = (dir, rel) => {
    let names;
    try {
      names = (0, import_node_fs.readdirSync)(dir);
    } catch {
      return;
    }
    for (const name of names) {
      const full2 = (0, import_node_path2.join)(dir, name);
      const relPath = rel ? `${rel}/${name}` : name;
      let st;
      try {
        st = (0, import_node_fs.statSync)(full2);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        walk(full2, relPath);
      } else if (st.isFile()) {
        if (relPath !== "app.js" && !relPath.startsWith("public/")) continue;
        const remotePath = `${DIST_NODE_PREFIX}${relPath}`;
        if (remotePath === EXCLUDED_FROM_HASH) continue;
        try {
          entries.push({ path: remotePath, sha: gitBlobSha((0, import_node_fs.readFileSync)(full2)) });
        } catch {
        }
      }
    }
  };
  walk(appDir2, "");
  if (entries.length === 0) return null;
  return combineDirHash(entries);
}
function hasContentUpdate(localHash, remoteHash) {
  if (!remoteHash || !isValidSha(remoteHash)) return false;
  if (!localHash) return true;
  return localHash !== remoteHash;
}
function readVersion(appDir2) {
  try {
    const raw2 = JSON.parse((0, import_node_fs.readFileSync)((0, import_node_path2.join)(appDir2, "version.json"), "utf8"));
    const commit = typeof raw2.commit === "string" && isValidSha(raw2.commit) ? raw2.commit : "dev";
    const builtAt = typeof raw2.builtAt === "string" ? raw2.builtAt : null;
    return { commit, builtAt };
  } catch {
    return { commit: "dev", builtAt: null };
  }
}
var GitHubApiError = class extends Error {
  status;
  rateLimitResetAt;
  constructor(status, rateLimitResetAt) {
    const resetText = rateLimitResetAt ? `\uFF0C\u7EA6 ${new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(rateLimitResetAt))} \u540E\u6062\u590D` : "";
    super(rateLimitResetAt ? `GitHub API \u9650\u6D41\uFF08${status}\uFF09${resetText}` : `GitHub API ${status}`);
    this.name = "GitHubApiError";
    this.status = status;
    this.rateLimitResetAt = rateLimitResetAt;
  }
};
function githubApiError(res) {
  const remaining = res.headers.get("x-ratelimit-remaining");
  const reset = Number(res.headers.get("x-ratelimit-reset"));
  const rateLimited = (res.status === 403 || res.status === 429) && remaining === "0" && Number.isFinite(reset) && reset > 0;
  return new GitHubApiError(res.status, rateLimited ? reset * 1e3 : null);
}
async function fetchReleaseTags(fetchFn = fetch) {
  const res = await fetchFn(GITHUB_RELEASES_URL, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "cronhub-node-upgrade" },
    signal: AbortSignal.timeout(1e4)
  });
  if (res.status === 404) return [];
  if (!res.ok) throw githubApiError(res);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error("GitHub \u8FD4\u56DE\u5F02\u5E38");
  const tags = [];
  for (const e of data) {
    if (typeof e.tag_name === "string" && e.tag_name) tags.push(e.tag_name);
  }
  return tags.slice(0, MAX_RELEASES_TO_MATCH);
}
var UPGRADE_CHECK_CACHE_TTL_MS = 5 * 60 * 1e3;
var githubSnapshot = null;
var githubRateLimitFailure = null;
function clearUpgradeCheckCache() {
  githubSnapshot = null;
  githubRateLimitFailure = null;
}
function resolveDisplayVersionFromHashes(localHash, fallback, tags, hashByTag) {
  if (!localHash) return fallback;
  for (const tag of tags) {
    if (hashByTag.get(tag) === localHash) return tag;
  }
  return fallback;
}
async function loadGitHubReleaseSnapshot(fetchFn = fetch, now, localHash) {
  if (githubSnapshot !== null && now - githubSnapshot.at < UPGRADE_CHECK_CACHE_TTL_MS) {
    return githubSnapshot;
  }
  if (githubRateLimitFailure !== null && now < githubRateLimitFailure.until) {
    throw new Error(githubRateLimitFailure.message);
  }
  try {
    const release = await fetchLatestRelease(fetchFn);
    if (!release) {
      const snap2 = { at: now, latestTag: null, latestHash: null, tags: [], hashByTag: /* @__PURE__ */ new Map() };
      githubSnapshot = snap2;
      return snap2;
    }
    const latestHash = await fetchRemoteDirHash(fetchFn, release.tag);
    const hashByTag = /* @__PURE__ */ new Map([[release.tag, latestHash]]);
    let tags = [release.tag];
    if (localHash && localHash !== latestHash) {
      try {
        tags = await fetchReleaseTags(fetchFn);
      } catch {
        tags = [release.tag];
      }
      for (const tag of tags) {
        if (tag === release.tag) continue;
        try {
          const hash = await fetchRemoteDirHash(fetchFn, tag);
          hashByTag.set(tag, hash);
          if (hash === localHash) break;
        } catch {
        }
      }
    }
    const snap = { at: now, latestTag: release.tag, latestHash, tags, hashByTag };
    githubSnapshot = snap;
    githubRateLimitFailure = null;
    return snap;
  } catch (e) {
    if (e instanceof GitHubApiError && e.rateLimitResetAt !== null) {
      githubRateLimitFailure = { until: e.rateLimitResetAt, message: e.message };
    }
    throw e;
  }
}
async function fetchLatestRelease(fetchFn = fetch) {
  const res = await fetchFn(GITHUB_RELEASES_LATEST_URL, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "cronhub-node-upgrade" },
    signal: AbortSignal.timeout(1e4)
  });
  if (res.status === 404) return null;
  if (!res.ok) throw githubApiError(res);
  const data = await res.json();
  if (typeof data.tag_name !== "string" || !data.tag_name) throw new Error("GitHub \u8FD4\u56DE\u5F02\u5E38");
  return { tag: data.tag_name };
}
async function fetchRemoteDirHash(fetchFn, ref) {
  const res = await fetchFn(treesUrl(ref), {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "cronhub-node-upgrade" },
    signal: AbortSignal.timeout(1e4)
  });
  if (!res.ok) throw githubApiError(res);
  const data = await res.json();
  if (!Array.isArray(data.tree)) throw new Error("GitHub \u8FD4\u56DE\u5F02\u5E38");
  if (data.truncated === true) throw new Error("GitHub \u6811\u88AB\u622A\u65AD\uFF0C\u65E0\u6CD5\u6BD4\u8F83");
  const entries = [];
  for (const e of data.tree) {
    if (e.type !== "blob" || typeof e.path !== "string" || typeof e.sha !== "string") continue;
    if (!e.path.startsWith(DIST_NODE_PREFIX) || e.path === EXCLUDED_FROM_HASH) continue;
    if (!isValidSha(e.sha)) throw new Error("GitHub \u8FD4\u56DE\u5F02\u5E38");
    entries.push({ path: e.path, sha: e.sha });
  }
  if (entries.length === 0) throw new Error("GitHub \u6811\u91CC\u6CA1\u6709 dist-node \u6587\u4EF6");
  return combineDirHash(entries);
}
async function handleVersion(req, deps) {
  if (!await deps.isAdmin(req)) return jsonErr("\u672A\u767B\u5F55", 401);
  return jsonOk(readVersion(deps.appDir));
}
async function handleUpgradeCheck(req, deps) {
  if (!await deps.isAdmin(req)) return jsonErr("\u672A\u767B\u5F55", 401);
  const versionCommit = readVersion(deps.appDir).commit;
  const localHash = readLocalDirHash(deps.appDir);
  try {
    const snap = await loadGitHubReleaseSnapshot(deps.fetchFn, Date.now(), localHash);
    if (!snap.latestTag) {
      return jsonOk({
        supported: true,
        current: versionCommit,
        latest: "",
        updateAvailable: false,
        note: "\u6682\u65E0\u53D1\u884C\u7248"
      });
    }
    const current = resolveDisplayVersionFromHashes(localHash, versionCommit, snap.tags, snap.hashByTag);
    return jsonOk({
      supported: true,
      current,
      latest: snap.latestTag,
      updateAvailable: hasContentUpdate(localHash, snap.latestHash ?? "")
    });
  } catch (e) {
    return jsonOk({
      supported: true,
      error: `\u68C0\u67E5\u5931\u8D25\uFF1A${e instanceof Error ? e.message : "\u7F51\u7EDC\u5F02\u5E38"}`
    });
  }
}
var upgradeRunning = false;
async function handleUpgradeProgress(req, deps) {
  if (!await deps.isAdmin(req)) return jsonErr("\u672A\u767B\u5F55", 401);
  return jsonOk(readUpgradeProgress(deps.home));
}
function buildUpgradeCommand(deps, progressFile, targetTag) {
  if (!isValidReleaseTag(targetTag)) throw new Error(`\u53D1\u884C\u7248\u53F7\u4E0D\u5408\u6CD5\uFF1A${targetTag}`);
  const srcDir = (0, import_node_path2.join)(deps.home, "cronhub-src");
  const verifyUrl = deps.verifyUrl === void 0 ? `https://${deps.domain}/` : deps.verifyUrl;
  const lines = ["set -e"];
  if (progressFile) {
    lines.push(
      `PROGRESS_FILE="${progressFile}"`,
      `VERIFY_URL="${verifyUrl}"`,
      `APP_DIR="${deps.appDir}"`,
      `BACKUP_DIR="$(dirname "$PROGRESS_FILE")"`,
      `progress() { local now; now=$(date -u +%Y-%m-%dT%H:%M:%SZ); printf '{"status":"%s","stepIndex":%s,"totalSteps":${UPGRADE_STEPS.length},"step":"%s","error":"%s","updatedAt":"%s"}\\n' "$2" "$1" "$3" "$4" "$now" > "$PROGRESS_FILE.tmp" && mv "$PROGRESS_FILE.tmp" "$PROGRESS_FILE" || true; }`,
      `rollback() { local ok=1; cp "$BACKUP_DIR/app.js" "$APP_DIR/app.js" 2>/dev/null || ok=0; cp "$BACKUP_DIR/version.json" "$APP_DIR/version.json" 2>/dev/null || true; rm -rf "$APP_DIR/public" 2>/dev/null || true; cp -r "$BACKUP_DIR/public" "$APP_DIR/public" 2>/dev/null || ok=0; cp "$BACKUP_DIR/src/schema.sql" "$APP_DIR/src/schema.sql" 2>/dev/null || true; chmod -R a+rX "$APP_DIR/public" 2>/dev/null || true; chmod 644 "$APP_DIR/app.js" "$APP_DIR/version.json" 2>/dev/null || true; rm -f "$APP_DIR/cronhub.db-wal" "$APP_DIR/cronhub.db-shm" 2>/dev/null || true; if [ "$ok" = "1" ] && devil www restart "${deps.domain}" 2>/dev/null; then progress "$1" failed "$2" "$3\uFF08\u5DF2\u81EA\u52A8\u56DE\u9000\u5230\u5347\u7EA7\u524D\u7248\u672C\uFF09" || true; else progress "$1" failed "$2" "$3\uFF08\u81EA\u52A8\u56DE\u9000\u5931\u8D25\uFF0C\u8BF7\u6309\u5907\u4EFD\u624B\u52A8\u6062\u590D\uFF09" || true; fi; }`,
      `fail() { rollback "$1" "$2" "$3"; exit 1; }`
    );
  }
  const mark = (idx, status, step) => {
    if (progressFile) lines.push(`progress ${idx} ${status} "${step}" "" || true`);
  };
  const guard = (idx, step, err) => progressFile ? ` || fail ${idx} "${step}" "${err}"` : "";
  mark(2, "running", "\u62C9\u53D6\u4EE3\u7801");
  if (!(0, import_node_fs.existsSync)((0, import_node_path2.join)(srcDir, ".git"))) {
    lines.push(
      `git clone --depth 1 --branch ${targetTag} https://github.com/yfzoyz/Cronhub.git "${srcDir}"${guard(2, "\u62C9\u53D6\u4EE3\u7801", "\u62C9\u53D6\u4EE3\u7801\u5931\u8D25")}`
    );
  } else {
    lines.push(
      `cd "${srcDir}" && git fetch --force --depth 1 origin tag ${targetTag} && git reset --hard FETCH_HEAD${guard(2, "\u62C9\u53D6\u4EE3\u7801", "\u62C9\u53D6\u4EE3\u7801\u5931\u8D25")}`
    );
  }
  if (progressFile) {
    lines.push(`[ -f "${srcDir}/dist-node/app.js" ] || fail 2 "\u62C9\u53D6\u4EE3\u7801" "\u53D1\u884C\u7248\u91CC\u6CA1\u6709 dist-node/app.js"`);
  } else {
    lines.push(`[ -f "${srcDir}/dist-node/app.js" ] || { echo "\u53D1\u884C\u7248\u91CC\u6CA1\u6709 dist-node/app.js"; exit 1; }`);
  }
  mark(3, "running", "\u590D\u5236\u6587\u4EF6");
  lines.push(`mkdir -p "${deps.appDir}/src"${guard(3, "\u590D\u5236\u6587\u4EF6", "\u590D\u5236\u6587\u4EF6\u5931\u8D25")}`);
  lines.push(`cp "${srcDir}/dist-node/app.js" "${deps.appDir}/app.js"${guard(3, "\u590D\u5236\u6587\u4EF6", "\u590D\u5236\u6587\u4EF6\u5931\u8D25")}`);
  lines.push(
    `cp "${srcDir}/dist-node/version.json" "${deps.appDir}/version.json" 2>/dev/null || echo "\u8B66\u544A: \u53D1\u884C\u7248\u91CC\u6CA1\u6709 version.json\uFF08\u65E7\u6784\u5EFA\uFF09"`
  );
  lines.push(`rm -rf "${deps.appDir}/public"${guard(3, "\u590D\u5236\u6587\u4EF6", "\u590D\u5236\u6587\u4EF6\u5931\u8D25")}`);
  lines.push(`cp -r "${srcDir}/dist-node/public" "${deps.appDir}/public"${guard(3, "\u590D\u5236\u6587\u4EF6", "\u590D\u5236\u6587\u4EF6\u5931\u8D25")}`);
  lines.push(`cp "${srcDir}/src/schema.sql" "${deps.appDir}/src/schema.sql"${guard(3, "\u590D\u5236\u6587\u4EF6", "\u590D\u5236\u6587\u4EF6\u5931\u8D25")}`);
  lines.push(`chmod -R a+rX "${deps.appDir}/public"${guard(3, "\u590D\u5236\u6587\u4EF6", "\u590D\u5236\u6587\u4EF6\u5931\u8D25")}`);
  lines.push(`chmod 644 "${deps.appDir}/app.js" "${deps.appDir}/version.json"${guard(3, "\u590D\u5236\u6587\u4EF6", "\u590D\u5236\u6587\u4EF6\u5931\u8D25")}`);
  mark(4, "running", "\u91CD\u542F\u670D\u52A1");
  lines.push(`devil www restart "${deps.domain}"${guard(4, "\u91CD\u542F\u670D\u52A1", "\u91CD\u542F\u670D\u52A1\u5931\u8D25")}`);
  if (progressFile) {
    if (verifyUrl) {
      mark(5, "running", "\u9A8C\u8BC1\u4E0A\u7EBF");
      lines.push(`code="000"`);
      lines.push(
        `for i in $(seq 1 15); do code=$(curl -sk -o /dev/null -w '%{http_code}' --max-time 5 "$VERIFY_URL" 2>/dev/null || echo "000"); [ "$code" = "200" ] && break; sleep 1; done`
      );
      lines.push(`[ "$code" = "200" ] || fail 5 "\u9A8C\u8BC1\u4E0A\u7EBF" "\u9A8C\u8BC1\u4E0A\u7EBF\u5931\u8D25\uFF1A\u9996\u9875\u8FD4\u56DE $code"`);
    }
    mark(6, "done", "\u5B8C\u6210");
  }
  return lines.join("\n");
}
async function handleUpgradeApply(req, deps) {
  if (req.method !== "POST") return jsonErr("Method Not Allowed", 405);
  if (upgradeRunning) return jsonErr("\u5347\u7EA7\u5DF2\u5728\u8FDB\u884C\u4E2D", 409);
  if (!await deps.isAdmin(req)) return jsonErr("\u672A\u767B\u5F55", 401);
  if (upgradeRunning) return jsonErr("\u5347\u7EA7\u5DF2\u5728\u8FDB\u884C\u4E2D", 409);
  if (readUpgradeProgress(deps.home).status === "running") return jsonErr("\u5347\u7EA7\u5DF2\u5728\u8FDB\u884C\u4E2D", 409);
  upgradeRunning = true;
  clearUpgradeCheckCache();
  try {
    const release = await fetchLatestRelease(deps.fetchFn);
    if (!release) throw new Error("\u6682\u65E0\u53D1\u884C\u7248\uFF0C\u65E0\u6CD5\u5347\u7EA7");
    if (!isValidReleaseTag(release.tag)) throw new Error(`\u53D1\u884C\u7248\u53F7\u4E0D\u5408\u6CD5\uFF1A${release.tag}`);
    deps.checkpoint?.();
    const ts = (/* @__PURE__ */ new Date()).toISOString().replace(/[-:]/g, "").replace("T", "-").split(".")[0];
    const backupDir = (0, import_node_path2.join)(deps.home, "cronhub-upgrade-backup", ts);
    if (backupDir === deps.appDir || backupDir.startsWith(`${deps.appDir}/`)) {
      throw new Error("\u5907\u4EFD\u76EE\u5F55\u4E0D\u80FD\u5728\u7AD9\u70B9\u76EE\u5F55\u5185");
    }
    (0, import_node_fs.mkdirSync)(backupDir, { recursive: true });
    (0, import_node_fs.cpSync)(deps.appDir, backupDir, { recursive: true });
    const progressFile = (0, import_node_path2.join)(backupDir, "progress.json");
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    writeProgressFile(progressFile, {
      status: "running",
      stepIndex: 2,
      totalSteps: UPGRADE_STEPS.length,
      step: UPGRADE_STEPS[2],
      error: "",
      startedAt: nowIso,
      updatedAt: nowIso,
      backupDir
    });
    const logPath = (0, import_node_path2.join)(backupDir, "upgrade.log");
    const cmd = buildUpgradeCommand(deps, progressFile, release.tag);
    const logFd = (0, import_node_fs.openSync)(logPath, "a");
    const spawnFn = deps.spawnImpl ?? import_node_child_process.spawn;
    const child = spawnFn("bash", ["-c", cmd], {
      detached: true,
      stdio: ["ignore", logFd, logFd],
      env: { ...process.env, DOMAIN: deps.domain, HOME: deps.home, ...deps.spawnEnv ?? {} }
    });
    child.on("exit", () => {
      upgradeRunning = false;
    });
    child.on("error", () => {
      upgradeRunning = false;
    });
    (0, import_node_fs.closeSync)(logFd);
    child.unref();
    return jsonOk({ upgrading: true, backupDir, latest: release.tag, current: readVersion(deps.appDir).commit });
  } catch (e) {
    upgradeRunning = false;
    return jsonErr(`\u5347\u7EA7\u542F\u52A8\u5931\u8D25\uFF1A${e instanceof Error ? e.message : "\u672A\u77E5\u9519\u8BEF"}`, 500);
  }
}

// node/backup.ts
var import_node_child_process2 = require("node:child_process");
var import_node_fs2 = require("node:fs");
var import_node_crypto2 = require("node:crypto");
var import_node_path3 = require("node:path");
var import_node_os = require("node:os");
var KEY_BACKUP_ENABLED = "backup_enabled";
var KEY_BACKUP_TIME = "backup_time";
var KEY_BACKUP_TIMEZONE = "backup_timezone";
var KEY_BACKUP_REPO = "backup_repo";
var KEY_BACKUP_BRANCH = "backup_branch";
var KEY_BACKUP_ACCOUNT_ID = "backup_account_id";
var BACKUP_TOKEN_ENV = "CRONHUB_BACKUP_GITHUB_TOKEN";
var KEY_BACKUP_LAST_AT = "backup_last_at";
var KEY_BACKUP_LAST_STATUS = "backup_last_status";
var KEY_BACKUP_LAST_ERROR = "backup_last_error";
var KEY_BACKUP_LAST_DATE = "backup_last_date";
var DEFAULT_BACKUP_TIME = "02:30";
var DEFAULT_BACKUP_TIMEZONE = "Asia/Shanghai";
var BACKUP_TIMEOUT_MS = 18e4;
var BACKUP_ZIP_RE = /^Cronhub-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.zip$/;
var MAX_BACKUPS = 5;
function zipNameToIso(name) {
  const m = /^Cronhub-(\d{4})-(\d{2})-(\d{2})-(\d{2})-(\d{2})-(\d{2})\.zip$/.exec(name);
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+08:00`;
}
var backupRunning = false;
function isBackupRunning() {
  return backupRunning;
}
function tryAcquireBackupLock() {
  if (backupRunning) return false;
  backupRunning = true;
  return true;
}
function releaseBackupLock() {
  backupRunning = false;
}
function isValidBackupTime(v) {
  const m = /^(\d{2}):(\d{2})$/.exec(v);
  if (!m) return false;
  return Number(m[1]) <= 23 && Number(m[2]) <= 59;
}
function isValidBackupBranch(b) {
  if (b === "") return true;
  if (b.length > 100) return false;
  if (!/^[A-Za-z0-9._\/-]+$/.test(b)) return false;
  if (b.startsWith("/") || b.endsWith("/")) return false;
  if (b.includes("..") || b.includes("//")) return false;
  if (b.startsWith("-") || b.startsWith(".")) return false;
  if (b.endsWith(".lock")) return false;
  return true;
}
function tzOffsetMs(tz, ts) {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
  const parts = dtf.formatToParts(new Date(ts));
  const get = (t) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUTC = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return asUTC - ts;
}
function zonedTimeToUtc(dateStr, timeStr, tz) {
  const target = Date.parse(`${dateStr}T${timeStr}:00Z`);
  let utc = target - tzOffsetMs(tz, target);
  for (let i = 0; i < 3; i++) {
    const next = target - tzOffsetMs(tz, utc);
    if (next === utc) break;
    utc = next;
  }
  return utc;
}
function dateInTimezone(now, tz) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date(now));
}
function nextBackupAt(now, time, tz) {
  const today = dateInTimezone(now, tz);
  let cand = zonedTimeToUtc(today, time, tz);
  if (cand <= now) {
    const tomorrow = dateInTimezone(now + 24 * 3600 * 1e3, tz);
    cand = zonedTimeToUtc(tomorrow, time, tz);
    if (cand <= now) cand = zonedTimeToUtc(dateInTimezone(cand + 24 * 3600 * 1e3, tz), time, tz);
  }
  return cand;
}
var SSH_RE = /^git@github\.com:([A-Za-z0-9_][A-Za-z0-9_.-]*)\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\.git$/;
var HTTPS_RE = /^https:\/\/github\.com\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\.git$/;
var SHORT_RE = /^([A-Za-z0-9_][A-Za-z0-9_.-]*)\/([A-Za-z0-9_][A-Za-z0-9_.-]*)$/;
function parseBackupRepo(repo) {
  const trimmed = repo.trim();
  const m = SSH_RE.exec(trimmed) ?? HTTPS_RE.exec(trimmed);
  if (m) {
    const [, owner2, name2] = m;
    return { httpsUrl: `https://github.com/${owner2}/${name2}.git`, shorthand: `${owner2}/${name2}` };
  }
  const sh = SHORT_RE.exec(trimmed);
  if (!sh) return null;
  const [, owner, rawName] = sh;
  if (owner.includes("..") || rawName.includes("..")) return null;
  const name = rawName.endsWith(".git") ? rawName.slice(0, -4) : rawName;
  if (!name) return null;
  return { httpsUrl: `https://github.com/${owner}/${name}.git`, shorthand: `${owner}/${name}` };
}
function extractRepoFromScript(content) {
  const m = /(git@github\.com:[A-Za-z0-9_][A-Za-z0-9_.-]*\/[A-Za-z0-9_][A-Za-z0-9_.-]*\.git|https:\/\/github\.com\/[A-Za-z0-9_][A-Za-z0-9_.-]*\/[A-Za-z0-9_][A-Za-z0-9_.-]*\.git)/.exec(
    content
  );
  if (!m) return null;
  return parseBackupRepo(m[1]);
}
async function resolveBackupRepoBranch(store2, configPath2) {
  const cfg2 = readLiveConfig(configPath2);
  const rawRepo = await store2.get(KEY_BACKUP_REPO) ?? cfg2.BACKUP_REPO ?? null;
  const repo = rawRepo ? parseBackupRepo(rawRepo)?.shorthand ?? rawRepo : null;
  const branch = await store2.get(KEY_BACKUP_BRANCH) ?? cfg2.BACKUP_BRANCH ?? "";
  const rawAccount = await store2.get(KEY_BACKUP_ACCOUNT_ID) ?? cfg2.BACKUP_ACCOUNT_ID ?? "";
  const accountId = Number.parseInt(rawAccount, 10);
  return { repo, branch, accountId: Number.isInteger(accountId) && accountId > 0 ? accountId : 0 };
}
async function resolveBackupAuth(store2, deps) {
  const { accountId } = await resolveBackupRepoBranch(store2, deps.configPath);
  if (accountId === 0) {
    throw new Error("\u5C1A\u672A\u9009\u62E9\u5907\u4EFD\u8D26\u53F7\uFF0C\u8BF7\u5728\u5907\u4EFD\u8BBE\u7F6E\u91CC\u9009\u62E9 GitHub \u8D26\u53F7");
  }
  const token = deps.resolveAccountToken ? await deps.resolveAccountToken(accountId) : null;
  if (!token) {
    throw new Error("\u5907\u4EFD\u6240\u9009\u7684 GitHub \u8D26\u53F7\u4E0D\u5B58\u5728\u6216 Token \u65E0\u6CD5\u89E3\u5BC6\uFF0C\u8BF7\u5728\u5907\u4EFD\u8BBE\u7F6E\u91CC\u91CD\u65B0\u9009\u62E9\u8D26\u53F7");
  }
  return { accountId, token };
}
function gitTokenEnv(token) {
  return {
    [BACKUP_TOKEN_ENV]: token,
    GIT_TERMINAL_PROMPT: "0",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "credential.helper",
    GIT_CONFIG_VALUE_0: `!f() { echo username=x-access-token; echo "password=$${BACKUP_TOKEN_ENV}"; }; f`
  };
}
async function backupGitEnv(store2, deps) {
  const { token } = await resolveBackupAuth(store2, deps);
  return gitTokenEnv(token);
}
function redactToken(text, token) {
  return token ? text.split(token).join("***") : text;
}
function readLiveConfig(configPath2) {
  try {
    const raw2 = JSON.parse((0, import_node_fs2.readFileSync)(configPath2, "utf8"));
    if (raw2 && typeof raw2 === "object" && !Array.isArray(raw2)) return raw2;
  } catch {
  }
  return {};
}
function writeLiveConfig(configPath2, cfg2) {
  (0, import_node_fs2.writeFileSync)(configPath2, `${JSON.stringify(cfg2, null, 2)}
`, "utf8");
  (0, import_node_fs2.chmodSync)(configPath2, 384);
}
function buildZipPackSnippet(db2, cfg2, zip) {
  return `if command -v zip >/dev/null 2>&1; then
  zip -j ${zip} ${db2} ${cfg2}
elif command -v python3 >/dev/null 2>&1; then
  python3 - ${db2} ${cfg2} ${zip} <<'PYEOF'
import sys, zipfile
with zipfile.ZipFile(sys.argv[3], "w", zipfile.ZIP_DEFLATED) as z:
    z.write(sys.argv[1], "cronhub.db")
    z.write(sys.argv[2], "config.json")
PYEOF
else
  echo "\u5907\u4EFD\u5931\u8D25\uFF1A\u670D\u52A1\u5668\u4E0A\u65E2\u6CA1\u6709 zip \u4E5F\u6CA1\u6709 python3\uFF0C\u65E0\u6CD5\u538B\u7F29" >&2
  exit 1
fi`;
}
function buildZipExtractSnippet(zip, destDir) {
  return `if command -v unzip >/dev/null 2>&1; then
  unzip -o -q ${zip} -d ${destDir}
elif command -v python3 >/dev/null 2>&1; then
  python3 -c 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])' ${zip} ${destDir}
else
  echo "\u6062\u590D\u5931\u8D25\uFF1A\u670D\u52A1\u5668\u4E0A\u65E2\u6CA1\u6709 unzip \u4E5F\u6CA1\u6709 python3\uFF0C\u65E0\u6CD5\u89E3\u538B" >&2
  exit 1
fi`;
}
function buildBackupScriptContent(opts) {
  const branch = opts.branch ?? "";
  if (!isValidBackupBranch(branch)) throw new Error("\u5907\u4EFD\u5206\u652F\u540D\u683C\u5F0F\u4E0D\u5BF9");
  const syncBlock = branch ? `BRANCH=${shellQuote(branch)}
if [ -d "$BK/.git" ]; then
  cd "$BK"
  git remote set-url origin ${opts.backupRepo} 2>/dev/null || git remote add origin ${opts.backupRepo}
  git fetch origin
  git checkout "$BRANCH" 2>/dev/null || git checkout -b "$BRANCH"
  git pull --ff-only origin "$BRANCH" || true
else
  git clone -b "$BRANCH" ${opts.backupRepo} "$BK" 2>/dev/null || { git clone ${opts.backupRepo} "$BK" && cd "$BK" && git checkout -b "$BRANCH"; }
  cd "$BK"
fi` : `[ -d "$BK/.git" ] || git clone ${opts.backupRepo} "$BK"
cd "$BK"
git remote set-url origin ${opts.backupRepo} 2>/dev/null || git remote add origin ${opts.backupRepo}
git pull --ff-only`;
  const pushCmd = branch ? `git push -u origin "$BRANCH"` : "git push";
  const authBlock = `if [ -z "\${${BACKUP_TOKEN_ENV}:-}" ]; then
  echo "\u5907\u4EFD\u5931\u8D25\uFF1A\u672A\u63D0\u4F9B GitHub Token\uFF08${BACKUP_TOKEN_ENV}\uFF09\uFF0C\u8BF7\u5728\u9762\u677F\u91CC\u89E6\u53D1\u5907\u4EFD" >&2
  exit 1
fi
export GIT_TERMINAL_PROMPT=0
export GIT_CONFIG_COUNT=1
export GIT_CONFIG_KEY_0=credential.helper
export GIT_CONFIG_VALUE_0='!f() { echo username=x-access-token; echo "password=$${BACKUP_TOKEN_ENV}"; }; f'`;
  return `#!/bin/bash
set -e
APPDIR=${opts.appDir}
BK=${opts.backupDir}
${authBlock}
${syncBlock}
NODE=""
for v in 26 24 22 20 18; do
  B=/usr/local/bin/node$v
  [ -x "$B" ] || continue
  if $B -e "require('node:sqlite')" 2>/dev/null; then NODE=$B; break; fi
done
[ -n "$NODE" ] || NODE=$(command -v node || echo node)
$NODE -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(process.argv[1]);db.exec('PRAGMA wal_checkpoint(TRUNCATE)');db.close()" "$APPDIR/cronhub.db" || true
# \u5907\u4EFD\u662F\u5355\u4E2A zip\uFF1ACronhub-<\u5317\u4EAC\u65F6\u95F4>.zip\uFF0C\u91CC\u9762\u53EA\u6709\u6839\u76EE\u5F55\u7684 cronhub.db \u4E0E config.json
# \u65F6\u95F4\u53EA\u53D6\u4E00\u6B21\uFF1A\u6587\u4EF6\u540D\u4E0E\u4ED3\u5E93 README \u91CC\u7684\u65F6\u95F4\u662F\u540C\u4E00\u65F6\u523B
TS=$(TZ=Asia/Shanghai date +%Y-%m-%d-%H-%M-%S)
NAME="Cronhub-$TS.zip"
${buildZipPackSnippet('"$APPDIR/cronhub.db"', '"$APPDIR/config.json"', '"$NAME"')}
# GitHub \u5355\u6587\u4EF6 100MB \u786C\u4E0A\u9650\uFF08>50MB \u8B66\u544A\uFF09\uFF1A\u53EA\u8B66\u544A\u4E0D\u62E6\u622A\uFF0C\u5927\u5C0F\u7528 wc -c \u53D6\u7CBE\u786E\u5B57\u8282\u6570\u3002
# \u8B66\u544A\u884C\u56FA\u5B9A\u683C\u5F0F BACKUP_SIZE_WARNING\uFF0C\u670D\u52A1\u7AEF\u636E\u6B64\u7ECF\u901A\u77E5\u6E20\u9053\u53D1\u8B66\u544A\u3002
BYTES=$(wc -c < "$NAME" | tr -d ' ')
if [ "$BYTES" -gt 52428800 ]; then
  echo "BACKUP_SIZE_WARNING name=$NAME bytes=$BYTES" >&2
  echo "\u8B66\u544A\uFF1A\u5907\u4EFD\u6587\u4EF6 $NAME \u5927\u5C0F $BYTES \u5B57\u8282\uFF0C\u5DF2\u8D85\u8FC7 50MB\uFF0C\u63A5\u8FD1 GitHub \u5355\u6587\u4EF6 100MB \u4E0A\u9650" >&2
fi
# \u53EA\u7559\u6700\u65B0 ${MAX_BACKUPS} \u4E2A zip\uFF0C\u5220\u66F4\u65E7\u7684\uFF1B\u65E7\u683C\u5F0F\u6563\u6587\u4EF6\u4E00\u5E76\u5220\u6389
COUNT=$(ls Cronhub-*.zip 2>/dev/null | wc -l)
if [ "$COUNT" -gt ${MAX_BACKUPS} ]; then
  ls Cronhub-*.zip | sort | head -n $((COUNT - ${MAX_BACKUPS})) | while IFS= read -r OLD; do rm -f -- "$OLD"; done
fi
rm -f cronhub.db config.json
# \u4ED3\u5E93 README \u4E0E zip \u5728\u540C\u4E00\u6B21\u63D0\u4EA4\u91CC\u66F4\u65B0\uFF08\u5907\u4EFD\u5931\u8D25\u65F6 set -e \u5DF2\u63D0\u524D\u9000\u51FA\uFF0C\u4E0D\u4F1A\u5199\u5230\u5B83\uFF09
# \u5927\u5C0F\u7528 wc -c \u53D6\u7CBE\u786E\u5B57\u8282\u6570\u518D\u683C\u5F0F\u5316\uFF1Adu \u91CF\u7684\u662F\u78C1\u76D8\u5757\u5360\u7528\uFF08FreeBSD \u624B\u518C\u5199\u660E
# du \u663E\u793A file system block usage\uFF0C\u771F\u5B9E\u5927\u5C0F\u8981\u7528 -A\uFF09\uFF0C\u5728 serv00 \u4E0A\u66FE\u628A
# 168054 \u5B57\u8282\u7684 zip \u62A5\u6210 512B\uFF1B\u672C\u5730\u590D\u73B0 1462 \u5B57\u8282\u7684 zip \u88AB du \u62A5\u6210 4.0K\u3002
# README \u6BCF\u884C\u672B\u5C3E\u4E24\u4E2A\u7A7A\u683C\u662F Markdown \u786C\u6362\u884C\uFF0C\u5426\u5219 GitHub \u6E32\u67D3\u4F1A\u8FDE\u6210\u4E00\u884C\u3002
if [ "$BYTES" -ge 1073741824 ]; then
  SIZE="$((BYTES / 1073741824))G"
elif [ "$BYTES" -ge 1048576 ]; then
  SIZE="$((BYTES / 1048576))M"
elif [ "$BYTES" -ge 1024 ]; then
  SIZE="$((BYTES / 1024))K"
else
  SIZE="$BYTES"B
fi
SHOW_DATE=$(printf '%s' "$TS" | cut -d- -f1-3)
SHOW_TIME=$(printf '%s' "$TS" | cut -d- -f4-6 | tr '-' ':')
{
  printf '%s  
' "Cronhub \u5907\u4EFD" "\u6700\u65B0\u5907\u4EFD: $NAME" "\u5907\u4EFD\u65F6\u95F4: $SHOW_DATE $SHOW_TIME" "\u6587\u4EF6\u5927\u5C0F: $SIZE"
} > README.md
git add -A
git -c user.name="ct8-backup" -c user.email="backup@ct8.local" commit -m "backup $(TZ=Asia/Shanghai date +%Y-%m-%dT%H:%M:%S+08:00)" || exit 0
${pushCmd}
`;
}
async function ensureCurrentBackupScript(store2, deps) {
  const p = deps.backupScript ?? (0, import_node_path3.join)(deps.home, "backup.sh");
  let cur = "";
  try {
    cur = (0, import_node_fs2.readFileSync)(p, "utf8");
  } catch {
  }
  const { repo, branch } = await resolveBackupRepoBranch(store2, deps.configPath);
  let parsed = repo ? parseBackupRepo(repo) : null;
  if (!parsed) {
    parsed = cur ? extractRepoFromScript(cur) : null;
    if (!parsed) return;
    await store2.set(KEY_BACKUP_REPO, parsed.httpsUrl);
    const cfg2 = readLiveConfig(deps.configPath);
    cfg2.BACKUP_REPO = parsed.httpsUrl;
    writeLiveConfig(deps.configPath, cfg2);
  }
  const content = buildBackupScriptContent({
    appDir: deps.appDir,
    backupDir: (0, import_node_path3.join)(deps.home, "cronhub-backup-repo"),
    backupRepo: parsed.httpsUrl,
    branch
  });
  if (cur !== content) {
    (0, import_node_fs2.writeFileSync)(p, content, "utf8");
    (0, import_node_fs2.chmodSync)(p, 493);
  }
}
function writeBackupScriptAndConfig(parsed, branch, deps) {
  const scriptPath = (0, import_node_path3.join)(deps.home, "backup.sh");
  (0, import_node_fs2.writeFileSync)(
    scriptPath,
    buildBackupScriptContent({
      appDir: deps.appDir,
      backupDir: (0, import_node_path3.join)(deps.home, "cronhub-backup-repo"),
      backupRepo: parsed.httpsUrl,
      branch
    }),
    "utf8"
  );
  (0, import_node_fs2.chmodSync)(scriptPath, 493);
  const cfg2 = readLiveConfig(deps.configPath);
  if (!cfg2.BACKUP_TOKEN) cfg2.BACKUP_TOKEN = Buffer.from((0, import_node_crypto2.randomBytes)(24)).toString("hex");
  cfg2.BACKUP_REPO = parsed.httpsUrl;
  cfg2.BACKUP_BRANCH = branch;
  writeLiveConfig(deps.configPath, cfg2);
}
async function ensureBackupSetup(repo, store2, deps, branch, accountId) {
  const parsed = parseBackupRepo(repo);
  if (!parsed) throw new Error("\u5907\u4EFD\u4ED3\u5E93\u5730\u5740\u683C\u5F0F\u4E0D\u5BF9");
  const existing = await resolveBackupRepoBranch(store2, deps.configPath);
  const effectiveBranch = branch ?? existing.branch;
  if (!isValidBackupBranch(effectiveBranch)) throw new Error("\u5907\u4EFD\u5206\u652F\u540D\u683C\u5F0F\u4E0D\u5BF9");
  if (!Number.isInteger(accountId) || accountId <= 0) {
    throw new Error("\u8BF7\u9009\u62E9 GitHub \u8D26\u53F7");
  }
  const token = deps.resolveAccountToken ? await deps.resolveAccountToken(accountId) : null;
  if (!token) {
    throw new Error("\u6240\u9009 GitHub \u8D26\u53F7\u4E0D\u5B58\u5728\u6216 Token \u65E0\u6CD5\u89E3\u5BC6\uFF0C\u8BF7\u91CD\u65B0\u9009\u62E9\u8D26\u53F7");
  }
  writeBackupScriptAndConfig(parsed, effectiveBranch, deps);
  const cfg2 = readLiveConfig(deps.configPath);
  cfg2.BACKUP_ACCOUNT_ID = String(accountId);
  writeLiveConfig(deps.configPath, cfg2);
  await store2.set(KEY_BACKUP_REPO, parsed.httpsUrl);
  await store2.set(KEY_BACKUP_BRANCH, effectiveBranch);
  await store2.set(KEY_BACKUP_ACCOUNT_ID, String(accountId));
}
async function ensureRestoredBackupScript(repo, deps, branch) {
  const parsed = parseBackupRepo(repo);
  if (!parsed) throw new Error("\u5907\u4EFD\u4ED3\u5E93\u5730\u5740\u683C\u5F0F\u4E0D\u5BF9");
  if (!isValidBackupBranch(branch)) throw new Error("\u5907\u4EFD\u5206\u652F\u540D\u683C\u5F0F\u4E0D\u5BF9");
  writeBackupScriptAndConfig(parsed, branch, deps);
}
function execFileAsync(file, args, opts = {}) {
  return new Promise((resolve) => {
    (0, import_node_child_process2.execFile)(
      file,
      args,
      { timeout: opts.timeout ?? BACKUP_TIMEOUT_MS, maxBuffer: 1 << 20, env: { ...process.env, ...opts.env } },
      (err, stdout, stderr) => {
        const output = `${stdout}
${stderr}`.trim().slice(-2e4);
        if (err) resolve({ ok: false, output: output || String(err.message) });
        else resolve({ ok: true, output });
      }
    );
  });
}
function shellQuote(s) {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}
function backupScriptPath(deps) {
  return deps.backupScript ?? (0, import_node_path3.join)(deps.home, "backup.sh");
}
function backupRepoDir(deps) {
  return deps.backupDir ?? (0, import_node_path3.join)(deps.home, "cronhub-backup-repo");
}
async function defaultCheckpoint(dbPath2) {
  if (!(0, import_node_fs2.existsSync)(dbPath2)) return;
  const { DatabaseSync: DatabaseSync2 } = await import("node:sqlite");
  const db2 = new DatabaseSync2(dbPath2);
  try {
    db2.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  } finally {
    db2.close();
  }
}
function defaultRestart(domain) {
  const child = (0, import_node_child_process2.spawn)("bash", ["-c", `sleep 2; devil www restart "${domain}"`], {
    detached: true,
    stdio: "ignore"
  });
  child.unref();
}
function makeBackupNotify(env2, make) {
  return async (message) => {
    try {
      const channels = await getChannels(env2);
      if (channels.length === 0) return;
      const payload = make(message.slice(0, 500));
      await Promise.allSettled(channels.map((ch) => sendNotify(ch, payload)));
    } catch {
    }
  };
}
function makeNotifyFailure(env2) {
  return makeBackupNotify(env2, (error) => notifyBackupFailed({ error, instance: env2.INSTANCE_LABEL, time: formatNotifyTime(Date.now()) }));
}
function makeNotifyWarning(env2) {
  return makeBackupNotify(env2, (message) => notifyBackupWarning({ message, instance: env2.INSTANCE_LABEL, time: formatNotifyTime(Date.now()) }));
}
async function doBackup(store2, deps) {
  try {
    await (deps.checkpoint ?? (() => defaultCheckpoint((0, import_node_path3.join)(deps.appDir, "cronhub.db"))))();
  } catch {
  }
  const { token } = await resolveBackupAuth(store2, deps);
  const exec = deps.exec ?? execFileAsync;
  const r = await exec("bash", [backupScriptPath(deps)], {
    timeout: BACKUP_TIMEOUT_MS,
    env: gitTokenEnv(token)
  });
  if (!r.ok) {
    return { ok: false, error: redactToken(r.output || "\u5907\u4EFD\u811A\u672C\u6267\u884C\u5931\u8D25", token).slice(0, 500) };
  }
  const warn = /BACKUP_SIZE_WARNING\b[^\n]*\bbytes=(\d+)/.exec(r.output);
  return warn ? { ok: true, sizeWarningBytes: Number(warn[1]) } : { ok: true };
}
async function startBackup(store2, deps, opts) {
  if (!tryAcquireBackupLock()) return { ok: false, error: "\u5907\u4EFD\u6B63\u5728\u8FDB\u884C\u4E2D" };
  try {
    const now = opts.now ?? Date.now();
    if (opts.daily) {
      const tz = await store2.get(KEY_BACKUP_TIMEZONE) || DEFAULT_BACKUP_TIMEZONE;
      await store2.set(KEY_BACKUP_LAST_DATE, dateInTimezone(now, tz));
    }
    await store2.set(KEY_BACKUP_LAST_AT, String(now));
    await store2.set(KEY_BACKUP_LAST_STATUS, "running");
    await store2.set(KEY_BACKUP_LAST_ERROR, "");
    let result;
    try {
      await ensureCurrentBackupScript(store2, deps);
      result = await doBackup(store2, deps);
    } catch (e) {
      result = { ok: false, error: `\u5907\u4EFD\u6267\u884C\u5F02\u5E38\uFF1A${e instanceof Error ? e.message : "\u672A\u77E5\u9519\u8BEF"}`.slice(0, 500) };
    }
    await store2.set(KEY_BACKUP_LAST_AT, String(Date.now()));
    await store2.set(KEY_BACKUP_LAST_STATUS, result.ok ? "success" : "failed");
    await store2.set(KEY_BACKUP_LAST_ERROR, result.ok ? "" : result.error ?? "\u5907\u4EFD\u5931\u8D25");
    if (!result.ok && deps.notifyFailure) {
      try {
        await deps.notifyFailure(result.error ?? "\u5907\u4EFD\u5931\u8D25");
      } catch {
      }
    }
    if (result.ok && result.sizeWarningBytes && deps.notifyWarning) {
      try {
        const mb = (result.sizeWarningBytes / 1024 / 1024).toFixed(1);
        await deps.notifyWarning(`\u5907\u4EFD\u6587\u4EF6 ${mb} MB\uFF0C\u5DF2\u8D85\u8FC7 50MB\uFF0C\u63A5\u8FD1 GitHub \u5355\u6587\u4EF6 100MB \u4E0A\u9650`);
      } catch {
      }
    }
    return result;
  } finally {
    releaseBackupLock();
  }
}
var dueCheckRunning = false;
async function runBackupIfDue(store2, deps, now = Date.now()) {
  if (dueCheckRunning) return { ran: false, reason: "checking" };
  dueCheckRunning = true;
  try {
    const enabled = await store2.get(KEY_BACKUP_ENABLED);
    if (enabled !== "1") return { ran: false, reason: "disabled" };
    try {
      await ensureCurrentBackupScript(store2, deps);
    } catch {
      return { ran: false, reason: "migrate-failed" };
    }
    if (!(0, import_node_fs2.existsSync)(backupScriptPath(deps))) return { ran: false, reason: "not-configured" };
    const time = await store2.get(KEY_BACKUP_TIME) || DEFAULT_BACKUP_TIME;
    const tz = await store2.get(KEY_BACKUP_TIMEZONE) || DEFAULT_BACKUP_TIMEZONE;
    const today = dateInTimezone(now, tz);
    if (await store2.get(KEY_BACKUP_LAST_DATE) === today) return { ran: false, reason: "already-done" };
    if (now < zonedTimeToUtc(today, time, tz)) return { ran: false, reason: "not-due" };
    if (isBackupRunning()) return { ran: false, reason: "running" };
    await store2.set(KEY_BACKUP_LAST_DATE, today);
    void startBackup(store2, deps, { daily: true, now }).catch(
      (e) => console.error("backup error:", e instanceof Error ? e.message : e)
    );
    return { ran: true };
  } finally {
    dueCheckRunning = false;
  }
}
async function readBackupStatus(store2, deps) {
  const [enabled, time, tz, lastAt, lastStatus, lastError, lastDate] = await Promise.all([
    store2.get(KEY_BACKUP_ENABLED),
    store2.get(KEY_BACKUP_TIME),
    store2.get(KEY_BACKUP_TIMEZONE),
    store2.get(KEY_BACKUP_LAST_AT),
    store2.get(KEY_BACKUP_LAST_STATUS),
    store2.get(KEY_BACKUP_LAST_ERROR),
    store2.get(KEY_BACKUP_LAST_DATE)
  ]);
  const { repo, branch, accountId } = await resolveBackupRepoBranch(store2, deps.configPath);
  const t = time && isValidBackupTime(time) ? time : DEFAULT_BACKUP_TIME;
  const zone = tz && isValidTimezone(tz) ? tz : DEFAULT_BACKUP_TIMEZONE;
  const isEnabled = enabled === "1";
  const configured = (0, import_node_fs2.existsSync)(backupScriptPath(deps));
  const now = Date.now();
  let nextRunAt = null;
  if (isEnabled && configured) {
    const today = dateInTimezone(now, zone);
    nextRunAt = lastDate === today ? zonedTimeToUtc(dateInTimezone(now + 24 * 3600 * 1e3, zone), t, zone) : nextBackupAt(now, t, zone);
  }
  const lastAtNum = lastAt ? Number(lastAt) : NaN;
  return {
    configured,
    enabled: isEnabled,
    time: t,
    timezone: zone,
    repo,
    branch,
    accountId,
    nextRunAt,
    lastAt: Number.isFinite(lastAtNum) && lastAtNum > 0 ? lastAtNum : null,
    lastStatus: lastStatus || null,
    lastError: lastError || null,
    running: isBackupRunning()
  };
}
function listRepoBackups(dir) {
  const zips = [];
  let names = [];
  try {
    names = (0, import_node_fs2.readdirSync)(dir);
  } catch {
    return { zips };
  }
  for (const name of names) {
    if (!BACKUP_ZIP_RE.test(name)) continue;
    try {
      const st = (0, import_node_fs2.statSync)((0, import_node_path3.join)(dir, name));
      if (!st.isFile()) continue;
      zips.push({ name, size: st.size, date: zipNameToIso(name) ?? "" });
    } catch {
    }
  }
  zips.sort((a, b) => a.name < b.name ? 1 : a.name > b.name ? -1 : 0);
  return { zips: zips.slice(0, MAX_BACKUPS) };
}
async function listBackups(deps) {
  const { zips } = listRepoBackups(backupRepoDir(deps));
  const tars = [];
  try {
    for (const name of (0, import_node_fs2.readdirSync)(deps.home)) {
      if (!/^[^\n/]+-backup-\d{8}-\d{6}\.tar\.gz$/.test(name)) continue;
      try {
        const st = (0, import_node_fs2.statSync)((0, import_node_path3.join)(deps.home, name));
        if (st.isFile()) tars.push({ name, mtime: st.mtimeMs, size: st.size });
      } catch {
      }
    }
  } catch {
  }
  tars.sort((a, b) => b.mtime - a.mtime);
  return { zips, tars };
}
function validateRestoreTarget(sel) {
  const { file, tar } = sel;
  const count = (file ? 1 : 0) + (tar ? 1 : 0);
  if (count !== 1) throw new Error("\u8BF7\u9009\u62E9\u4E00\u4E2A\u5907\u4EFD");
  if (file && !BACKUP_ZIP_RE.test(file)) throw new Error("\u5907\u4EFD\u6587\u4EF6\u540D\u683C\u5F0F\u4E0D\u5BF9");
  if (tar) {
    if (tar.includes("/") || tar.includes("..") || !/^[^\n/]+-backup-\d{8}-\d{6}\.tar\.gz$/.test(tar)) {
      throw new Error("\u5907\u4EFD\u5305\u8DEF\u5F84\u4E0D\u5408\u6CD5");
    }
  }
  return { file, tar };
}
async function syncBackupRepo(repo, deps, branch = "") {
  const parsed = parseBackupRepo(repo);
  if (!parsed) throw new Error("\u5907\u4EFD\u4ED3\u5E93\u5730\u5740\u683C\u5F0F\u4E0D\u5BF9");
  if (!isValidBackupBranch(branch)) throw new Error("\u5907\u4EFD\u5206\u652F\u540D\u683C\u5F0F\u4E0D\u5BF9");
  const dir = deps.backupDir ?? (0, import_node_path3.join)(deps.home, "cronhub-backup-repo");
  const exec = deps.exec ?? execFileAsync;
  if (!deps.token) throw new Error("\u672A\u63D0\u4F9B GitHub Token");
  const remoteUrl = parsed.httpsUrl;
  const env2 = gitTokenEnv(deps.token);
  const cloneFailed = new Error(
    "\u62C9\u53D6\u5907\u4EFD\u4ED3\u5E93\u5931\u8D25\uFF0C\u8BF7\u68C0\u67E5 GitHub Token \u5BF9\u5907\u4EFD\u4ED3\u5E93\u7684 Contents \u8BFB\u5199\u6743\u9650"
  );
  if (!(0, import_node_fs2.existsSync)((0, import_node_path3.join)(dir, ".git"))) {
    if (branch) {
      const r = await exec("git", ["clone", "-b", branch, remoteUrl, dir], { env: env2, timeout: deps.timeoutMs });
      if (!r.ok) {
        const r2 = await exec("git", ["clone", remoteUrl, dir], { env: env2, timeout: deps.timeoutMs });
        if (!r2.ok) throw cloneFailed;
        const r3 = await exec("git", ["-C", dir, "checkout", "-b", branch], { env: env2, timeout: deps.timeoutMs });
        if (!r3.ok) throw new Error("\u521B\u5EFA\u5907\u4EFD\u5206\u652F\u5931\u8D25");
      }
    } else {
      const r = await exec("git", ["clone", remoteUrl, dir], { env: env2, timeout: deps.timeoutMs });
      if (!r.ok) throw cloneFailed;
    }
  } else if (branch) {
    const setUrl = await exec("git", ["-C", dir, "remote", "set-url", "origin", remoteUrl], { env: env2, timeout: deps.timeoutMs });
    if (!setUrl.ok) await exec("git", ["-C", dir, "remote", "add", "origin", remoteUrl], { env: env2, timeout: deps.timeoutMs });
    await exec("git", ["-C", dir, "fetch", "origin"], { env: env2, timeout: deps.timeoutMs });
    const co = await exec("git", ["-C", dir, "checkout", branch], { env: env2, timeout: deps.timeoutMs });
    if (!co.ok) {
      const nb = await exec("git", ["-C", dir, "checkout", "-b", branch], { env: env2, timeout: deps.timeoutMs });
      if (!nb.ok) throw new Error("\u5207\u6362\u5907\u4EFD\u5206\u652F\u5931\u8D25");
    } else {
      await exec("git", ["-C", dir, "pull", "--ff-only", "origin", branch], { env: env2, timeout: deps.timeoutMs });
    }
  } else {
    const setUrl = await exec("git", ["-C", dir, "remote", "set-url", "origin", remoteUrl], { env: env2, timeout: deps.timeoutMs });
    if (!setUrl.ok) await exec("git", ["-C", dir, "remote", "add", "origin", remoteUrl], { env: env2, timeout: deps.timeoutMs });
    const r = await exec("git", ["-C", dir, "pull", "--ff-only"], { env: env2, timeout: deps.timeoutMs });
    if (!r.ok) throw new Error("\u5907\u4EFD\u4ED3\u5E93\u66F4\u65B0\u5931\u8D25");
  }
}
async function restoreBackup(_store, deps, sel, opts = {}) {
  const target = validateRestoreTarget(sel);
  const shell = deps.shell ?? ((cmd, env2) => execFileAsync("bash", ["-c", cmd], { env: env2 }));
  const ts = (/* @__PURE__ */ new Date()).toISOString().replace(/[-:]/g, "").replace("T", "-").split(".")[0];
  const preRestore = (0, import_node_path3.join)(deps.home, `cronhub-pre-restore-${ts}.tar.gz`);
  const dbPath2 = (0, import_node_path3.join)(deps.appDir, "cronhub.db");
  const cfgPath = (0, import_node_path3.join)(deps.appDir, "config.json");
  const files = [];
  if ((0, import_node_fs2.existsSync)(dbPath2)) files.push("cronhub.db");
  if ((0, import_node_fs2.existsSync)(cfgPath)) files.push("config.json");
  if (files.length > 0) {
    const r = await shell(
      `cd ${shellQuote(deps.appDir)} && tar -czf ${shellQuote(preRestore)} ${files.map(shellQuote).join(" ")}`
    );
    if (!r.ok) throw new Error("\u5F53\u524D\u6570\u636E\u6253\u5305\u5931\u8D25\uFF0C\u5DF2\u505C\u6B62\u6062\u590D");
  }
  try {
    await (deps.checkpoint ?? (() => defaultCheckpoint(dbPath2)))();
  } catch {
  }
  if (target.file) {
    const dir = backupRepoDir(deps);
    const tmp = (0, import_node_fs2.mkdtempSync)((0, import_node_path3.join)((0, import_node_os.tmpdir)(), "cronhub-restore-"));
    try {
      const zipTmp = (0, import_node_path3.join)(tmp, target.file);
      const r = await shell(
        `git -C ${shellQuote(dir)} show HEAD:${shellQuote(target.file)} > ${shellQuote(zipTmp)}`
      );
      if (!r.ok) throw new Error("\u4ECE\u5907\u4EFD\u4ED3\u5E93\u53D6\u5907\u4EFD\u6587\u4EF6\u5931\u8D25");
      const extDir = (0, import_node_path3.join)(tmp, "extracted");
      (0, import_node_fs2.mkdirSync)(extDir, { recursive: true });
      const r2 = await shell(buildZipExtractSnippet(zipTmp, extDir));
      if (!r2.ok) throw new Error("\u5907\u4EFD\u89E3\u538B\u5931\u8D25");
      const dbSrc = (0, import_node_path3.join)(extDir, "cronhub.db");
      const cfgSrc = (0, import_node_path3.join)(extDir, "config.json");
      if (!(0, import_node_fs2.existsSync)(dbSrc) || !(0, import_node_fs2.existsSync)(cfgSrc)) throw new Error("\u5907\u4EFD\u91CC\u6CA1\u6709 cronhub.db \u6216 config.json");
      (0, import_node_fs2.cpSync)(dbSrc, dbPath2);
      (0, import_node_fs2.cpSync)(cfgSrc, cfgPath);
    } finally {
      (0, import_node_fs2.rmSync)(tmp, { recursive: true, force: true });
    }
  } else {
    const tarPath = (0, import_node_path3.join)(deps.home, target.tar);
    if (!(0, import_node_fs2.existsSync)(tarPath)) throw new Error("\u5907\u4EFD\u5305\u4E0D\u5B58\u5728");
    const list = await shell(`tar -tzf ${shellQuote(tarPath)}`);
    if (!list.ok) throw new Error("\u5907\u4EFD\u5305\u65E0\u6CD5\u8BFB\u53D6");
    const entries = list.output.split("\n").map((s) => s.trim()).filter(Boolean);
    const dbEntry = entries.find((e) => e.endsWith("/cronhub.db"));
    const cfgEntry = entries.find((e) => e.endsWith("/config.json"));
    if (!dbEntry || !cfgEntry) throw new Error("\u5907\u4EFD\u5305\u91CC\u6CA1\u6709 cronhub.db \u6216 config.json");
    const tmp = (0, import_node_fs2.mkdtempSync)((0, import_node_path3.join)((0, import_node_os.tmpdir)(), "cronhub-restore-"));
    try {
      const r = await shell(
        `tar -xzf ${shellQuote(tarPath)} -C ${shellQuote(tmp)} ${shellQuote(dbEntry)} ${shellQuote(cfgEntry)}`
      );
      if (!r.ok) throw new Error("\u5907\u4EFD\u5305\u89E3\u5305\u5931\u8D25");
      (0, import_node_fs2.cpSync)((0, import_node_path3.join)(tmp, dbEntry), dbPath2);
      (0, import_node_fs2.cpSync)((0, import_node_path3.join)(tmp, cfgEntry), cfgPath);
    } finally {
      (0, import_node_fs2.rmSync)(tmp, { recursive: true, force: true });
    }
  }
  (0, import_node_fs2.chmodSync)(cfgPath, 384);
  (0, import_node_fs2.rmSync)((0, import_node_path3.join)(deps.appDir, "cronhub.db-wal"), { force: true });
  (0, import_node_fs2.rmSync)((0, import_node_path3.join)(deps.appDir, "cronhub.db-shm"), { force: true });
  await opts.onRestored?.();
  (deps.restart ?? defaultRestart)(deps.domain);
  return { restoring: true, preRestore };
}
async function handleBackupAdmin(req, admin) {
  if (!await admin.isAdmin(req)) return jsonErr("\u672A\u767B\u5F55", 401);
  const { store: store2, deps } = admin;
  const p = new URL(req.url).pathname;
  const method = req.method;
  if (p === "/api/backup/status" && method === "GET") {
    return jsonOk(await readBackupStatus(store2, deps));
  }
  if (p === "/api/backup/config" && method === "POST") {
    const body = await readJsonBody(req);
    if (!body) return jsonErr("\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61", 400);
    const enabled = body.enabled === true || body.enabled === 1 || body.enabled === "1";
    const time = typeof body.time === "string" ? body.time : "";
    const timezone = typeof body.timezone === "string" ? body.timezone : "";
    const repo = typeof body.repo === "string" ? body.repo.trim() : "";
    const branch = typeof body.branch === "string" ? body.branch.trim() : void 0;
    const accountId = body.accountId === void 0 ? void 0 : Number(body.accountId);
    if (!isValidBackupTime(time)) return jsonErr("\u5907\u4EFD\u65F6\u95F4\u683C\u5F0F\u4E0D\u5BF9\uFF0C\u7528 HH:MM\uFF08\u5982 02:30\uFF09", 400);
    if (timezone && !isValidTimezone(timezone)) return jsonErr("\u65F6\u533A\u540D\u79F0\u65E0\u6548", 400);
    if (repo && !parseBackupRepo(repo)) return jsonErr("\u5907\u4EFD\u4ED3\u5E93\u5730\u5740\u683C\u5F0F\u4E0D\u5BF9", 400);
    if (branch !== void 0 && !isValidBackupBranch(branch)) {
      return jsonErr("\u5907\u4EFD\u5206\u652F\u540D\u683C\u5F0F\u4E0D\u5BF9\uFF1A\u53EA\u80FD\u7528\u5B57\u6BCD\u3001\u6570\u5B57\u3001. _ / -\uFF0C\u4E0D\u80FD\u4EE5 / \u5F00\u5934\u6216\u7ED3\u5C3E\u3001\u4E0D\u80FD\u542B ..", 400);
    }
    if (accountId !== void 0 && (!Number.isInteger(accountId) || accountId < 0)) {
      return jsonErr("\u8D26\u53F7\u9009\u62E9\u65E0\u6548", 400);
    }
    if (accountId !== void 0 && accountId > 0) {
      const token = deps.resolveAccountToken ? await deps.resolveAccountToken(accountId) : null;
      if (!token) return jsonErr("\u6240\u9009 GitHub \u8D26\u53F7\u4E0D\u5B58\u5728\u6216 Token \u65E0\u6CD5\u89E3\u5BC6\uFF0C\u8BF7\u91CD\u65B0\u9009\u62E9\u8D26\u53F7", 400);
    }
    if (enabled) {
      const effAccountId = accountId ?? (await resolveBackupRepoBranch(store2, deps.configPath)).accountId;
      if (effAccountId <= 0) {
        return jsonErr("\u5F00\u542F\u5B9A\u65F6\u5907\u4EFD\u9700\u8981\u9009\u62E9 GitHub \u8D26\u53F7\uFF1B\u4E0D\u7528\u5907\u4EFD\u8BF7\u5173\u95ED\u5B9A\u65F6\u5907\u4EFD\u5E76\u9009\u300C\u4E0D\u4F7F\u7528\u5907\u4EFD\u300D", 400);
      }
    }
    try {
      if (repo) {
        const effAccountId = accountId ?? (await resolveBackupRepoBranch(store2, deps.configPath)).accountId;
        if (effAccountId <= 0) return jsonErr("\u586B\u4E86\u5907\u4EFD\u4ED3\u5E93\u9700\u8981\u9009\u62E9 GitHub \u8D26\u53F7\uFF1B\u4E0D\u7528\u5907\u4EFD\u8BF7\u6E05\u7A7A\u4ED3\u5E93\u5730\u5740\u5E76\u9009\u300C\u4E0D\u4F7F\u7528\u5907\u4EFD\u300D", 400);
        await ensureBackupSetup(
          repo,
          store2,
          {
            home: deps.home,
            appDir: deps.appDir,
            configPath: deps.configPath,
            resolveAccountToken: deps.resolveAccountToken
          },
          branch,
          effAccountId
        );
      } else if (branch !== void 0 || accountId !== void 0) {
        const cfg2 = readLiveConfig(deps.configPath);
        if (branch !== void 0) {
          await store2.set(KEY_BACKUP_BRANCH, branch);
          cfg2.BACKUP_BRANCH = branch;
        }
        if (accountId !== void 0) {
          await store2.set(KEY_BACKUP_ACCOUNT_ID, String(accountId));
          cfg2.BACKUP_ACCOUNT_ID = String(accountId);
        }
        writeLiveConfig(deps.configPath, cfg2);
        await ensureCurrentBackupScript(store2, deps);
      }
      if (enabled && !(0, import_node_fs2.existsSync)(backupScriptPath(deps))) {
        return jsonErr("\u8FD8\u6CA1\u6709\u914D\u7F6E\u5907\u4EFD\u4ED3\u5E93\uFF0C\u8BF7\u5148\u586B\u4ED3\u5E93\u5730\u5740\u4FDD\u5B58", 400);
      }
      await store2.set(KEY_BACKUP_ENABLED, enabled ? "1" : "0");
      await store2.set(KEY_BACKUP_TIME, time);
      if (timezone) await store2.set(KEY_BACKUP_TIMEZONE, timezone);
      const status = await readBackupStatus(store2, deps);
      void (async () => {
        try {
          const effRepo = status.repo;
          if (effRepo && status.accountId > 0) {
            const { token } = await resolveBackupAuth(store2, deps);
            await syncBackupRepo(
              effRepo,
              { home: deps.home, backupDir: backupRepoDir(deps), exec: deps.exec, token },
              status.branch
            );
          }
        } catch {
        }
      })();
      return jsonOk(status);
    } catch (e) {
      return jsonErr(`\u4FDD\u5B58\u5931\u8D25\uFF1A${e instanceof Error ? e.message : "\u672A\u77E5\u9519\u8BEF"}`, 500);
    }
  }
  if (p === "/api/backup/run" && method === "POST") {
    if (isBackupRunning()) return jsonErr("\u5907\u4EFD\u6B63\u5728\u8FDB\u884C\u4E2D", 409);
    void startBackup(store2, deps, { daily: false }).catch(
      (e) => console.error("manual backup error:", e instanceof Error ? e.message : e)
    );
    return jsonOk({ started: true });
  }
  if (p === "/api/backup/list" && method === "GET") {
    let token;
    try {
      ({ token } = await resolveBackupAuth(store2, deps));
    } catch (e) {
      return jsonErr(e instanceof Error ? e.message : "\u5907\u4EFD\u8BA4\u8BC1\u4E0D\u53EF\u7528", 500);
    }
    try {
      const { repo, branch } = await resolveBackupRepoBranch(store2, deps.configPath);
      if (repo) {
        await syncBackupRepo(
          repo,
          { home: deps.home, backupDir: backupRepoDir(deps), exec: deps.exec, token, timeoutMs: 2e4 },
          branch
        );
      }
    } catch {
    }
    return jsonOk(await listBackups(deps));
  }
  if (p === "/api/backup/restore" && method === "POST") {
    const body = await readJsonBody(req);
    if (!body) return jsonErr("\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61", 400);
    const file = typeof body.file === "string" ? body.file : void 0;
    const tar = typeof body.tar === "string" ? body.tar : void 0;
    if (body.legacy !== void 0 || file === "legacy") {
      return jsonErr("\u65E7\u683C\u5F0F\u5907\u4EFD\u5DF2\u4E0D\u518D\u652F\u6301\uFF0C\u8BF7\u7528 zip \u683C\u5F0F\u5907\u4EFD\u6062\u590D", 400);
    }
    try {
      if (file) {
        const { repo, branch } = await resolveBackupRepoBranch(store2, deps.configPath);
        if (repo && branch) {
          const { token } = await resolveBackupAuth(store2, deps);
          await syncBackupRepo(
            repo,
            { home: deps.home, backupDir: backupRepoDir(deps), exec: deps.exec, token },
            branch
          );
        }
      }
      const r = await restoreBackup(store2, deps, { file, tar });
      return jsonOk(r);
    } catch (e) {
      return jsonErr(`\u6062\u590D\u5931\u8D25\uFF1A${e instanceof Error ? e.message : "\u672A\u77E5\u9519\u8BEF"}`, 500);
    }
  }
  return jsonErr("Not Found", 404);
}

// node/setup.ts
var import_node_crypto3 = require("node:crypto");
async function needsSetup(deps) {
  const hash = await deps.store.get(KEY_PASSWORD_HASH);
  if (hash) return false;
  return !deps.adminPassword();
}
async function handleSetupStatus(_req, deps) {
  return jsonOk({ needsSetup: await needsSetup(deps) });
}
var setupBusy = false;
async function handleSetupPassword(req, deps) {
  if (req.method !== "POST") return jsonErr("Method Not Allowed", 405);
  if (setupBusy) return jsonErr("\u9996\u6B21\u8BBE\u7F6E\u8FDB\u884C\u4E2D\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5", 409);
  setupBusy = true;
  try {
    if (!await needsSetup(deps)) return jsonErr("\u5DF2\u5B8C\u6210\u9996\u6B21\u8BBE\u7F6E", 403);
    const body = await readJsonBody(req);
    const pw = body && typeof body.password === "string" ? body.password : "";
    if (pw.length < 8 || pw.length > 100) return jsonErr("\u5BC6\u7801\u81F3\u5C11 8 \u4F4D\uFF0C\u6700\u591A 100 \u4F4D", 400);
    const cfg2 = readLiveConfig(deps.configPath);
    let key = cfg2.TOKEN_ENC_KEY ?? "";
    if (!key) {
      key = Buffer.from((0, import_node_crypto3.randomBytes)(32)).toString("hex");
      cfg2.TOKEN_ENC_KEY = key;
      if (!cfg2.SCHEDULER_MODE) cfg2.SCHEDULER_MODE = "interval";
      writeLiveConfig(deps.configPath, cfg2);
    }
    await deps.store.set(KEY_PASSWORD_HASH, await hashPassword(pw));
    invalidateAuthState();
    deps.setTokenEncKey(key);
    return jsonOk({ done: true });
  } finally {
    setupBusy = false;
  }
}
async function handleSetupBackups(req, deps) {
  if (req.method !== "POST") return jsonErr("Method Not Allowed", 405);
  if (!await needsSetup(deps)) return jsonErr("\u5DF2\u5B8C\u6210\u9996\u6B21\u8BBE\u7F6E", 403);
  const body = await readJsonBody(req);
  const repo = body && typeof body.repo === "string" ? body.repo.trim() : "";
  const parsed = parseBackupRepo(repo);
  if (!parsed) {
    return jsonErr("\u4ED3\u5E93\u5730\u5740\u683C\u5F0F\u4E0D\u5BF9\uFF0C\u586B \u8D26\u53F7/\u4ED3\u5E93\uFF0C\u4E5F\u53EF\u586B\u5B8C\u6574 git \u5730\u5740", 400);
  }
  const branch = body && typeof body.branch === "string" ? body.branch.trim() : "";
  if (!isValidBackupBranch(branch)) return jsonErr("\u5907\u4EFD\u5206\u652F\u540D\u683C\u5F0F\u4E0D\u5BF9", 400);
  const token = body && typeof body.token === "string" ? body.token.trim() : "";
  if (!token) return jsonErr("\u8BF7\u586B GitHub Token", 400);
  const backupDeps2 = { ...deps.backupDeps, exec: deps.exec, shell: deps.shell };
  try {
    await syncBackupRepo(parsed.httpsUrl, { home: backupDeps2.home, backupDir: backupRepoDir(backupDeps2), exec: deps.exec, token }, branch);
    const { zips } = listRepoBackups(backupRepoDir(backupDeps2));
    return jsonOk({ zips, branch });
  } catch (e) {
    return jsonErr(`\u62C9\u53D6\u5907\u4EFD\u5217\u8868\u5931\u8D25\uFF1A${e instanceof Error ? e.message : "\u672A\u77E5\u9519\u8BEF"}`, 500);
  }
}
async function handleSetupRestore(req, deps) {
  if (req.method !== "POST") return jsonErr("Method Not Allowed", 405);
  if (setupBusy) return jsonErr("\u9996\u6B21\u8BBE\u7F6E\u8FDB\u884C\u4E2D\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5", 409);
  setupBusy = true;
  try {
    return await setupRestoreInner(req, deps);
  } finally {
    setupBusy = false;
  }
}
async function setupRestoreInner(req, deps) {
  if (!await needsSetup(deps)) return jsonErr("\u5DF2\u5B8C\u6210\u9996\u6B21\u8BBE\u7F6E", 403);
  const body = await readJsonBody(req);
  const repo = body && typeof body.repo === "string" ? body.repo.trim() : "";
  const parsed = parseBackupRepo(repo);
  if (!parsed) {
    return jsonErr("\u4ED3\u5E93\u5730\u5740\u683C\u5F0F\u4E0D\u5BF9\uFF0C\u586B \u8D26\u53F7/\u4ED3\u5E93\uFF0C\u4E5F\u53EF\u586B\u5B8C\u6574 git \u5730\u5740", 400);
  }
  const fileRaw = body && typeof body.file === "string" ? body.file.trim() : "";
  const branch = body && typeof body.branch === "string" ? body.branch.trim() : "";
  if (!isValidBackupBranch(branch)) return jsonErr("\u5907\u4EFD\u5206\u652F\u540D\u683C\u5F0F\u4E0D\u5BF9", 400);
  const token = body && typeof body.token === "string" ? body.token.trim() : "";
  if (!token) return jsonErr("\u8BF7\u586B GitHub Token", 400);
  const backupDeps2 = { ...deps.backupDeps, exec: deps.exec, shell: deps.shell };
  try {
    await syncBackupRepo(parsed.httpsUrl, { home: backupDeps2.home, backupDir: backupRepoDir(backupDeps2), exec: deps.exec, token }, branch);
    const { zips } = listRepoBackups(backupRepoDir(backupDeps2));
    let sel;
    if (fileRaw) {
      if (!BACKUP_ZIP_RE.test(fileRaw) || !zips.some((z) => z.name === fileRaw)) {
        return jsonErr("\u9009\u4E2D\u7684\u5907\u4EFD\u4E0D\u5B58\u5728", 400);
      }
      sel = { file: fileRaw };
    } else if (zips.length > 0) {
      sel = { file: zips[0].name };
    } else {
      return jsonErr("\u4ED3\u5E93\u91CC\u6CA1\u6709\u53EF\u6062\u590D\u7684\u5907\u4EFD", 400);
    }
    await restoreBackup(deps.store, backupDeps2, sel, {
      // 恢复后、重启前补写 backup.sh 与 BACKUP_TOKEN（写进恢复后的 config.json，
      // 这样重启后定时备份立即可用；settings 的写入走旧库、重启后丢弃，无妨）
      onRestored: async () => {
        await ensureRestoredBackupScript(parsed.httpsUrl, {
          home: backupDeps2.home,
          appDir: backupDeps2.appDir,
          configPath: backupDeps2.configPath
        }, branch);
      }
    });
    return jsonOk({ restoring: true });
  } catch (e) {
    return jsonErr(`\u6062\u590D\u5931\u8D25\uFF1A${e instanceof Error ? e.message : "\u672A\u77E5\u9519\u8BEF"}`, 500);
  }
}

// node/server.ts
var import_meta = {};
var here = typeof __dirname !== "undefined" ? __dirname : (0, import_node_path4.dirname)((0, import_node_url.fileURLToPath)(import_meta.url));
var root = (0, import_node_fs3.existsSync)((0, import_node_path4.join)(here, "public")) ? here : (0, import_node_path4.join)(here, "..");
var fileCfg = {};
try {
  fileCfg = JSON.parse((0, import_node_fs3.readFileSync)((0, import_node_path4.join)(root, "config.json"), "utf8"));
} catch {
}
var cfg = (k) => process.env[k] ?? fileCfg[k] ?? "";
var configPath = (0, import_node_path4.join)(root, "config.json");
var dbPath = cfg("DB_PATH") || (0, import_node_path4.join)(root, "cronhub.db");
var db = new SqliteDatabase(dbPath);
db.execSync((0, import_node_fs3.readFileSync)((0, import_node_path4.join)(root, "src/schema.sql"), "utf8"));
var env = {
  DB: db,
  ASSETS: makeAssets((0, import_node_path4.join)(root, "public")),
  RATE_LIMITER: makeRateLimiter(),
  ADMIN_PASSWORD: cfg("ADMIN_PASSWORD"),
  TOKEN_ENC_KEY: cfg("TOKEN_ENC_KEY"),
  // 实例标识：通知标注来源。优先显式配置，其次 DOMAIN，最后站点父目录名
  // （ct8/serv00 上是 ~/domains/<域名>/public_nodejs，父目录即域名）
  INSTANCE_LABEL: cfg("INSTANCE_LABEL") || cfg("DOMAIN") || (0, import_node_path4.basename)((0, import_node_path4.dirname)(root))
};
if (!env.ADMIN_PASSWORD || !env.TOKEN_ENC_KEY) {
  console.error("\u5C1A\u672A\u914D\u7F6E\u7BA1\u7406\u5458\u5BC6\u7801/\u5BC6\u94A5\uFF1A\u9996\u6B21\u8BBF\u95EE\u8BF7\u6253\u5F00 /setup \u8BBE\u7F6E\u5BC6\u7801\u6216\u4ECE\u5907\u4EFD\u6062\u590D");
}
var ctx = {
  waitUntil(p) {
    Promise.resolve(p).catch((e) => console.error("waitUntil error:", e));
  }
};
var store = {
  get: (k) => getSetting(env, k),
  set: (k, v) => setSetting(env, k, v)
};
var backupScript = cfg("BACKUP_SCRIPT") || (0, import_node_path4.join)(process.env.HOME || root, "backup.sh");
var tokenOk = (req) => {
  const backupToken = readLiveConfig(configPath).BACKUP_TOKEN ?? "";
  if (!backupToken) return false;
  const url = new URL(req.url);
  const given = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "") || url.searchParams.get("token") || "";
  const a = Buffer.from(given);
  const b = Buffer.from(backupToken);
  return a.length === b.length && (0, import_node_crypto4.timingSafeEqual)(a, b);
};
var handleBackup = async (req) => {
  if (!readLiveConfig(configPath).BACKUP_TOKEN) return new Response("not found", { status: 404 });
  if (!tokenOk(req))
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  if (isBackupRunning())
    return Response.json({ ok: false, error: "backup already running" }, { status: 409 });
  try {
    await ensureCurrentBackupScript(store, backupDeps);
  } catch (e) {
    return Response.json(
      { ok: false, error: `\u5907\u4EFD\u811A\u672C\u66F4\u65B0\u5931\u8D25\uFF1A${e instanceof Error ? e.message : "\u672A\u77E5\u9519\u8BEF"}` },
      { status: 500 }
    );
  }
  let gitEnv;
  try {
    gitEnv = await backupGitEnv(store, backupDeps);
  } catch (e) {
    return Response.json(
      { ok: false, error: e instanceof Error ? e.message : "\u5907\u4EFD\u8BA4\u8BC1\u4E0D\u53EF\u7528" },
      { status: 500 }
    );
  }
  if (!tryAcquireBackupLock())
    return Response.json({ ok: false, error: "backup already running" }, { status: 409 });
  return new Promise((resolve) => {
    (0, import_node_child_process3.execFile)(
      "bash",
      [backupScript],
      { timeout: 18e4, maxBuffer: 1 << 20, env: { ...process.env, ...gitEnv } },
      (err, stdout, stderr) => {
        releaseBackupLock();
        const token = gitEnv[BACKUP_TOKEN_ENV];
        const raw2 = `${stdout}
${stderr}`.trim();
        const out = (token ? raw2.split(token).join("***") : raw2).slice(-2e3);
        if (err) resolve(Response.json({ ok: false, error: String(err.message), output: out }, { status: 500 }));
        else resolve(Response.json({ ok: true, output: out }));
      }
    );
  });
};
var port = Number(process.env.PORT ?? 3e3);
var appDir = (0, import_node_fs3.existsSync)((0, import_node_path4.join)(here, "version.json")) ? here : (0, import_node_fs3.existsSync)((0, import_node_path4.join)(root, "dist-node", "version.json")) ? (0, import_node_path4.join)(root, "dist-node") : here;
var upgradeDomain = process.env.DOMAIN || (0, import_node_path4.basename)((0, import_node_path4.dirname)(appDir));
var homeDir = process.env.HOME || root;
var isAdmin = async (req) => {
  const cookie = req.headers.get("cookie") || "";
  let token = "";
  for (const part of cookie.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === "session") token = rest.join("=");
  }
  if (!token) return false;
  const { epoch } = await getAuthState(env);
  return verifySessionToken(token, env.TOKEN_ENC_KEY, epoch);
};
var upgradeDeps = {
  appDir,
  home: homeDir,
  domain: upgradeDomain,
  isAdmin,
  checkpoint: () => db.execSync("PRAGMA wal_checkpoint(TRUNCATE)")
};
startUpgradeBackupCleanup(homeDir);
var backupDeps = {
  home: homeDir,
  appDir,
  domain: upgradeDomain,
  configPath,
  checkpoint: async () => {
    db.execSync("PRAGMA wal_checkpoint(TRUNCATE)");
  },
  notifyFailure: makeNotifyFailure(env),
  notifyWarning: makeNotifyWarning(env),
  // 备份复用账号 Token：按 id 查 accounts 解密，账号不存在/解密失败返回 null
  resolveAccountToken: async (accountId) => {
    try {
      const row = await env.DB.prepare("SELECT token_encrypted FROM accounts WHERE id=?").bind(accountId).first();
      if (!row?.token_encrypted) return null;
      return await decryptText(row.token_encrypted, env.TOKEN_ENC_KEY) || null;
    } catch {
      return null;
    }
  }
};
var backupAdminDeps = { isAdmin, store, deps: backupDeps };
var setupDeps = {
  env,
  store,
  configPath,
  backupDeps,
  adminPassword: () => cfg("ADMIN_PASSWORD"),
  setTokenEncKey: (key) => {
    env.TOKEN_ENC_KEY = key;
    fileCfg.TOKEN_ENC_KEY = key;
  }
};
async function handleNodeRequest(req) {
  const p = new URL(req.url).pathname;
  if (p === "/api/backup") return handleBackup(req);
  if (p === "/api/setup/status") return handleSetupStatus(req, setupDeps);
  if (p === "/api/setup/password") return handleSetupPassword(req, setupDeps);
  if (p === "/api/setup/backups") return handleSetupBackups(req, setupDeps);
  if (p === "/api/setup/restore") return handleSetupRestore(req, setupDeps);
  if (p === "/api/auth/login") {
    try {
      if (await needsSetup(setupDeps)) {
        return Response.json({ ok: false, error: "\u8BF7\u5148\u5B8C\u6210\u9996\u6B21\u8BBE\u7F6E" }, { status: 401 });
      }
    } catch {
    }
  }
  if (p === "/api/backup/status" || p === "/api/backup/config" || p === "/api/backup/run" || p === "/api/backup/list" || p === "/api/backup/restore") {
    return handleBackupAdmin(req, backupAdminDeps);
  }
  if (p === "/api/version") return handleVersion(req, upgradeDeps);
  if (p === "/api/upgrade/check") return handleUpgradeCheck(req, upgradeDeps);
  if (p === "/api/upgrade/apply") return handleUpgradeApply(req, upgradeDeps);
  if (p === "/api/upgrade/progress") return handleUpgradeProgress(req, upgradeDeps);
  return app_default.fetch(req, env);
}
serve(
  {
    fetch: async (req) => applyApiCacheHeaders(new URL(req.url).pathname, await handleNodeRequest(req)),
    port
  },
  (info) => {
    console.log(`cronhub-node listening on :${info.port} (db=${dbPath}) version=${readVersion(appDir).commit}`);
    void (async () => {
      try {
        const hash = await getSetting(env, KEY_PASSWORD_HASH);
        if (!hash && !cfg("ADMIN_PASSWORD")) {
          console.log("\u5C1A\u672A\u8BBE\u7F6E\u7BA1\u7406\u5458\u5BC6\u7801\uFF1A\u9996\u6B21\u8BBF\u95EE\u8BF7\u6253\u5F00 /setup \u8BBE\u7F6E\u5BC6\u7801\u6216\u4ECE\u5907\u4EFD\u6062\u590D");
        }
      } catch {
      }
    })();
  }
);
var nextDue = async () => {
  try {
    const row = await env.DB.prepare(
      "SELECT MIN(next_run_at) AS due FROM (SELECT next_run_at FROM jobs WHERE enabled=1 UNION ALL SELECT next_run_at FROM monitors WHERE enabled=1)"
    ).first();
    return row?.due ?? 0;
  } catch {
    return 0;
  }
};
var lastFull = 0;
var tick = async () => {
  const now = Date.now();
  const due = await nextDue();
  if (due > 0 && due <= now || now - lastFull >= 6e4) {
    lastFull = now;
    await app_default.scheduled(env, ctx).catch((e) => console.error("scheduled error:", e));
    void runBackupIfDue(store, backupDeps).catch(
      (e) => console.error("backup due check error:", e)
    );
  }
  setTimeout(tick, 1e3);
};
tick();
