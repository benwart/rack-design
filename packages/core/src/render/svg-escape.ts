// biome-ignore lint/suspicious/noControlCharactersInRegex: intentional stripping of forbidden XML 1.0 control chars
const CONTROL_CHARS_PATTERN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const BLOCKED_TAGS: ReadonlySet<string> = new Set(["script", "foreignobject", "use"]);
const SAFE_TAG_PATTERN = /^[a-zA-Z][a-zA-Z0-9-]*$/;
const SAFE_ATTR_PATTERN = /^[a-zA-Z][a-zA-Z0-9_:-]*$/;
const SAFE_PATH_D_PATTERN = /^[MmLlHhVvCcSsQqTtAaZz0-9.,+\-\sEe]+$/;

export function stripControlChars(value: string): string {
  return value.replace(CONTROL_CHARS_PATTERN, "");
}

export function escapeXml(value: string): string {
  const cleaned = stripControlChars(value);
  return cleaned
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function sanitizeSvgId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
  const safe = cleaned.length > 0 ? cleaned : "item";
  return `rd-${safe}`;
}

export function isSafeSvgPathD(d: string): boolean {
  return d.length > 0 && d.length <= 32_768 && SAFE_PATH_D_PATTERN.test(d);
}

export function fmtNum(value: number): string {
  if (!Number.isFinite(value)) {
    return "0";
  }
  return Number(value.toFixed(2)).toString();
}

export function svgAttr(name: string, value: string | number): string {
  if (!SAFE_ATTR_PATTERN.test(name) || name.toLowerCase().startsWith("on")) {
    throw new Error(`Unsafe SVG attribute name: ${name}`);
  }
  return ` ${name}="${escapeXml(String(value))}"`;
}

export function svgEl(
  tag: string,
  attrs: Readonly<Record<string, string | number | undefined>>,
  children?: string,
): string {
  if (!SAFE_TAG_PATTERN.test(tag) || BLOCKED_TAGS.has(tag.toLowerCase())) {
    throw new Error(`Blocked or invalid SVG tag: ${tag}`);
  }
  let attrStr = "";
  for (const [key, val] of Object.entries(attrs)) {
    if (val !== undefined) {
      attrStr += svgAttr(key, val);
    }
  }
  if (children === undefined || children.length === 0) {
    return `<${tag}${attrStr}/>`;
  }
  return `<${tag}${attrStr}>${children}</${tag}>`;
}
