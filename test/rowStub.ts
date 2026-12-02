/**
 * A table-row stub for the training-page checks: no DOM in node, so this
 * answers the few queries the row parsers make from the row's real HTML.
 */

const attr = (tag: string, name: string) =>
  tag.match(new RegExp(`${name}="([^"]*)"`))?.[1] ?? "";

export const stubRow = (rowHtml: string): HTMLTableRowElement => {
  const cells = [...rowHtml.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/g)].map((m) => {
    const inner = m[2];
    return {
      colSpan: Number(attr(m[1], "colspan")) || 1,
      innerHTML: inner,
      textContent: inner.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, "\u00a0"),
      querySelector: (sel: string) => {
        if (sel === "a.link_name") {
          const a = inner.match(/<a [^>]*class="link_name"[^>]*>([^<]*)<\/a>/);
          const tag = inner.match(/<a [^>]*class="link_name"[^>]*>/)?.[0] ?? "";
          return a ? { href: attr(tag, "href"), textContent: a[1] } : null;
        }
        if (sel.includes("[href*=")) {
          const wanted = [...sel.matchAll(/\[href\*="([^"]*)"\]/g)].map((m) => m[1]);
          const a = [...inner.matchAll(/<a [^>]*>/g)].find((m) =>
            wanted.some((w) => attr(m[0], "href").includes(w))
          );
          return a ? { href: attr(a[0], "href") } : null;
        }
        if (sel === "img") {
          const img = inner.match(/<img [^>]*>/)?.[0];
          return img ? { src: attr(img, "src") } : null;
        }
        return null;
      },
    };
  });
  const kva = [...rowHtml.matchAll(/<span class="kva"[^>]*>([^<]*)<\/span>/g)].map(
    (m) => ({ textContent: m[1] })
  );
  return {
    querySelectorAll: (sel: string) =>
      sel === "td" ? cells : sel === ".kva" ? kva : [],
  } as unknown as HTMLTableRowElement;
};
