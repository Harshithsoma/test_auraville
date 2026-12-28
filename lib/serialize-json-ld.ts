// JSON is emitted in an HTML raw-text element, not an HTML attribute.
export function serializeJsonLd(data: unknown): string {
  return (JSON.stringify(data) ?? "null").replace(/[<>&\u2028\u2029]/g, (character) =>
    "\\u" + character.charCodeAt(0).toString(16).padStart(4, "0")
  );
}
