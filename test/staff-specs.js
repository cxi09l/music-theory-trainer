// The staff specs embedded in generated question HTML, in document order.
export function staffSpecsIn(html) {
  const unescape = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  return [...html.matchAll(/data-staff="([^"]*)"/g)].map((m) => JSON.parse(unescape(m[1])));
}
